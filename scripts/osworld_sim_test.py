import json
import tempfile
import unittest
from argparse import Namespace
from collections import Counter
from pathlib import Path
from unittest.mock import patch

from osworld_bench import MANIFEST, REPLAY, REVISION
from osworld_harness import Overlay, Recovery, load_overlay
from osworld_rsi import FORMAT_GUIDANCE, propose, run
from osworld_sim import MAX_BYTES, Memory, MemoryError, observed_outcome, scope

SETTING = {"model": "1", "tasks": ["a/1"], "max_steps": 8}
FORMAT_OVERLAY = Overlay(prompt_guidance=FORMAT_GUIDANCE).digest()


def attempt(gain, setting=None, overlay=FORMAT_OVERLAY, **overrides):
    values = {
        "change": "prompt_guidance (overlay 0123456789ab)",
        "rationale": "one example of the accepted shape",
        "predicted": {"removes": "invalid_action", "count": 2},
        "observed": {"status": "complete", "score": 0.5, "baseline": 0.5 - gain, "gain": gain},
        "provenance": dict(setting or SETTING) | {"round": 1},
        "overlay_sha256": overlay,
    }
    values.update(overrides)
    return values


class MemoryTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)

    def test_merges_attempts_under_one_root_cause(self):
        memory = Memory()
        memory.record("Step limit", **attempt(-0.1))
        memory.record("  step   LIMIT ", **attempt(0.2, overlay="other"))
        self.assertEqual(len(memory), 1)
        self.assertEqual(memory.attempts(), 2)
        self.assertEqual([row["observed"]["gain"] for row in memory.entries[0]["attempts"]], [-0.1, 0.2])
        self.assertEqual(memory.entries[0]["root_cause"], "Step limit")

    def test_only_the_identical_change_is_held_back(self):
        memory = Memory()
        self.assertFalse(memory.repeated(FORMAT_OVERLAY, SETTING))
        memory.record("invalid_action_format", **attempt(0))
        self.assertTrue(memory.repeated(FORMAT_OVERLAY, SETTING))
        self.assertFalse(memory.repeated("a different overlay", SETTING))
        self.assertFalse(memory.repeated(FORMAT_OVERLAY, scope("2", ["a/1"], 8)))
        self.assertFalse(memory.repeated(FORMAT_OVERLAY, scope("1", ["a/1"], 15)))
        self.assertFalse(memory.repeated(FORMAT_OVERLAY, scope("1", ["a/1", "b/2"], 8)))

    def test_a_second_fix_for_the_same_problem_is_still_proposed(self):
        # One problem has more than one fix, so a failed attempt on it must not close the problem.
        memory = Memory()
        memory.record("invalid_action_format", **attempt(0, overlay="first-attempt"))
        self.assertFalse(memory.repeated(FORMAT_OVERLAY, SETTING))
        self.assertEqual(memory.measured(SETTING), ["invalid_action_format"])

    def test_a_gain_or_an_unfinished_attempt_holds_nothing_back(self):
        gained = Memory()
        gained.record("invalid_action_format", **attempt(0.4))
        self.assertFalse(gained.repeated(FORMAT_OVERLAY, SETTING))
        unfinished = Memory()
        unfinished.record("invalid_action_format", **attempt(0, observed={"status": "incomplete"}))
        self.assertFalse(unfinished.repeated(FORMAT_OVERLAY, SETTING))

    def test_render_keeps_the_newest_within_the_byte_cap(self):
        memory = Memory()
        for index in range(40):
            memory.record(f"problem {index}", **attempt(0.1))
        text = memory.render()
        self.assertLessEqual(len(text.encode()), MAX_BYTES)
        self.assertIn("problem 39", text)
        self.assertNotIn("problem 0:", text)

    def test_records_are_bounded(self):
        memory = Memory()
        for index in range(80):
            memory.record(f"problem {index}", **attempt(0.1))
        self.assertEqual(len(memory), 64)
        self.assertEqual(memory.dropped, 16)
        memory.record("one problem", **attempt(0.1))
        for _ in range(30):
            memory.record("one problem", **attempt(0.1))
        self.assertEqual(len(memory.entry("one problem")["attempts"]), 20)

    def test_round_trip_and_malformed_records(self):
        memory = Memory()
        memory.record("invalid_action_format", **attempt(0))
        path = self.root / "sim.json"
        memory.save(path)
        self.assertTrue(Memory.load(path).repeated(FORMAT_OVERLAY, SETTING))
        self.assertEqual(Memory.load(self.root / "missing.json").entries, [])
        path.write_text(json.dumps({"version": 2, "entries": []}))
        with self.assertRaisesRegex(MemoryError, "version 1"):
            Memory.load(path)
        path.write_text(json.dumps({"version": 1, "entries": [{"root_cause": "x"}]}))
        with self.assertRaisesRegex(MemoryError, "attempts"):
            Memory.load(path)
        path.write_text(json.dumps({"version": 1, "entries": [
            {"root_cause": "x", "attempts": [{"change": "c", "rationale": "r", "predicted": {},
                                              "observed": {}, "provenance": {}}]},
        ]}))
        with self.assertRaisesRegex(MemoryError, "overlay_sha256"):
            Memory.load(path)
        path.write_text("{")
        with self.assertRaisesRegex(MemoryError, "Could not read"):
            Memory.load(path)

    def test_outcome_is_incomplete_without_a_measured_candidate(self):
        self.assertEqual(observed_outcome(0.5, {"status": "incomplete"}), {"status": "incomplete"})
        outcome = observed_outcome(0.25, {
            "status": "complete", "score": 0.5, "tasks": [{"task": "a/1", "score": 0.5}], "statuses": {"executed": 1},
        })
        self.assertEqual((outcome["gain"], outcome["tasks"]), (0.25, {"a/1": 0.5}))


