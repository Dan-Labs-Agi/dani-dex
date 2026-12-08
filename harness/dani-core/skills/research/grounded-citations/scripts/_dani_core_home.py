"""Resolve DANI_CORE_HOME for standalone skill scripts.

Skill scripts may run outside the Dani process (system Python, nix env,
CI) where ``dani_core_constants`` is not importable.  This module provides the
same ``get_dani_core_home()`` contract without requiring it on ``sys.path``.

When ``dani_core_constants`` IS available it is used directly so profile
resolution and any future enhancements are picked up automatically.
"""

from __future__ import annotations

import os
from pathlib import Path

try:
    from dani_core_constants import get_dani_core_home
except (ModuleNotFoundError, ImportError):

    def get_dani_core_home() -> Path:
        """Return the Dani home directory (default: ``~/.dani-core``)."""
        val = os.environ.get("DANI_CORE_HOME", "").strip()
        return Path(val) if val else Path.home() / ".dani-core"
