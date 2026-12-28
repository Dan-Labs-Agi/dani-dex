"""Self-Improvement Memory for the offline harness loop.

From arXiv 2611.18856 (Self-Improvement Memory, SIM): the record a harness
optimizer keeps about its own edits, grouped by the recurring harness problem
each edit addresses. An entry is one problem and the attempts made against it.
An attempt holds the change, why it was expected to help, what it predicted,
what the evaluation then measured, and the setting it was measured in.

The proposer reads the record, so a change that was already measured and did
not gain in the same setting is not proposed again. The setting is part of the
record on purpose: the same change under a different model or task set is a
different attempt, which is the cross-model case the paper is about.

The record is evidence, not a veto. Only the identical change is held back. A
different change for a problem that was already tried is still proposed, because
one problem has more than one fix and the first one tried is not always the one
that works: three of the loop's own rules address the invalid-action problem
with three different changes, and holding the problem back after the first of
them measured no gain would also hold back the other two.

The record is bounded. It is a JSON file next to the loop's other output, not
part of the harness overlay, so it never competes with the overlay's byte cap.
"""

import json
import re
from pathlib import Path

VERSION = 1
MAX_ENTRIES = 64
MAX_ATTEMPTS = 20
MAX_BYTES = 4096


class MemoryError(ValueError):
    pass


def normalize(root_cause):
    return re.sub(r"\s+", " ", root_cause).strip().casefold()


def scope(model, tasks, max_steps):
    """The setting an attempt was measured in. Two attempts share a scope only when all three match."""
    return {"model": str(model), "tasks": sorted(tasks), "max_steps": int(max_steps)}


def _same_scope(left, right):
    return (
        isinstance(left, dict) and isinstance(right, dict)
        and left.get("model") == right.get("model")
        and left.get("max_steps") == right.get("max_steps")
        and list(left.get("tasks") or []) == list(right.get("tasks") or [])
    )


def _required(mapping, keys, kind="attempt"):
    if type(mapping) is not dict:
        raise MemoryError(f"Each {kind} must be a JSON object.")
    missing = [key for key in keys if key not in mapping]
    if missing:
        raise MemoryError(f"An {kind} is missing {', '.join(missing)}.")