class ProposalTest(unittest.TestCase):
    def setUp(self):
        self.rejected = Counter(invalid_action=1)
        self.capped = Counter(step_limit=1)

    def test_a_change_already_measured_here_is_held_back(self):
        memory = Memory()
        memory.record("invalid_action_format", **attempt(0))
        skipped = []
        candidate, reason = propose(Overlay(), self.rejected, self.capped, memory, SETTING, skipped)
        self.assertEqual(reason, "invalid_action_feedback")
        self.assertEqual(candidate.recovery, Recovery.FORMAT_REMINDER)
        self.assertEqual(skipped, ["invalid_action_format"])

    def test_a_different_change_for_the_same_problem_is_proposed_again(self):
        memory = Memory()
        memory.record("invalid_action_format", **attempt(0, overlay="an earlier shape"))
        self.assertEqual(propose(Overlay(), self.rejected, self.capped, memory, SETTING)[1], "invalid_action_format")

    def test_every_measured_change_reports_no_untried_change(self):
        memory = Memory()
        shapes = (
            Overlay(prompt_guidance=FORMAT_GUIDANCE),
            Overlay(recovery=Recovery.FORMAT_REMINDER),
            Overlay(emphasize_actions=("CLICK", "PRESS", "HOTKEY")),
        )
        for shape in shapes:
            memory.record("invalid_action_format", **attempt(0, overlay=shape.digest()))
        self.assertEqual(propose(Overlay(), self.rejected, Counter(), memory, SETTING), (None, "no_untried_change"))

    def test_without_a_record_the_first_change_is_unchanged(self):
        self.assertEqual(propose(Overlay(), self.rejected, self.capped)[1], "invalid_action_format")
        self.assertEqual(propose(Overlay(), Counter(), Counter(), None, None), (None, "no_applicable_change"))


class SimRunTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.task = next(iter(REPLAY))
        self.sim = self.root / "sim.json"

    def args(self, name, sim=True):
        values = Namespace(
            task=[self.task], max_steps=8, model="1", osworld=self.root,
            output=self.root / name, resume=False,
        )
        if sim:
            values.sim = self.sim
        return values

    def evaluator(self, candidate_score):
        def execute(command, check):
            values = dict(zip(command[3::2], command[4::2]))
            directory = Path(values["--output"])
            overlay = load_overlay(Path(values["--overlay"]))
            directory.mkdir()
            score = candidate_score if directory.name == "candidate" else 0.0
            (directory / "score.json").write_text(json.dumps({
                "model": "1", "mode": "model", "status": "complete", "manifest": MANIFEST,
                "osworld_revision": REVISION, "provider": "docker", "observation": "screenshot+a11y_tree",
                "action_space": "computer_13+code", "max_steps": 8, "overlay_sha256": overlay.digest(),
                "score": score,
                "tasks": [{"task": self.task, "steps": 1, "score": score, "outcome": "done"}],
            }))
            (directory / "trajectory.jsonl").write_text(json.dumps({
                "task": self.task, "step": 1, "model": "1", "status": "invalid_action",
                "effective_backend": "frozen-model",
            }) + "\n")
            return Namespace(returncode=0)
        return execute

    def test_a_measured_change_is_recorded_and_not_measured_again(self):
        with patch("osworld_rsi.subprocess.run", side_effect=self.evaluator(0)):
            self.assertTrue(run(self.args("first"), Overlay()))
        ledger = json.loads((self.root / "first" / "ledger.json").read_text())
        self.assertEqual(ledger["decision"], "no_strict_gain")
        self.assertEqual(ledger["sim"]["attempts"], 1)
        entry = Memory.load(self.sim).entry("invalid_action_format")
        self.assertEqual(entry["attempts"][0]["observed"]["gain"], 0)
        self.assertEqual(entry["attempts"][0]["predicted"], {"removes": "invalid_action", "count": 1})
        self.assertEqual(entry["attempts"][0]["overlay_sha256"], FORMAT_OVERLAY)
        self.assertEqual(entry["attempts"][0]["change"].split(" ")[0], "prompt_guidance")
        with patch("osworld_rsi.subprocess.run", side_effect=self.evaluator(0)):
            self.assertTrue(run(self.args("second"), Overlay()))
        second = json.loads((self.root / "second" / "ledger.json").read_text())
        self.assertEqual(second["proposal"], "invalid_action_feedback")
        self.assertEqual(second["sim"]["skipped"], ["invalid_action_format"])
        self.assertEqual(second["sim"]["measured"], ["invalid_action_format", "invalid_action_feedback"])
        self.assertEqual(Memory.load(self.sim).attempts(), 2)

    def test_a_run_without_the_flag_writes_no_record(self):
        with patch("osworld_rsi.subprocess.run", side_effect=self.evaluator(0)):
            self.assertTrue(run(self.args("plain", sim=False), Overlay()))
        self.assertFalse(self.sim.exists())
        self.assertNotIn("sim", json.loads((self.root / "plain" / "ledger.json").read_text()))


if __name__ == "__main__":
    unittest.main()
