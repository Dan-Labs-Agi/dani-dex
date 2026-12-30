import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import type { MediaStream, RTCPeerConnection } from "react-native-webrtc";
import { liveVoiceWebRtc } from "@/features/voice/model/live-voice-webrtc";
import { speechNative } from "@/features/voice/model/speech-native";
import { connectGemini, DashError, type DashFailure, GEMINI_CHANNEL, GEMINI_GOODBYE, geminiEnded } from "./gemini-live";

export const dashSupported = liveVoiceWebRtc !== null;

const GATHER_MS = 5_000;

export type DashPhase = "idle" | "connecting" | "listening";

interface Live {
  peer: RTCPeerConnection | null;
  channel: ReturnType<RTCPeerConnection["createDataChannel"]> | null;
  microphone: MediaStream | null;
}

function gathered(peer: RTCPeerConnection): Promise<void> {
  if (peer.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, GATHER_MS);
    peer.addEventListener("icegatheringstatechange", () => {
      if (peer.iceGatheringState !== "complete") return;
      clearTimeout(timer);
      resolve();
    });
  });
}

/** One voice session between this phone and Gemini. It ends when the screen or the app goes away. */
export function useDashSession() {
  const [state, setState] = useState<{ phase: DashPhase; failure: DashFailure | null }>({
    phase: "idle",
    failure: null,
  });
  const live = useRef<Live | null>(null);
  const phase = useRef<DashPhase>("idle");

  const show = useCallback((next: DashPhase, failure: DashFailure | null = null) => {
    phase.current = next;
    setState({ phase: next, failure });
  }, []);

  const release = useCallback(() => {
    const current = live.current;
    if (!current) return;
    live.current = null;
    if (current.channel?.readyState === "open") current.channel.send(GEMINI_GOODBYE);
    current.channel?.close();
    current.peer?.close();
    for (const track of current.microphone?.getTracks() ?? []) track.stop();
    current.microphone?.release();
    speechNative?.setCallAudio?.(false);
  }, []);

  const stop = useCallback(
    (failure: DashFailure | null = null) => {
      release();
      show("idle", failure);
    },
    [release, show],
  );

  const start = useCallback(
    async (key: string) => {
      const webRtc = liveVoiceWebRtc;
      if (!webRtc || live.current) return;
      const own: Live = { peer: null, channel: null, microphone: null };
      live.current = own;
      show("connecting");
      speechNative?.stop();
      try {
        const microphone = await webRtc.mediaDevices.getUserMedia({ audio: true, video: false }).catch(() => {
          throw new DashError("microphone");
        });
        if (live.current !== own) {
          for (const track of microphone.getTracks()) track.stop();
          microphone.release();
          return;
        }
        own.microphone = microphone;
        const peer = new webRtc.RTCPeerConnection();
        own.peer = peer;
        for (const track of microphone.getAudioTracks()) peer.addTrack(track, microphone);
        peer.addEventListener("connectionstatechange", () => {
          if (live.current === own && peer.connectionState === "failed") stop("failed");
        });
        const channel = peer.createDataChannel(GEMINI_CHANNEL);
        own.channel = channel;
        channel.addEventListener("open", () => {
          if (live.current !== own) return;
          speechNative?.setCallAudio?.(true);
          show("listening");
        });
        channel.addEventListener("close", () => {
          if (live.current === own) stop("failed");
        });
        channel.addEventListener("message", (event) => {
          if (live.current !== own || typeof event.data !== "string") return;
          const ended = geminiEnded(event.data);
          if (ended) stop(ended === "failed" ? "failed" : null);
        });
        const offer = await peer.createOffer({});
        await peer.setLocalDescription(offer);
        await gathered(peer);
        if (live.current !== own) return;
        const sdp = peer.localDescription?.sdp;
        if (!sdp) throw new DashError("failed");
        const answer = await connectGemini(key, sdp);
        if (live.current !== own) return;
        await peer.setRemoteDescription({ type: "answer", sdp: answer });
      } catch (error) {
        if (live.current === own) stop(error instanceof DashError ? error.failure : "failed");
      }
    },
    [show, stop],
  );

  useEffect(() => {
    // The system permission dialog can also background the app, so a starting session stays.
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "background" && phase.current === "listening") stop();
    });
    return () => {
      subscription.remove();
      release();
    };
  }, [release, stop]);

  return { ...state, start, stop: () => stop() };
}
