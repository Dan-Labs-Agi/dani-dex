# Run the OSWorld-Verified benchmark

Use a Linux host with local Docker and KVM access. The adapter binds the guest ports to loopback.
Unset `OSWORLD_VM_SECRET_MOUNTS` so the guest cannot receive local credentials. Clone
[OSWorld](https://github.com/xlang-ai/OSWorld)
and check out `10f830d8af0557c72c4a43b7a8a9e49fce09e3cd`. Create a Python virtual environment
in that checkout and install its `requirements.txt`. The Docker provider downloads the Ubuntu
disk and container on first use. Allow for the compressed disk, extracted disk, and guest storage.

From the dani-dex checkout, run the three-task deterministic smoke test:

```sh
/path/to/OSWorld/.venv/bin/python scripts/osworld_bench.py --osworld /path/to/OSWorld --smoke --output .openbot-build/osworld-smoke
```

The replay sends a fixed action sequence to the benchmark guest. It tests guest reset, screenshot
capture, action execution, and the official OSWorld evaluator. It does not test model quality.

Use `--model 1` instead of `--smoke` for Dani Free. Start the local Dani Free runtime on port
4190 and make sure its upstream configuration has vision access and available quota. Set
`OSWORLD_MODEL_1_KEY_FILE` if its local client key is not in `~/.config/dani-free/api-key`.
`OSWORLD_MODEL_1_URL` can override the loopback base URL (`http://127.0.0.1:4190/v1`).
Use the private Model 1 setup guide to select and verify the vision route.

Use `--model 2` for the FreeAI account pool or another OpenAI-compatible vision endpoint. Set
`OSWORLD_MODEL_2_URL` to its base URL (for FreeAI, `https://www.freeai.com/api/v1`),
`OSWORLD_MODEL_2_ID` to its vision model identifier,
and `OSWORLD_MODEL_2_KEY_1` through `OSWORLD_MODEL_2_KEY_5` to its API keys. Set only the keys you
have. The client tries the next key on authentication, quota, rate-limit, or server errors.
For a single key you can also use `OSWORLD_MODEL_2_KEY`. The benchmark sends task instructions
and guest screenshot pixels to the selected model endpoint; do not use private guests or data.

Each run uses a new output directory. Repeat `--task DOMAIN/UUID` to select tasks from the pinned
`evaluation_examples/test_all.json` manifest. The default is the same three tasks as the smoke
test. Use `--max-steps` to change the per-task step limit (default 15).

Run the adapter logic tests with `python3 -B -m unittest discover -s scripts -p osworld_bench_test.py`.

`score.json` records the mean official evaluator score for the selected tasks. A rejected
action counts as a step. The adapter sends feedback to the model without executing the action.
After three consecutive rejections or the step limit, the evaluator scores the current guest state.
A run that stops on an endpoint or guest error has no aggregate score. Keep `trajectory.jsonl` local: it records the model label,
the effective backend if the endpoint reports it, action types, and screenshot hashes. It does
not store API keys, screenshot pixels, or typed text. These results are for the listed subset
and action space, not a full OSWorld leaderboard score.

## Run one offline harness improvement iteration

```sh
/path/to/OSWorld/.venv/bin/python -B scripts/osworld_rsi.py \
  --osworld /path/to/OSWorld --model 1 --max-steps 8 \
  --output .openbot-build/osworld-rsi-01
```

The loop measures the incumbent, reads its action rejection and termination counts, and proposes
one change when the counts match a known failure pattern. It measures the candidate on the same
tasks with the same model configuration and step cap. Each task in each arm gets a new guest.
`ledger.json` shows the result and decision. `incumbent.json` contains the overlay to keep. Pass
it as `--incumbent` with a new `--output` directory for another iteration. A failed measurement,
a tie, or a missing or different reported backend cannot replace the incumbent. Backend identity
comes from the model endpoint; the loop does not verify model weights.

After a transient endpoint error, pass `--resume` with the same output directory, input overlay,
model configuration, tasks, and step cap. Verify the endpoint again before resuming. The loop
reuses a validated, completed incumbent measurement but restarts an incomplete arm on fresh
guests. It keeps earlier incomplete results in numbered attempt directories.

An overlay is JSON with `"version": 1` and optional `prompt_guidance`, `skill_text`,
`emphasize_actions`, `history_window` and `recovery` fields. Recovery can be `default` or
`format_reminder`. Guidance is model input only; it cannot change which actions the adapter
accepts. The overlay cannot set model routing, credentials, VM setup, evaluation, step limits,
or permissions. Use `--overlay` with `osworld_bench.py --model` to measure a saved overlay by itself.
These results are development measurements; keep separate tasks for validation before claiming
a general gain. The loop does not change the desktop or gateway harness.

Run the adapter and RSI checks with `python3 -B -m unittest discover -s scripts -p 'osworld*_test.py'`.