class Memory:
    """The improvement record: entries keyed by root cause, each with its attempts."""

    def __init__(self, entries=None, dropped=0):
        self.entries = list(entries or [])
        self.dropped = int(dropped)

    def __len__(self):
        return len(self.entries)

    def attempts(self):
        return sum(len(entry["attempts"]) for entry in self.entries)

    @classmethod
    def load(cls, path):
        path = Path(path)
        if not path.exists():
            return cls()
        try:
            data = json.loads(path.read_text())
        except (OSError, UnicodeError, json.JSONDecodeError) as error:
            raise MemoryError("Could not read the improvement record.") from error
        if type(data) is not dict or data.get("version") != VERSION:
            raise MemoryError("The improvement record must be a version 1 object.")
        entries = data.get("entries")
        if type(entries) is not list:
            raise MemoryError("The improvement record needs an entries list.")
        for entry in entries:
            _required(entry, ("root_cause", "attempts"), "entry")
            if type(entry["root_cause"]) is not str or not entry["root_cause"].strip():
                raise MemoryError("An entry needs a root cause.")
            if type(entry["attempts"]) is not list:
                raise MemoryError("An entry needs an attempts list.")
            for attempt in entry["attempts"]:
                _required(attempt, ("change", "rationale", "predicted", "observed", "provenance", "overlay_sha256"))
        dropped = data.get("dropped", 0)
        if type(dropped) is not int or dropped < 0:
            raise MemoryError("The dropped count must be a whole number.")
        return cls(entries, dropped)

    def save(self, path):
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({"version": VERSION, "dropped": self.dropped, "entries": self.entries}, indent=2) + "\n")

    def entry(self, root_cause):
        key = normalize(root_cause)
        for entry in self.entries:
            if normalize(entry["root_cause"]) == key:
                return entry
        return None

    def record(self, root_cause, change, rationale, predicted, observed, provenance, overlay_sha256):
        """Append one attempt to the entry for this root cause, creating the entry when it is new."""
        if type(root_cause) is not str or not root_cause.strip():
            raise MemoryError("An attempt needs a root cause.")
        if type(overlay_sha256) is not str or not overlay_sha256:
            raise MemoryError("An attempt needs the overlay it measured.")
        attempt = {
            "change": change, "rationale": rationale, "predicted": predicted,
            "observed": observed, "provenance": provenance, "overlay_sha256": overlay_sha256,
        }
        entry = self.entry(root_cause)
        if entry is None:
            entry = {"root_cause": root_cause.strip(), "attempts": []}
            self.entries.append(entry)
        entry["attempts"].append(attempt)
        del entry["attempts"][:-MAX_ATTEMPTS]
        while len(self.entries) > MAX_ENTRIES:
            self.entries.pop(0)
            self.dropped += 1
        return attempt

    def repeated(self, overlay_sha256, setting):
        """True when this exact overlay was already measured in this setting and did not gain.

        Only the identical change is held back. A different change for the same problem is not,
        because a first fix to a problem routinely fails and a second one works. An attempt whose
        evaluation did not complete has no outcome, so it never rules out a retry.
        """
        for entry in self.entries:
            for attempt in entry["attempts"]:
                observed = attempt.get("observed")
                gain = observed.get("gain") if isinstance(observed, dict) else None
                if (
                    attempt.get("overlay_sha256") == overlay_sha256
                    and type(gain) in (int, float) and gain <= 0
                    and _same_scope(attempt.get("provenance"), setting)
                ):
                    return True
        return False

    def measured(self, setting):
        """The root causes this setting already has a measured attempt for, in record order.

        For the ledger only: it tells a reader which problems have evidence here. It does not
        decide what may be proposed.
        """
        found = []
        for entry in self.entries:
            for attempt in entry["attempts"]:
                observed = attempt.get("observed")
                gain = observed.get("gain") if isinstance(observed, dict) else None
                if type(gain) in (int, float) and _same_scope(attempt.get("provenance"), setting):
                    found.append(entry["root_cause"])
                    break
        return found

    def render(self):
        """The record as the proposer reads it, bounded to MAX_BYTES.

        Oldest entries drop first when the text is too long, so the newest evidence survives.
        """
        lines = []
        for entry in reversed(self.entries):
            attempts = entry["attempts"]
            last = attempts[-1] if attempts else None
            gain = last["observed"].get("gain") if last else None
            summary = "no attempt yet" if last is None else f"{len(attempts)} attempt(s), last gain {gain}"
            lines.append(f"- {entry['root_cause']}: {summary}")
            for attempt in reversed(attempts):
                observed = attempt.get("observed") or {}
                setting = attempt.get("provenance") or {}
                lines.append(
                    f"    tried {attempt['change']} on model {setting.get('model')} at "
                    f"{setting.get('max_steps')} steps; expected {attempt.get('rationale')}; "
                    f"measured score {observed.get('score')}"
                )
        kept = []
        size = 0
        for line in lines:
            if size + len(line) + 1 > MAX_BYTES:
                break
            kept.append(line)
            size += len(line) + 1
        return "\n".join(kept)


def observed_outcome(baseline_score, candidate):
    """The measured result of one attempt, in the shape the record stores."""
    if candidate.get("status") != "complete":
        return {"status": "incomplete"}
    gain = round(candidate["score"] - baseline_score, 6)
    return {
        "status": "complete", "score": candidate["score"], "baseline": baseline_score, "gain": gain,
        "tasks": {row["task"]: row["score"] for row in candidate.get("tasks", [])},
        "statuses": candidate.get("statuses", {}),
    }
