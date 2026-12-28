import json
import tempfile
import unittest
from argparse import Namespace
from collections import Counter
from dataclasses import replace
from pathlib import Path
from unittest.mock import patch

from osworld_bench import MANIFEST, REPLAY, REVISION
from osworld_harness import Overlay, Recovery, load_overlay
from osworld_rsi import FINISH_GUIDANCE, FORMAT_GUIDANCE, propose, read_result, run


class RsiTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.task = next(iter(REPLAY))
        self.args = Namespace(task=[self.task], max_steps=8, model="1", osworld=self.root, output=self.root / "run")
        self.args.resume = False

    def fake_evaluator(self, candidate_score, candidate_backend, candidate_complete=True):
        def execute(command, check):
            values = dict(zip(command[3::2], command[4::2]))
            directory = Path(values["--output"])
            overlay = load_overlay(Path(values["--overlay"]))
            self.assertEqual(values["--model"], "1")
            self.assertEqual(values["--max-steps"], "8")
            self.assertEqual(values["--task"], self.task)
            candidate = directory.name == "candidate"
            if candidate:
                self.assertEqual(overlay.prompt_guidance, FORMAT_GUIDANCE)
                self.assertEqual(overlay, Overlay(prompt_guidance=FORMAT_GUIDANCE))
                if not candidate_complete:
                    return Namespace(returncode=1)
            else:
                self.assertEqual(overlay, Overlay())
            directory.mkdir()
            score = candidate_score if candidate else 0.0
            self.write_report(directory, overlay, score, candidate_backend if candidate else "frozen-model")
            return Namespace(returncode=0)
        return execute

    def write_report(self, directory, overlay, score, backend):
        (directory / "score.json").write_text(json.dumps({
            "model": "1", "mode": "model", "status": "complete", "manifest": MANIFEST, "osworld_revision": REVISION,
            "provider": "docker", "observation": "screenshot+a11y_tree", "action_space": "computer_13+code", "max_steps": 8,
            "overlay_sha256": overlay.digest(), "score": score,
            "tasks": [{"task": self.task, "steps": 1, "score": score, "outcome": "done"}],
        }))
        (directory / "trajectory.jsonl").write_text(json.dumps({
            "task": self.task, "step": 1, "model": "1", "status": "invalid_action", "effective_backend": backend,
        }) + "\n")

    def test_one_change_and_strict_promotion(self):
        with patch("osworld_rsi.subprocess.run", side_effect=self.fake_evaluator(1, "frozen-model")) as launch:
            self.assertTrue(run(self.args, Overlay()))
        self.assertEqual(launch.call_count, 2)
        ledger = json.loads((self.args.output / "ledger.json").read_text())
        self.assertEqual((ledger["baseline"]["score"], ledger["candidate"]["score"]), (0, 1))
        self.assertEqual(ledger["proposal"], "invalid_action_format")
        self.assertEqual(ledger["winner"], "candidate")
        kept = load_overlay(self.args.output / "incumbent.json")
        self.assertEqual(kept.digest(), ledger["candidate"]["overlay_sha256"])
        self.assertEqual(kept.digest(), ledger["winner_sha256"])

    def test_tie_drift_and_incomplete_keep_incumbent(self):
        for result, backend, complete, reason in (
            (0, "frozen-model", True, "no_strict_gain"),
            (1, "different-model", True, "backend_changed_or_unverified"),
            (1, None, True, "backend_changed_or_unverified"),
            (1, "frozen-model", False, "candidate_incomplete"),
        ):
            with self.subTest(reason=reason):
                self.args.output = self.root / reason / str(backend)
                with patch("osworld_rsi.subprocess.run", side_effect=self.fake_evaluator(result, backend, complete)):
                    self.assertEqual(run(self.args, Overlay()), complete)
                ledger = json.loads((self.args.output / "ledger.json").read_text())
                self.assertEqual(ledger["decision"], reason)
                self.assertEqual(ledger["winner"], "incumbent")
                self.assertEqual(load_overlay(self.args.output / "incumbent.json"), Overlay())

    def test_rejects_trace_with_wrong_step(self):
        self.write_report(self.root, Overlay(), 0, "frozen-model")
        path = self.root / "trajectory.jsonl"
        path.write_text(path.read_text().replace('"step": 1', '"step": 2'))
        with self.assertRaisesRegex(ValueError, "Unexpected evaluation trajectory"):
            read_result(self.root, "1", [self.task], 8, Overlay())

    def test_resume_retries_only_candidate_and_keeps_failed_attempt(self):
        execute = self.fake_evaluator(1, "frozen-model", candidate_complete=False)

        def fail_candidate(command, check):
            directory = Path(command[command.index("--output") + 1])
            if directory.name == "candidate":
                directory.mkdir()
                (directory / "score.json").write_text('{"status":"incomplete"}')
            return execute(command, check)

        with patch("osworld_rsi.subprocess.run", side_effect=fail_candidate):
            self.assertFalse(run(self.args, Overlay()))
        self.args.resume = True
        with patch("osworld_rsi.subprocess.run", side_effect=self.fake_evaluator(1, "frozen-model")) as launch:
            self.assertTrue(run(self.args, Overlay()))
        launch.assert_called_once()
        self.assertEqual(Path(launch.call_args.args[0][-3]).name, "candidate")
        ledger = json.loads((self.args.output / "ledger.json").read_text())
        self.assertEqual((ledger["baseline"]["score"], ledger["candidate"]["score"]), (0, 1))
        self.assertEqual(ledger["decision"], "strict_gain")
        self.assertEqual(json.loads((self.args.output / "candidate-attempt-1" / "score.json").read_text()),
                         {"status": "incomplete"})

    def test_resume_retries_incomplete_baseline_only_with_original_settings(self):
        with patch("osworld_rsi.subprocess.run", return_value=Namespace(returncode=1)):
            self.assertFalse(run(self.args, Overlay()))
        self.args.resume = True
        self.args.max_steps = 7
        with patch("osworld_rsi.subprocess.run") as launch:
            with self.assertRaisesRegex(ValueError, "Resume requires the same"):
                run(self.args, Overlay())
        launch.assert_not_called()
        self.args.max_steps = 8
        with patch("osworld_rsi.subprocess.run", side_effect=self.fake_evaluator(0, "frozen-model")) as launch:
            self.assertTrue(run(self.args, Overlay()))
        self.assertEqual(launch.call_count, 2)

    def test_proposals_can_change_one_scope_at_a_time(self):
        initial = Overlay(prompt_guidance=FORMAT_GUIDANCE)
        rejected = Counter(invalid_action=1)
        capped = Counter(step_limit=1)
        recovery = replace(initial, recovery=Recovery.FORMAT_REMINDER)
        tools = replace(recovery, emphasize_actions=("CLICK", "PRESS", "HOTKEY"))
        skill = replace(tools, skill_text=FINISH_GUIDANCE)
        self.assertEqual(propose(initial, rejected, capped), (recovery, "invalid_action_feedback"))
        self.assertEqual(propose(recovery, rejected, capped), (tools, "invalid_action_tool_guidance"))
        self.assertEqual(propose(tools, rejected, capped), (skill, "step_limit"))
        self.assertEqual(propose(skill, rejected, capped), (replace(skill, history_window=4), "step_limit_short_history"))
