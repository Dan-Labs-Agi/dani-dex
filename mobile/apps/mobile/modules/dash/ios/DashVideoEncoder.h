#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/** The attachment of a pixel buffer that says which screen it shows. */
FOUNDATION_EXPORT NSString *const DDXDashScreenAttachment;

/**
 * An H.264 encoder factory for WebRTC (`RTCVideoEncoderFactory`) that puts the time into every
 * encoded picture. ChatGPT names the picture that it acted on by this time. In Objective-C because
 * it implements protocols of the WebRTC pod exactly as its headers declare them.
 */
@interface DDXDashVideoEncoderFactory : NSObject

/**
 * `picture` runs for each encoded picture, before it is sent, with the number of the screen that it
 * shows and its time in NTP milliseconds.
 */
- (instancetype)initWithPicture:(void (^)(int64_t screen, int64_t stamp, int32_t width, int32_t height))picture
                         failed:(void (^)(void))failed NS_DESIGNATED_INITIALIZER;
- (instancetype)init NS_UNAVAILABLE;

@end

NS_ASSUME_NONNULL_END
