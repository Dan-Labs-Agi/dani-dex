#!/usr/bin/env bash
# EAS runs this before each build of the app. Only an iOS build with phone control has work here.
set -euo pipefail
if [[ "${DANI_IOS_PHONE_CONTROL:-}" == 1 && "${EAS_BUILD_PLATFORM:-}" == ios ]]; then
  exec bash "$(dirname "$0")/build.sh"
fi
