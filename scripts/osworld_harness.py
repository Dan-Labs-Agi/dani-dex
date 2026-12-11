import hashlib
import json
from dataclasses import dataclass
from enum import Enum


ACTIONS = frozenset({
    "CLICK", "DOUBLE_CLICK", "RIGHT_CLICK", "MOVE_TO", "DRAG_TO", "SCROLL",
    "PRESS", "HOTKEY", "TYPING", "WAIT", "DONE", "FAIL",
})


class OverlayError(ValueError):
    pass


class Recovery(str, Enum):
    DEFAULT = "default"
    FORMAT_REMINDER = "format_reminder"


@dataclass(frozen=True)
class Overlay:
    prompt_guidance: str = ""
    skill_text: str = ""
    emphasize_actions: tuple[str, ...] = ()
    history_window: int = 100
    recovery: Recovery = Recovery.DEFAULT

    def data(self):
        return {
            "version": 1, "prompt_guidance": self.prompt_guidance, "skill_text": self.skill_text,
            "emphasize_actions": list(self.emphasize_actions), "history_window": self.history_window,
            "recovery": self.recovery.value,
        }

    def serialize(self):
        return json.dumps(self.data(), sort_keys=True, separators=(",", ":")) + "\n"

    def digest(self):
        return hashlib.sha256(self.serialize().encode()).hexdigest()

    def guidance(self):
        parts = [self.prompt_guidance, self.skill_text]
        if self.emphasize_actions:
            parts.append("When suitable, consider these listed actions first: " + ", ".join(self.emphasize_actions) + ".")
        return "\n".join(part for part in parts if part)

    def feedback(self, step, error):
        message = f"Step {step} rejected and not executed: {error}"
        if self.recovery is Recovery.FORMAT_REMINDER:
            message += ' Use this shape: {"action_type":"WAIT","parameters":{}}. Choose the action the task needs.'
        return message


def unique_object(pairs):
    obj = {}
    for key, value in pairs:
        if key in obj:
            raise OverlayError("Overlay fields must occur only once.")
        obj[key] = value
    return obj


def load_overlay(path):
    with path.open("rb") as stream:
        raw = stream.read(8193)
    if len(raw) > 8192:
        raise OverlayError("Overlay exceeds 8192 bytes.")
    try:
        data = json.loads(raw, object_pairs_hook=unique_object)
    except (UnicodeError, json.JSONDecodeError, RecursionError):
        raise OverlayError("Overlay must be a versioned JSON object.") from None
    default = Overlay()
    if (
        type(data) is not dict or data.keys() - default.data().keys()
        or type(data.get("version")) is not int or data["version"] != 1
    ):
        raise OverlayError("Overlay version or field is not allowed.")
    data = default.data() | data
    for field in ("prompt_guidance", "skill_text"):
        value = data[field]
        if type(value) is not str or len(value) > 512 or any(not (32 <= ord(c) <= 126 or c == "\n") for c in value):
            raise OverlayError("Overlay text must be printable ASCII and at most 512 characters.")
    names = data["emphasize_actions"]
    if (
        type(names) is not list or len(names) > len(ACTIONS)
        or any(type(name) is not str or name not in ACTIONS for name in names)
        or len(set(names)) != len(names)
    ):
        raise OverlayError("Tool presentation must name distinct allowed actions.")
    window = data["history_window"]
    if type(window) is not int or not 1 <= window <= 100:
        raise OverlayError("Episode history window must be an integer from 1 to 100.")
    try:
        recovery = Recovery(data["recovery"])
    except ValueError:
        raise OverlayError("Recovery strategy is not allowed.") from None
    return Overlay(data["prompt_guidance"], data["skill_text"], tuple(names), window, recovery)
