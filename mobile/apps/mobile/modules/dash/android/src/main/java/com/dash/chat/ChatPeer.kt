package com.dash.chat

import android.content.Context
import android.content.Intent
import android.media.projection.MediaProjection
import android.os.Handler
import android.os.Looper
import android.util.Log
import com.dash.control.DashPhone
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeout
import org.json.JSONObject
import org.webrtc.*
import org.webrtc.PeerConnection.*
import org.webrtc.audio.JavaAudioDeviceModule
import java.nio.ByteBuffer
import java.util.concurrent.Executors

/**
 * The media side of a ChatGPT session: the screen goes out as video, commands come back on a data
 * channel. Sign-in, the signalling request and what the commands mean are in TypeScript. Native
 * because the video encoder stamps every frame, which JavaScript cannot do. Ported from DashPeer.
 */
internal class ChatPeer(
    private val context: Context, private val phone: DashPhone, private val permission: Intent,
    /** False for a typed task, which sends no sound. */
    private val voice: Boolean,
    private val emit: (type: String, value: String?) -> Unit,
    private val ended: (reason: String?) -> Unit,
) : AutoCloseable {
    private companion object {
        private var initialized = false
        @Synchronized fun initialize(context: Context) {
            if (initialized) return
            PeerConnectionFactory.initialize(PeerConnectionFactory.InitializationOptions
                .builder(context.applicationContext).createInitializationOptions())
            initialized = true
        }
    }

    private val main = Handler(Looper.getMainLooper())
    private val worker = Executors.newSingleThreadExecutor { Thread(it, "Skydive-WebRTC") }.asCoroutineDispatcher()
    private val scope = CoroutineScope(worker + SupervisorJob())
    private var egl: EglBase? = null
    private var factory: PeerConnectionFactory? = null
    private var pc: PeerConnection? = null
    private var video: VideoSource? = null
    private var track: VideoTrack? = null
    private var audio: AudioSource? = null
    private var mic: AudioTrack? = null
    private var texture: SurfaceTextureHelper? = null
    private var capture: ScreenCapturerAndroid? = null
    @Volatile private var channel: DataChannel? = null
    @Volatile private var closed = false
    @Volatile private var live = false
    private var size = DashVideo.captureSize(phone.width, phone.height)
    private val gathered = CompletableDeferred<Unit>()

    private fun finish(reason: String?) {
        main.post { if (!closed) ended(reason) }
    }

    fun send(message: String) {
        scope.launch {
            if (!closed && channel?.send(DataChannel.Buffer(ByteBuffer.wrap(message.toByteArray()), false)) != true)
                finish("Connection lost")
        }
    }

    private val events = object : PeerConnection.Observer {
        override fun onConnectionChange(state: PeerConnectionState) {
            if (state == PeerConnectionState.FAILED || state == PeerConnectionState.DISCONNECTED ||
                state == PeerConnectionState.CLOSED) finish("Connection lost")
        }
        override fun onIceGatheringChange(state: IceGatheringState) {
            if (state == IceGatheringState.COMPLETE) gathered.complete(Unit)
        }
        override fun onSignalingChange(state: SignalingState) {}
        override fun onIceConnectionChange(state: IceConnectionState) {}
        override fun onIceConnectionReceivingChange(receiving: Boolean) {}
        override fun onIceCandidate(candidate: IceCandidate) {}
        override fun onIceCandidatesRemoved(candidates: Array<out IceCandidate>) {}
        override fun onAddStream(stream: MediaStream) {}
        override fun onRemoveStream(stream: MediaStream) {}
        override fun onDataChannel(channel: DataChannel) {}
        override fun onRenegotiationNeeded() {}
    }

    private val listener = object : DataChannel.Observer {
        override fun onBufferedAmountChange(previous: Long) {}
        override fun onStateChange() {
            scope.launch { if (!closed && channel?.state() == DataChannel.State.CLOSED) finish("Channel closed") }
        }
        override fun onMessage(buffer: DataChannel.Buffer) {
            if (buffer.binary || buffer.data.remaining() > 65536) return finish("Invalid message")
            emit("event", Charsets.UTF_8.decode(buffer.data).toString())
        }
    }

    private class Description : SdpObserver {
        private val result = CompletableDeferred<SessionDescription?>()
        override fun onCreateSuccess(description: SessionDescription) { result.complete(description) }
        override fun onSetSuccess() { result.complete(null) }
        override fun onCreateFailure(error: String) { result.completeExceptionally(IllegalStateException("SDP")) }
        override fun onSetFailure(error: String) { result.completeExceptionally(IllegalStateException("SDP")) }
        suspend fun await() = withTimeout(5000) { result.await() }
    }

    fun start() {
        scope.launch {
            var stage = "WebRTC"
            try {
                initialize(context)
                val root = EglBase.create().also { egl = it }.eglBaseContext
                stage = "H.264"
                val encoder = DashVideo(root, { phone.generation }, { epoch, stamp, w, h ->
                    if (live && !closed) main.post {
                        if (!closed && phone.frame(epoch, w, h)) emit("frame", JSONObject()
                            .put("input_window", epoch).put("frame_id", stamp).put("input_video_capture_ntp_ms", stamp)
                            .put("width", w).put("height", h).toString())
                    }
                }, { finish("Video encoding failed") })
                check(encoder.supportedCodecs.isNotEmpty())
                val device = JavaAudioDeviceModule.builder(context.applicationContext).createAudioDeviceModule()
                val f = try {
                    PeerConnectionFactory.builder().setVideoEncoderFactory(encoder)
                        .setVideoDecoderFactory(HardwareVideoDecoderFactory(root))
                        .setAudioDeviceModule(device).createPeerConnectionFactory()
                } finally {
                    device.release()
                }
                factory = f
                val peer = checkNotNull(f.createPeerConnection(RTCConfiguration(emptyList()).apply {
                    sdpSemantics = SdpSemantics.UNIFIED_PLAN
                    bundlePolicy = BundlePolicy.MAXBUNDLE
                    tcpCandidatePolicy = TcpCandidatePolicy.DISABLED
                }, events))
                pc = peer
                peer.setAudioPlayout(false)
                peer.setAudioRecording(false)
                if (voice) {
                    val microphone = f.createAudioSource(MediaConstraints()).also { audio = it }
                    mic = f.createAudioTrack("mic", microphone).apply { setEnabled(false) }
                    peer.addTransceiver(mic,
                        RtpTransceiver.RtpTransceiverInit(RtpTransceiver.RtpTransceiverDirection.SEND_RECV))
                } else peer.addTransceiver(MediaStreamTrack.MediaType.MEDIA_TYPE_AUDIO,
                    RtpTransceiver.RtpTransceiverInit(RtpTransceiver.RtpTransceiverDirection.SEND_ONLY))
                val source = f.createVideoSource(true).also { video = it }
                source.adaptOutputFormat(size.first, size.second, DashVideo.MAX_FPS)
                track = f.createVideoTrack("screen", source)
                DashVideo.configure(peer.addTransceiver(track,
                    RtpTransceiver.RtpTransceiverInit(RtpTransceiver.RtpTransceiverDirection.SEND_ONLY)).sender)
                channel = peer.createDataChannel("", DataChannel.Init().apply { negotiated = true; id = 0 })
                channel!!.registerObserver(listener)
                stage = "Offer"
                val offer = Description().also { peer.createOffer(it, MediaConstraints()) }.await()!!
                Description().also { peer.setLocalDescription(it, offer) }.await()
                withTimeout(5000) { gathered.await() }
                val sdp = peer.localDescription.description
                check(sdp.contains("H264/"))
                if (closed) return@launch
                // TypeScript sends the offer to OpenAI and hands the answer back.
                emit("offer", sdp)
            } catch (e: Exception) {
                Log.w("Dash", "$stage failed: " + e.javaClass.simpleName)
                finish("$stage failed")
            }
        }
    }

    fun answer(sdp: String) {
        scope.launch {
            if (closed) return@launch
            try {
                Description().also { pc!!.setRemoteDescription(it,
                    SessionDescription(SessionDescription.Type.ANSWER, sdp)) }.await()
            } catch (e: Exception) {
                Log.w("Dash", "Answer failed: " + e.javaClass.simpleName)
                finish("Answer failed")
            }
        }
    }

    /** The service accepted the session: start sharing the screen and listening. */
    fun activate() {
        scope.launch {
            try {
                if (closed || capture != null) return@launch
                val capturer = ScreenCapturerAndroid(permission, object : MediaProjection.Callback() {
                    override fun onStop() = finish(null)
                })
                val helper = SurfaceTextureHelper.create("Skydive-screen", egl!!.eglBaseContext)
                texture = helper
                val sink = video!!.capturerObserver
                capturer.initialize(helper, context, object : CapturerObserver {
                    override fun onCapturerStarted(success: Boolean) { sink.onCapturerStarted(success) }
                    override fun onCapturerStopped() { sink.onCapturerStopped() }
                    override fun onFrameCaptured(frame: VideoFrame) {
                        if (live && !closed && phone.generation >= 0) sink.onFrameCaptured(frame)
                    }
                })
                capture = capturer
                live = true
                capturer.startCapture(size.first, size.second, DashVideo.MAX_FPS)
                if (voice) {
                    pc!!.setAudioRecording(true)
                    mic!!.setEnabled(true)
                }
                main.post { if (!closed) { phone.connected(voice); phone.observe() } }
            } catch (_: Exception) { finish("Screen capture failed") }
        }
    }

    /** Resizes the existing projection rather than asking to share the screen again. */
    fun resize(width: Int, height: Int) {
        val next = DashVideo.captureSize(width, height)
        scope.launch {
            if (closed || next == size) return@launch
            size = next
            try {
                video?.adaptOutputFormat(next.first, next.second, DashVideo.MAX_FPS)
                capture?.changeCaptureFormat(next.first, next.second, DashVideo.MAX_FPS)
            } catch (_: Exception) { finish("Screen resize failed") }
        }
    }

    override fun close() {
        closed = true
        live = false
        scope.launch {
            mic?.setEnabled(false)
            pc?.setAudioRecording(false)
            runCatching { capture?.stopCapture() }
            capture?.dispose()
            channel?.unregisterObserver()
            channel?.dispose()
            channel = null
            pc?.dispose()
            track?.dispose()
            mic?.dispose()
            audio?.dispose()
            video?.dispose()
            texture?.dispose()
            factory?.dispose()
            egl?.release()
            worker.close()
        }
    }
}
