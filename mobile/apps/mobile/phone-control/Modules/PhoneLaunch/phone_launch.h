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
