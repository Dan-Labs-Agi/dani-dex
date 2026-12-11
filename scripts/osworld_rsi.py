import argparse
import json
import math
import subprocess
import sys
from collections import Counter
from dataclasses import replace
from pathlib import Path

from osworld_bench import MANIFEST, REPLAY, REVISION, TASK_ID
from osworld_harness import Overlay, Recovery, load_overlay


BENCH = Path(__file__).with_name("osworld_bench.py").resolve()
FORMAT_GUIDANCE = (
    'Return one action only. For example: {"action_type":"PRESS","parameters":{"key":"enter"}}. '
    "Use integer screenshot pixels for clicks and a JSON array of lowercase key names for HOTKEY. "
    "Do not include reasoning or Markdown."
)
FINISH_GUIDANCE = (
    "After each action, check the new screenshot. If the requested result is visible, return DONE. "
    "If the same action made no progress, inspect the screenshot and choose a different next step."
)


def propose(incumbent, statuses, outcomes):
    if statuses["invalid_action"] and incumbent.prompt_guidance != FORMAT_GUIDANCE:
        return replace(incumbent, prompt_guidance=FORMAT_GUIDANCE), "invalid_action_format"
    if statuses["invalid_action"] and incumbent.recovery is not Recovery.FORMAT_REMINDER:
        return replace(incumbent, recovery=Recovery.FORMAT_REMINDER), "invalid_action_feedback"
    if statuses["invalid_action"] and not incumbent.emphasize_actions:
        return replace(incumbent, emphasize_actions=("CLICK", "PRESS", "HOTKEY")), "invalid_action_tool_guidance"
    if outcomes["step_limit"] and incumbent.skill_text != FINISH_GUIDANCE:
        return replace(incumbent, skill_text=FINISH_GUIDANCE), "step_limit"
    if outcomes["step_limit"] and incumbent.history_window > 4:
        return replace(incumbent, history_window=4), "step_limit_short_history"
    return None, "no_applicable_change"


def read_result(directory, model, tasks, max_steps, overlay):
    report = json.loads((directory / "score.json").read_text())
    expected = {
        "status": "complete", "mode": "model", "model": model, "manifest": MANIFEST,
        "osworld_revision": REVISION, "provider": "docker", "action_space": "computer_13",
        "observation": "screenshot", "max_steps": max_steps, "overlay_sha256": overlay.digest(),
    }
    if any(report.get(key) != value for key, value in expected.items()):
        raise ValueError("Unexpected evaluation protocol.")
    rows = report["tasks"]
    if [row["task"] for row in rows] != tasks or any(
        type(row["steps"]) is not int or not 1 <= row["steps"] <= max_steps
        or type(row["score"]) not in (int, float) or not 0 <= row["score"] <= 1
        for row in rows
    ):
        raise ValueError("Unexpected evaluation tasks or scores.")
    mean = sum(row["score"] for row in rows) / len(rows)
    if type(report["score"]) not in (int, float) or not math.isclose(report["score"], mean):
        raise ValueError("Unexpected mean score.")
    statuses, backends = Counter(), set()
    with (directory / "trajectory.jsonl").open() as stream:
        for row in rows:
            for step in range(1, row["steps"] + 1):
                event = json.loads(stream.readline())
                if (event["task"], event["step"], event["model"]) != (row["task"], step, model):
                    raise ValueError("Unexpected evaluation trajectory.")
                status = event["status"]
                if status not in {"executed", "invalid_action"}:
                    raise ValueError("Unexpected trajectory status.")
                statuses[status] += 1
                backends.add(event["effective_backend"])
        if stream.read(1):
            raise ValueError("Unexpected extra trajectory events.")
    return {"score": mean, "tasks": rows, "statuses": dict(statuses)}, backends


def evaluate(args, output, label, overlay):
    path = output / f"{label}.json"
    path.write_text(overlay.serialize())
    directory = output / label
    command = [
        sys.executable, "-B", str(BENCH), "--model", args.model, "--osworld", str(args.osworld),
        "--max-steps", str(args.max_steps), "--overlay", str(path), "--output", str(directory),
    ]
    for task in args.task:
        command.extend(("--task", task))
    result = {"overlay_sha256": overlay.digest(), "report_dir": label, "status": "incomplete"}
    if subprocess.run(command, check=False).returncode:
        return result, set()
    try:
        score, backends = read_result(directory, args.model, args.task, args.max_steps, overlay)
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return result, set()
    return result | score | {"status": "complete"}, backends


def decision(incumbent, candidate, initial_backends, candidate_backends):
    if candidate["status"] != "complete":
        return "candidate_incomplete"
    if (len(initial_backends) != 1 or initial_backends != candidate_backends
        or any(not isinstance(backend, str) or not backend or backend.startswith("account-") and "/" not in backend
               for backend in initial_backends)):
        return "backend_changed_or_unverified"
    if candidate["score"] <= incumbent["score"]:
        return "no_strict_gain"
    return "strict_gain"


def run(args, incumbent):
    output = args.output.resolve()
    output.mkdir(parents=True, mode=0o700)
    ledger = {
        "version": 1, "osworld_revision": REVISION, "model": args.model, "tasks": args.task,
        "max_steps": args.max_steps, "decision": "incumbent_incomplete", "winner": "incumbent",
    }
    baseline, initial_backends = evaluate(args, output, "baseline", incumbent)
    ledger["baseline"] = baseline
    winner = incumbent
    if baseline["status"] == "complete":
        candidate, reason = propose(
            incumbent, Counter(baseline["statuses"]), Counter(row["outcome"] for row in baseline["tasks"]),
        )
        ledger["proposal"] = reason
        ledger["decision"] = reason
        if candidate is not None:
            result, backends = evaluate(args, output, "candidate", candidate)
            ledger["candidate"] = result
            ledger["decision"] = decision(baseline, result, initial_backends, backends)
            if ledger["decision"] == "strict_gain":
                ledger["winner"] = "candidate"
                winner = candidate
    ledger["winner_sha256"] = winner.digest()
    (output / "incumbent.json").write_text(winner.serialize())
    (output / "ledger.json").write_text(json.dumps(ledger, indent=2) + "\n")
    print(f"RSI: {ledger['decision']}; kept {ledger['winner']}. See ledger.json.")
    return ledger["decision"] not in {"incumbent_incomplete", "candidate_incomplete"}


def main():
    parser = argparse.ArgumentParser(description="Run one offline harness improvement iteration on OSWorld-Verified.")
    parser.add_argument("--osworld", type=Path, required=True)
    parser.add_argument("--model", required=True, choices=["1", "2"])
    parser.add_argument("--incumbent", type=Path)
    parser.add_argument("--task", action="append", metavar="DOMAIN/UUID")
    parser.add_argument("--max-steps", type=int, default=8)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    args.task = list(dict.fromkeys(args.task or REPLAY))
    if not 1 <= args.max_steps <= 100 or any(not TASK_ID.fullmatch(task) for task in args.task):
        parser.error("Use 1 to 100 steps and task selectors in domain/UUID format.")
    try:
        incumbent = load_overlay(args.incumbent) if args.incumbent else Overlay()
        return 0 if run(args, incumbent) else 1
    except ValueError as error:
        parser.exit(1, f"{error}\n")
    except OSError:
        parser.exit(1, "Could not read the incumbent or write the RSI output. Use a new output directory.\n")


if __name__ == "__main__":
    sys.exit(main())
