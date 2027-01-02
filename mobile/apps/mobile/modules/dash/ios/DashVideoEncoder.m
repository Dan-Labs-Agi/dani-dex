#import "DashVideoEncoder.h"

#import <CoreVideo/CoreVideo.h>
#import <WebRTC/RTCCVPixelBuffer.h>
#import <WebRTC/RTCEncodedImage.h>
#import <WebRTC/RTCVideoCodecInfo.h>
#import <WebRTC/RTCVideoEncoder.h>
#import <WebRTC/RTCVideoEncoderFactory.h>
#import <WebRTC/RTCVideoEncoderH264.h>
#import <WebRTC/RTCVideoFrame.h>

NSString *const DDXDashScreenAttachment = @"DDXDashScreen";

typedef void (^DDXPicture)(int64_t screen, int64_t stamp, int32_t width, int32_t height);

static NSString *const kH264 = @"H264";
static const int64_t kNtpOffsetMs = 2208988800000;
static const NSUInteger kPayloadSize = 42;
/** STIME v3: the payload type and size, the UUID of the message and its version. */
static const uint8_t kHeader[] = {0x05, 0x28, 0x76, 0x8b, 0xb5, 0x8b, 0x6d, 0x65, 0x47,
                                  0x3f, 0xa6, 0x8d, 0x53, 0x54, 0x49, 0x4d, 0x45, 0x03};

static void AppendBigEndian(NSMutableData *data, uint64_t value, int bytes) {
  for (int shift = (bytes - 1) * 8; shift >= 0; shift -= 8) {
    uint8_t byte = (uint8_t)(value >> shift);
    [data appendBytes:&byte length:1];
  }
}

/**
 * The same picture with a user_data_unregistered SEI before its first slice, in Annex B. Nil when the
 * data has no slice. `DashFrames.timedSample` in `DashVideo.kt` writes the same bytes on Android.
 */
static NSData *_Nullable TimedSample(NSData *sample, int64_t ms, int64_t elapsedUs) {
  const uint8_t *bytes = sample.bytes;
  const NSUInteger length = sample.length;
  NSUInteger cut = NSNotFound;
  for (NSUInteger i = 0; i + 3 < length; i++) {
    if (bytes[i] != 0 || bytes[i + 1] != 0 || bytes[i + 2] != 1) continue;
    const uint8_t type = bytes[i + 3] & 31;
    if (type >= 1 && type <= 5) {
      cut = i;
      break;
    }
  }
  if (cut == NSNotFound) return nil;
  if (cut > 0 && bytes[cut - 1] == 0) cut -= 1;

  NSMutableData *payload = [NSMutableData dataWithBytes:kHeader length:sizeof(kHeader)];
  AppendBigEndian(payload, (uint64_t)(ms / 1000), 4);
  AppendBigEndian(payload, (((uint64_t)(ms % 1000) << 32) + 999) / 1000, 4);
  AppendBigEndian(payload, (uint64_t)elapsedUs, 8);
  AppendBigEndian(payload, (uint64_t)INT64_MIN, 8);
  NSCAssert(payload.length == kPayloadSize, @"The SEI payload has a fixed size");

  NSMutableData *timed = [NSMutableData dataWithCapacity:length + 72];
  [timed appendBytes:bytes length:cut];
  const uint8_t start[] = {0, 0, 0, 1, 6};
  [timed appendBytes:start length:sizeof(start)];
  // Two zeros and a small byte would read as a start code, so a 3 goes between them.
  const uint8_t *content = payload.bytes;
  int zeros = 0;
  for (NSUInteger i = 0; i < payload.length; i++) {
    if (zeros == 2 && content[i] <= 3) {
      const uint8_t escape = 3;
      [timed appendBytes:&escape length:1];
      zeros = 0;
    }
    [timed appendBytes:&content[i] length:1];
    zeros = content[i] == 0 ? zeros + 1 : 0;
  }
  const uint8_t end = 0x80;
  [timed appendBytes:&end length:1];
  [timed appendBytes:bytes + cut length:length - cut];
  return timed;
}

/** The encoder of the pod, with the time added to what comes out. */
@interface DDXTimedEncoder : NSObject <RTC_OBJC_TYPE (RTCVideoEncoder)>
- (instancetype)initWithEncoder:(id<RTC_OBJC_TYPE(RTCVideoEncoder)>)encoder
                          start:(NSTimeInterval)start
                            ntp:(int64_t)ntp
                        picture:(DDXPicture)picture
                         failed:(void (^)(void))failed;
@end

@implementation DDXTimedEncoder {
  id<RTC_OBJC_TYPE(RTCVideoEncoder)> _encoder;
  NSTimeInterval _start;
  int64_t _ntp;
  DDXPicture _picture;
  void (^_failed)(void);
  /** The screen of each picture in the encoder, by its capture time. */
  NSMutableDictionary<NSNumber *, NSNumber *> *_screens;
}

- (instancetype)initWithEncoder:(id<RTC_OBJC_TYPE(RTCVideoEncoder)>)encoder
                          start:(NSTimeInterval)start
                            ntp:(int64_t)ntp
                        picture:(DDXPicture)picture
                         failed:(void (^)(void))failed {
  self = [super init];
  if (self) {
    _encoder = encoder;
    _start = start;
    _ntp = ntp;
    _picture = [picture copy];
    _failed = [failed copy];
    _screens = [NSMutableDictionary dictionary];
  }
  return self;
}

