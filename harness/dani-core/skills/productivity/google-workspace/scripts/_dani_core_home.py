"""Resolve DANI_CORE_HOME for standalone skill scripts.

Skill scripts may run outside the Dani process (e.g. system Python,
nix env, CI) where ``dani_core_constants`` is not importable.  This module
provides the same ``get_dani_core_home()`` and ``display_dani_core_home()``
contracts as ``dani_core_constants`` without requiring it on ``sys.path``.

When ``dani_core_constants`` IS available it is used directly so that any
future enhancements (profile resolution, Docker detection, etc.) are
picked up automatically.  The fallback path replicates the core logic
from ``dani_core_constants.py`` using only the stdlib.

All scripts under ``google-workspace/scripts/`` should import from here
instead of duplicating the ``DANI_CORE_HOME = Path(os.getenv(...))`` pattern.
"""

from __future__ import annotations

import os
from pathlib import Path

try:
    from dani_core_constants import display_dani_core_home
    from dani_core_constants import get_dani_core_home
except (ModuleNotFoundError, ImportError):

    def get_dani_core_home() -> Path:
        """Return the Dani home directory (default: ~/.dani-core).

        Mirrors ``dani_core_constants.get_dani_core_home()``."""
        val = os.environ.get("DANI_CORE_HOME", "").strip()
        return Path(val) if val else Path.home() / ".dani-core"

    def display_dani_core_home() -> str:
        """Return a user-friendly ``~/``-shortened display string.

        Mirrors ``dani_core_constants.display_dani_core_home()``."""
        home = get_dani_core_home()
        try:
            return "~/" + home.relative_to(Path.home()).as_posix()
        except ValueError:
            return str(home)
