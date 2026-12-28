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
from osworld_sim import Memory, observed_outcome, scope


BENCH = Path(__file__).with_name("osworld_bench.py").resolve()
FIELDS = ("prompt_guidance", "skill_text", "emphasize_actions", "history_window", "recovery")
FORMAT_GUIDANCE = (
    'Return one action only. For example: {"action_type":"PRESS","parameters":{"key":"enter"}}. '
    "Use integer screenshot pixels for clicks and a JSON array of lowercase key names for HOTKEY. "
    "Do not include reasoning or Markdown."
)
FINISH_GUIDANCE = (
    "After each action, check the new screenshot. If the requested result is visible, return DONE. "
    "If the same action made no progress, inspect the screenshot and choose a different next step."
)


RATIONALE = {
    "invalid_action_format": (
        "the model sent actions the run cannot parse, so one example of the accepted shape should remove them"
    ),
    "invalid_action_feedback": (
        "the rejection said nothing the model could act on, so naming the accepted shape should remove them"
    ),
    "invalid_action_tool_guidance": (
        "the model reached for actions that were not presented, so naming the accepted ones should remove them"
    ),
    "step_limit": (
        "the run spent its steps without stopping, so a finish check after each action should end tasks earlier"
    ),
    "step_limit_short_history": (
        "the run spent its steps without stopping, so a shorter history should keep the model on the task"
    ),
}

TARGET = {
    "invalid_action_format": "invalid_action",
    "invalid_action_feedback": "invalid_action",
    "invalid_action_tool_guidance": "invalid_action",
    "step_limit": "step_limit",
    "step_limit_short_history": "step_limit",
}


def candidates(incumbent, statuses, outcomes):
    """The changes this run's failure counts call for, in the order to try them."""
    if statuses["invalid_action"] and incumbent.prompt_guidance != FORMAT_GUIDANCE:
        yield "invalid_action_format", replace(incumbent, prompt_guidance=FORMAT_GUIDANCE)
    if statuses["invalid_action"] and incumbent.recovery is not Recovery.FORMAT_REMINDER:
        yield "invalid_action_feedback", replace(incumbent, recovery=Recovery.FORMAT_REMINDER)
    if statuses["invalid_action"] and not incumbent.emphasize_actions:
        yield "invalid_action_tool_guidance", replace(
            incumbent, emphasize_actions=("CLICK", "PRESS", "HOTKEY"),
        )
    if outcomes["step_limit"] and incumbent.skill_text != FINISH_GUIDANCE:
        yield "step_limit", replace(incumbent, skill_text=FINISH_GUIDANCE)
    if outcomes["step_limit"] and incumbent.history_window > 4:
        yield "step_limit_short_history", replace(incumbent, history_window=4)


def propose(incumbent, statuses, outcomes, memory=None, setting=None, skipped=None):
    """Pick the next change to measure, holding back a change this setting already measured without a gain."""
    held = [] if skipped is None else skipped
    for reason, candidate in candidates(incumbent, statuses, outcomes):
        if memory is not None and setting is not None and memory.repeated(candidate.digest(), setting):
            held.append(reason)
            continue
        return candidate, reason
    return None, "no_untried_change" if held else "no_applicable_change"


def changed_field(before, after):
    names = [name for name in FIELDS if getattr(before, name) != getattr(after, name)]
    return ", ".join(names)


def read_result(directory, model, tasks, max_steps, overlay):
    report = json.loads((directory / "score.json").read_text())
    expected = {
        "status": "complete", "mode": "model", "model": model, "manifest": MANIFEST,
        "osworld_revision": REVISION, "provider": "docker", "action_space": "computer_13+code",
        "observation": "screenshot+a11y_tree", "max_steps": max_steps, "overlay_sha256": overlay.digest(),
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
    directory = output / label
    if directory.exists():
        for attempt in range(1, sys.maxsize):
            archive = output / f"{label}-attempt-{attempt}"
            if not archive.exists():
                directory.rename(archive)
                break
    path = output / f"{label}.json"
    path.write_text(overlay.serialize())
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


def resume_baseline(output, expected, args, incumbent):
    try:
        prior = json.loads((output / "ledger.json").read_text())
        baseline = prior["baseline"]
        if (any(prior[key] != expected[key] for key in ("version", "osworld_revision", "model", "tasks", "max_steps"))
            or baseline["overlay_sha256"] != incumbent.digest()):
            raise ValueError("Resume requires the same model, tasks, step cap, and input overlay.")
        if prior["decision"] == "incumbent_incomplete" and baseline["status"] == "incomplete":
            return None
        if prior["decision"] != "candidate_incomplete" or baseline["status"] != "complete":
            raise ValueError("Only an incomplete iteration can resume.")
        score, backends = read_result(output / "baseline", args.model, args.task, args.max_steps, incumbent)
        candidate, reason = propose(
            incumbent, Counter(score["statuses"]), Counter(row["outcome"] for row in score["tasks"]),
        )
        if candidate is None or reason != prior["proposal"] or candidate.digest() != prior["candidate"]["overlay_sha256"]:
            raise ValueError("The candidate overlay changed. Use a new output directory.")
    except (OSError, KeyError, TypeError, AttributeError) as error:
        raise ValueError("Could not read the previous evaluation for resume.") from error
    return baseline | score, backends


def run(args, incumbent):
    output = args.output.resolve()
    sim = getattr(args, "sim", None)
    memory = Memory.load(sim) if sim else None
    setting = scope(args.model, args.task, args.max_steps)
    ledger = {
        "version": 1, "osworld_revision": REVISION, "model": args.model, "tasks": args.task,
        "max_steps": args.max_steps, "decision": "incumbent_incomplete", "winner": "incumbent",
    }
    saved = None
    if args.resume:
        saved = resume_baseline(output, ledger, args, incumbent)
    else:
        output.mkdir(parents=True, mode=0o700)
    baseline, initial_backends = saved or evaluate(args, output, "baseline", incumbent)
    ledger["baseline"] = baseline
    winner = incumbent
    held = []
    if baseline["status"] == "complete":
        statuses, outcomes = Counter(baseline["statuses"]), Counter(row["outcome"] for row in baseline["tasks"])
        candidate, reason = propose(incumbent, statuses, outcomes, memory, setting, held)
        ledger["proposal"] = reason
        ledger["decision"] = reason
        if candidate is not None:
            result, backends = evaluate(args, output, "candidate", candidate)
            ledger["candidate"] = result
            ledger["decision"] = decision(baseline, result, initial_backends, backends)
            if ledger["decision"] == "strict_gain":
                ledger["winner"] = "candidate"
                winner = candidate
            if memory is not None:
                counted = statuses if TARGET[reason] == "invalid_action" else outcomes
                memory.record(
                    reason,
                    change=f"{changed_field(incumbent, candidate)} (overlay {candidate.digest()[:12]})",
                    rationale=RATIONALE[reason],
                    predicted={"removes": TARGET[reason], "count": counted[TARGET[reason]]},
                    observed=observed_outcome(baseline["score"], result),
                    provenance=setting | {"round": memory.attempts() + 1},
                    overlay_sha256=candidate.digest(),
                )
    if memory is not None:
        memory.save(sim)
        ledger["sim"] = {
            "path": str(sim), "entries": len(memory), "attempts": memory.attempts(),
            "skipped": held, "measured": memory.measured(setting),
        }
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
    parser.add_argument("--resume", action="store_true", help="Retry an incomplete arm in an existing output directory.")
    parser.add_argument(
        "--sim", type=Path,
        help="Keep the improvement record in this JSON file, and do not measure the same change twice "
        "under the same model, tasks and step cap.",
    )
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