- (void)setCallback:(nullable RTCVideoEncoderCallback)callback {
  if (!callback) {
    [_encoder setCallback:nil];
    return;
  }
  __weak DDXTimedEncoder *weakSelf = self;
  [_encoder setCallback:^BOOL(RTC_OBJC_TYPE(RTCEncodedImage) * image, id<RTC_OBJC_TYPE(RTCCodecSpecificInfo)> info) {
    DDXTimedEncoder *encoder = weakSelf;
    return encoder ? [encoder send:image info:info callback:callback] : NO;
  }];
}

- (BOOL)send:(RTC_OBJC_TYPE(RTCEncodedImage) *)image
        info:(id<RTC_OBJC_TYPE(RTCCodecSpecificInfo)>)info
    callback:(RTCVideoEncoderCallback)callback {
  const int64_t elapsedUs = (int64_t)((NSProcessInfo.processInfo.systemUptime - _start) * 1000000);
  const int64_t stamp = _ntp + elapsedUs / 1000;
  NSData *timed = TimedSample(image.buffer, stamp, elapsedUs);
  if (!timed) {
    _failed();
    return NO;
  }
  NSNumber *key = @(image.captureTimeMs);
  NSNumber *screen;
  @synchronized(_screens) {
    screen = _screens[key];
    [_screens removeObjectForKey:key];
  }
  image.buffer = timed;
  if (screen) _picture(screen.longLongValue, stamp, image.encodedWidth, image.encodedHeight);
  return callback(image, info);
}

- (NSInteger)encode:(RTC_OBJC_TYPE(RTCVideoFrame) *)frame
    codecSpecificInfo:(nullable id<RTC_OBJC_TYPE(RTCCodecSpecificInfo)>)info
           frameTypes:(NSArray<NSNumber *> *)frameTypes {
  if ([frame.buffer isKindOfClass:[RTC_OBJC_TYPE(RTCCVPixelBuffer) class]]) {
    CVPixelBufferRef pixels = ((RTC_OBJC_TYPE(RTCCVPixelBuffer) *)frame.buffer).pixelBuffer;
    NSNumber *screen =
        CFBridgingRelease(CVBufferCopyAttachment(pixels, (__bridge CFStringRef)DDXDashScreenAttachment, NULL));
    @synchronized(_screens) {
      if (_screens.count > 64) [_screens removeAllObjects];
      if (screen) _screens[@(frame.timeStampNs / 1000000)] = screen;
    }
  }
  return [_encoder encode:frame codecSpecificInfo:info frameTypes:frameTypes];
}

- (NSInteger)startEncodeWithSettings:(RTC_OBJC_TYPE(RTCVideoEncoderSettings) *)settings
                       numberOfCores:(int)numberOfCores {
  return [_encoder startEncodeWithSettings:settings numberOfCores:numberOfCores];
}

- (NSInteger)releaseEncoder {
  return [_encoder releaseEncoder];
}

- (int)setBitrate:(uint32_t)bitrateKbit framerate:(uint32_t)framerate {
  return [_encoder setBitrate:bitrateKbit framerate:framerate];
}

- (NSString *)implementationName {
  return [_encoder implementationName];
}

- (nullable RTC_OBJC_TYPE(RTCVideoEncoderQpThresholds) *)scalingSettings {
  // Scaling down would move the coordinates of the commands.
  return nil;
}

- (NSInteger)resolutionAlignment {
  return _encoder.resolutionAlignment;
}

- (BOOL)applyAlignmentToAllSimulcastLayers {
  return _encoder.applyAlignmentToAllSimulcastLayers;
}

- (BOOL)supportsNativeHandle {
  return _encoder.supportsNativeHandle;
}

@end

@interface DDXDashVideoEncoderFactory () <RTC_OBJC_TYPE (RTCVideoEncoderFactory)>
@end

@implementation DDXDashVideoEncoderFactory {
  DDXPicture _picture;
  void (^_failed)(void);
  NSTimeInterval _start;
  int64_t _ntp;
}

- (instancetype)initWithPicture:(DDXPicture)picture failed:(void (^)(void))failed {
  self = [super init];
  if (self) {
    _picture = [picture copy];
    _failed = [failed copy];
    _start = NSProcessInfo.processInfo.systemUptime;
    _ntp = (int64_t)(NSDate.date.timeIntervalSince1970 * 1000) + kNtpOffsetMs;
  }
  return self;
}

- (nullable id<RTC_OBJC_TYPE(RTCVideoEncoder)>)createEncoder:(RTC_OBJC_TYPE(RTCVideoCodecInfo) *)info {
  if (![info.name isEqualToString:kH264]) return nil;
  return [[DDXTimedEncoder alloc] initWithEncoder:[[RTC_OBJC_TYPE(RTCVideoEncoderH264) alloc] initWithCodecInfo:info]
                                            start:_start
                                              ntp:_ntp
                                          picture:_picture
                                           failed:_failed];
}

- (NSArray<RTC_OBJC_TYPE(RTCVideoCodecInfo) *> *)supportedCodecs {
  return [RTC_OBJC_TYPE(RTCVideoEncoderH264) supportedCodecs];
}

@end
