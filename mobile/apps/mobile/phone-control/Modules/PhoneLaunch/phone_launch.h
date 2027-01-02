#pragma once

#include <stdbool.h>
#include <stdint.h>

// Implemented in overlay/app-launch.rs, which the build puts into the Rust library.

/// Whether the current session can open apps.
bool ddx_launch_available(void);
/// Asks the current session to open an app. Gives 0 when it did not take the request.
uint64_t ddx_launch_begin(const char *bundle_identifier);
/// 0 waiting, 1 opened, negative failed. `clear` forgets the request.
int32_t ddx_launch_poll(uint64_t request, bool clear);

// Implemented in overlay/phone-info.rs. Free every text with ddx_text_free.

/// JSON with `executable` and `name` of the app in front, or null when that is not known.
char *ddx_front_app(void);
/// The installed apps, as JSON with `name`, `bundle` and `path`. Like the two below, gives the number of
/// the call, or 0 when it was not taken. One call at a time.
uint64_t ddx_apps_begin(void);
/// Puts text on the clipboard and keeps what was there. Fails for content that cannot be put back.
uint64_t ddx_clipboard_begin(const char *text);
/// Puts back what was there, unless something else was copied since.
uint64_t ddx_clipboard_restore_begin(void);
/// 0 waiting, 1 done, negative failed.
int32_t ddx_call_poll(uint64_t call);
/// Forgets the call and gives its answer, or null.
char *ddx_call_end(uint64_t call);
void ddx_text_free(char *text);
