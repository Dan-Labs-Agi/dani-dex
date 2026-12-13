import json
import tempfile
import unittest
from pathlib import Path

from osworld_harness import Overlay, OverlayError, Recovery, load_overlay


class OverlayTest(unittest.TestCase):
    def load(self, raw):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "overlay.json"
            path.write_text(raw)
            return load_overlay(path)

    def test_typed_overlay_round_trips(self):
        overlay = self.load(json.dumps({
            "version": 1, "prompt_guidance": "Use exact coordinates.", "skill_text": "Check the title bar.",
            "emphasize_actions": ["CLICK", "DONE"], "history_window": 3, "recovery": "format_reminder",
        }))
        self.assertEqual(self.load(overlay.serialize()), overlay)
        self.assertEqual(self.load(overlay.serialize()).digest(), overlay.digest())
        self.assertEqual(self.load('{"version":1}'), Overlay())
        self.assertEqual(overlay.recovery, Recovery.FORMAT_REMINDER)
        self.assertIn("CLICK, DONE", overlay.guidance())
        self.assertIn('"action_type":"WAIT"', overlay.feedback(3, "Use one action."))

    def test_controls_and_unknown_fields_are_rejected(self):
        for key in (
            "permissions", "validate_action", "allowlist", "api_key", "endpoint", "model", "credentials",
            "scoring", "evaluator", "max_steps", "timeout", "vm_setup", "provider", "task", "write_path",
        ):
            with self.subTest(key=key), self.assertRaises(OverlayError):
                self.load(json.dumps({"version": 1, key: "override"}))

    def test_bad_values_do_not_coerce_or_expand_authority(self):
        for raw in (
            '{"version":true}', '{"version":1,"version":1}', '{"version":2}', '{}', '[]',
            '{"version":1,"history_window":true}', '{"version":1,"history_window":0}',
            '{"version":1,"emphasize_actions":["EXEC"]}', '{"version":1,"emphasize_actions":["DONE","DONE"]}',
            '{"version":1,"skill_text":{"command":"invalid"}}',
            '{"version":1,"recovery":"run_command"}', '{"version":1,"prompt_guidance":"\\u0000"}',
            json.dumps({"version": 1, "prompt_guidance": "x" * 513}),
            json.dumps({"version": 1, "prompt_guidance": "x" * 8192}),
        ):
            with self.subTest(raw=raw[:100]), self.assertRaises(OverlayError):
                self.load(raw)
