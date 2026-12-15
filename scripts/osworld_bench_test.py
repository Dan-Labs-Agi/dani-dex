import base64
import io
import json
import tempfile
from pathlib import Path
import threading
import unittest
from contextlib import redirect_stdout
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import osworld_bench
from osworld_bench import (
    BenchError, LiveModel, MAX_CODE_LENGTH, MAX_CODE_OUTPUT, ReplayModel, action, execute_code_action,
    format_code_feedback, image_request, live_model, parse_action, parse_model_1_action, parse_trailing_action,
    run_task, validate_action,
)

PNG = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x80\x00\x00\x00\x80"
AX_TREE = """<desktop-frame xmlns:st="https://accessibility.ubuntu.example.org/ns/state"
    xmlns:cp="https://accessibility.ubuntu.example.org/ns/component">
  <push-button name="Open" st:visible="true" st:showing="true" st:enabled="true"
      cp:screencoord="(10, 20)" cp:size="(30, 20)" />
  <push-button name="Hidden" st:visible="true" st:enabled="true"
      cp:screencoord="(50, 20)" cp:size="(30, 20)" />
  <push-button name="Off screen" st:visible="true" st:showing="true" st:enabled="true"
      cp:screencoord="(150, 20)" cp:size="(30, 20)" />
  <push-button name="Bad geometry" st:visible="true" st:showing="true" st:enabled="true"
      cp:screencoord="(50 + 50, 20)" cp:size="(30, 20)" />
</desktop-frame>"""


class FakeDesktop:
    def __init__(self):
        self.actions = []

    def reset(self, task_config):
        self.task = task_config
        return {"screenshot": PNG}

    def step(self, chosen):
        self.actions.append(chosen)
        return {"screenshot": PNG}, 0, chosen["action_type"] == "DONE", {}

    def evaluate(self):
        return 0.25


class AdapterTests(unittest.TestCase):
    def test_invalid_actions_cannot_execute_guest_code(self):
        for invalid in (
            {"command": "print(1)"},
            action("CLICK", x=True, y=8),
            action("CLICK", x=128, y=8),
            action("HOTKEY", keys=["ctrl", "a'); print(1)"]),
            action("DONE", unexpected=True),
        ):
            with self.subTest(invalid=invalid), self.assertRaises(BenchError):
                validate_action(invalid, 128, 128)
        self.assertEqual(validate_action(action("CLICK", x=127, y=8), 128, 128), action("CLICK", x=127, y=8))

    def test_replay_scores_with_evaluator_and_logs_smoke_not_model(self):
        env = FakeDesktop()
        replay = ReplayModel({"task": [action("PRESS", key="enter"), action("DONE")]})
        events = io.StringIO()
        with redirect_stdout(io.StringIO()):
            result = run_task(env, replay, "task", {"instruction": "Press Enter."}, 3, events)
        self.assertEqual({key: result[key] for key in ("task", "score", "steps", "outcome")}, {"task": "task", "score": 0.25, "steps": 2, "outcome": "done"})
        self.assertEqual(env.actions, [action("PRESS", key="enter"), action("DONE")])
        rows = [json.loads(line) for line in events.getvalue().splitlines()]
        self.assertEqual([row["model"] for row in rows], ["smoke", "smoke"])
        self.assertEqual([row["effective_backend"] for row in rows], ["deterministic-replay"] * 2)

    def test_unusable_action_does_not_skip_the_evaluator(self):
        env = FakeDesktop()
        events = io.StringIO()
        replay = ReplayModel({"task": [action("NOT_AN_ACTION")] * 3 + [action("DONE")]})
        with redirect_stdout(io.StringIO()):
            result = run_task(env, replay, "task", {"instruction": "Press Enter."}, 4, events)
        self.assertEqual({key: result[key] for key in ("task", "score", "steps", "outcome")}, {"task": "task", "score": 0.25, "steps": 3, "outcome": "invalid_action"})
        self.assertEqual(env.actions, [])
        self.assertEqual([json.loads(line)["status"] for line in events.getvalue().splitlines()], ["invalid_action"] * 3)

    def test_model_can_recover_from_invalid_actions_with_feedback(self):
        bad = action("CLICK", x=128, y=8)
        press = action("PRESS", key="enter")
        done = action("DONE")
        prompts = []

        class FeedbackModel(ReplayModel):
            label = "1"

            def predict(self, task, step, instruction, screenshot, history):
                request = image_request("test-model", instruction, screenshot, history)
                prompts.append(request["messages"][1]["content"][0]["text"])
                return super().predict(task, step, instruction, screenshot, history)

        env = FakeDesktop()
        events = io.StringIO()
        model = FeedbackModel({"task": [bad, bad, press, bad, bad, done]})
        with redirect_stdout(io.StringIO()):
            result = self.run_without_proof_gate(env, model, "task", {"instruction": "Press Enter."}, 6, events)
        self.assertEqual({key: result[key] for key in ("task", "score", "steps", "outcome")}, {"task": "task", "score": 0.25, "steps": 6, "outcome": "done"})
        self.assertEqual(env.actions, [press, done])
        self.assertIn("Step 1 rejected and not executed: Use an allowed action", prompts[1])
        self.assertNotIn('"x":128', prompts[1])
        self.assertEqual([json.loads(line)["step"] for line in events.getvalue().splitlines()], list(range(1, 7)))

    def test_action_after_prose_is_read_but_prose_alone_is_not(self):
        prose_then_action = (
            'Enabling automatic screen lock - checking the session first.'
            '{"action_type": "BASH", "parameters": {"command": "gsettings get org.gnome.desktop.session idle-delay"}}'
        )
        self.assertEqual(
            parse_trailing_action(prose_then_action),
            action("BASH", command="gsettings get org.gnome.desktop.session idle-delay"),
        )
        self.assertIsNone(parse_trailing_action("Open Files and rename the folder."))
        self.assertIsNone(parse_trailing_action('Use this shape: {"shape": "not an action"}'))
        nested = (
            'Inspecting the settings first.{"action_type": "BASH", "parameters": {"command": '
            '"python3 -c \\"import json\\"; ls -la {a,b}; echo done"}}'
        )
        parsed = parse_trailing_action(nested)
        self.assertEqual(parsed["action_type"], "BASH")
        self.assertIn("echo done", parsed["parameters"]["command"])

    def test_model_pause_spaces_consecutive_calls(self):
        pauses = []

        class Model:
            label = "2"
            pause_seconds = 20.0
            last_call_at = None

            def predict(self, *_args, **_kwargs):
                return action("WAIT"), None

        class Endpoint(BaseHTTPRequestHandler):
            def log_message(self, *_args):
                pass

            def do_POST(self):
                self.rfile.read(int(self.headers["Content-Length"]))
                self.send_response(200)
                self.end_headers()
                self.wfile.write(json.dumps({
                    "model": "test-backend",
                    "choices": [{"message": {"content": json.dumps(action("WAIT"))}}],
                }).encode())

        with ThreadingHTTPServer(("127.0.0.1", 0), Endpoint) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            original = osworld_bench.pause
            osworld_bench.pause = pauses.append
            try:
                model = LiveModel("2", f"http://127.0.0.1:{server.server_port}/v1", ("secret-token",), "alias",
                                  pause_seconds=20.0)
                model.predict("task", 1, "Test", PNG, [])
                self.assertEqual(pauses, [])
                model.predict("task", 2, "Test", PNG, [])
            finally:
                osworld_bench.pause = original
                server.shutdown()
                thread.join()
        self.assertEqual(len(pauses), 1)
        self.assertTrue(19.0 < pauses[0] <= 20.0, pauses)

    def run_without_proof_gate(self, *args, **kwargs):
        original = osworld_bench.VERIFY_BEFORE_DONE
        osworld_bench.VERIFY_BEFORE_DONE = False
        try:
            return run_task(*args, **kwargs)
        finally:
            osworld_bench.VERIFY_BEFORE_DONE = original

    def test_a_done_claim_is_answered_with_a_demand_for_proof(self):
        class Model:
            label = "2"

            def __init__(self):
                self.replies = [action("DONE"), action("BASH", command="ls"), action("DONE")]
                self.histories = []

            def predict(self, _task, _step, _instruction, _screenshot, history, **_kwargs):
                self.histories.append(list(history))
                return self.replies.pop(0), None

        model = Model()
        with tempfile.TemporaryDirectory() as folder:
            trajectory = open(Path(folder) / "trajectory.jsonl", "w", encoding="utf-8")
            try:
                result = run_task(FakeDesktop(), model, "os/task", {"instruction": "Rename it"}, 6, trajectory)
            finally:
                trajectory.close()
        self.assertEqual(result["outcome"], "done")
        self.assertEqual(result["steps"], 3)
        self.assertEqual(result["done_claims"], 2)
        self.assertFalse(result["false_success"])
        self.assertIn("prove it", model.histories[1][-1].lower())

    def test_a_done_claim_the_evaluator_rejects_is_a_false_success(self):
        class Model:
            label = "2"

            def __init__(self):
                self.replies = [action("DONE"), action("DONE")]

            def predict(self, *_args, **_kwargs):
                return self.replies.pop(0), None

        class ZeroDesktop(FakeDesktop):
            def evaluate(self):
                return 0.0

        with tempfile.TemporaryDirectory() as folder:
            trajectory = open(Path(folder) / "trajectory.jsonl", "w", encoding="utf-8")
            try:
                result = run_task(ZeroDesktop(), Model(), "os/task", {"instruction": "Rename it"}, 6, trajectory)
            finally:
                trajectory.close()
        self.assertEqual(result["score"], 0.0)
        self.assertEqual(result["done_claims"], 2)
        self.assertTrue(result["false_success"])

    def test_a_claim_withdrawn_by_going_back_to_work_is_not_a_false_success(self):
        class Model:
            label = "2"

            def __init__(self):
                self.replies = [
                    action("DONE"),
                    action("BASH", command="gimp -i -b '(gimp-quit 0)'"),
                    action("CLICK", x=10, y=20),
                ]

            def predict(self, *_args, **_kwargs):
                return self.replies.pop(0), None

        class ZeroCodeDesktop(FakeDesktop):
            def execute_code(self, chosen):
                return {"returncode": 0, "output": "", "error": ""}, {"screenshot": PNG}

            def evaluate(self):
                return 0.0

        events = io.StringIO()
        with redirect_stdout(io.StringIO()):
            result = run_task(ZeroCodeDesktop(), Model(), "gimp/task", {"instruction": "Retouch it."}, 3, events, allow_code=True)
        self.assertEqual(result["score"], 0.0)
        self.assertEqual(result["done_claims"], 1)
        self.assertEqual(result["done_accepted"], 0)
        self.assertTrue(result["claim_withdrawn"])
        self.assertFalse(result["false_success"])

    def test_a_claim_proved_and_then_rejected_by_the_evaluator_is_a_false_success(self):
        class Model:
            label = "2"

            def __init__(self):
                self.replies = [action("DONE"), action("BASH", command="ls ~/Desktop"), action("DONE")]

            def predict(self, *_args, **_kwargs):
                return self.replies.pop(0), None

        class ZeroCodeDesktop(FakeDesktop):
            def execute_code(self, chosen):
                return {"returncode": 0, "output": "todo_list\n", "error": ""}, {"screenshot": PNG}

            def evaluate(self):
                return 0.0

        events = io.StringIO()
        with redirect_stdout(io.StringIO()):
            result = run_task(ZeroCodeDesktop(), Model(), "os/task", {"instruction": "Rename it."}, 6, events, allow_code=True)
        self.assertEqual(result["done_accepted"], 1)
        self.assertTrue(result["proof_seen"])
        self.assertFalse(result["claim_withdrawn"])
        self.assertTrue(result["false_success"])

    def test_a_claim_on_the_last_step_gets_one_extra_step_and_only_one(self):
        class Model:
            label = "2"

            def __init__(self):
                self.replies = [action("DONE"), action("CLICK", x=10, y=20), action("DONE")]

            def predict(self, *_args, **_kwargs):
                return self.replies.pop(0), None

        events = io.StringIO()
        with redirect_stdout(io.StringIO()):
            result = run_task(FakeDesktop(), Model(), "os/task", {"instruction": "Rename it."}, 1, events)
        # One step of budget, a claim on that step, exactly one more step granted, and no second extension.
        self.assertEqual(result["steps"], 2)
        self.assertEqual(result["done_claims"], 1)
        self.assertTrue(result["claim_withdrawn"])
        self.assertEqual(result["done_accepted"], 0)
        self.assertEqual(result["outcome"], "step_limit")

    def test_a_second_claim_gets_no_second_extension(self):
        class Model:
            label = "2"

            def __init__(self):
                self.replies = [action("DONE"), action("DONE"), action("DONE")]

            def predict(self, *_args, **_kwargs):
                return self.replies.pop(0), None

        events = io.StringIO()
        printed = io.StringIO()
        with redirect_stdout(printed):
            result = run_task(FakeDesktop(), Model(), "os/task", {"instruction": "Rename it."}, 1, events)
        # The first claim at the budget edge is granted one step. The second claim gets no extension of its own:
        # the run ends at two steps, and only one proof was ever asked for.
        self.assertEqual(result["steps"], 2)
        self.assertEqual(result["done_claims"], 2)
        self.assertEqual(result["done_accepted"], 1)
        self.assertEqual(printed.getvalue().count("asking for proof"), 1)

    def test_the_model_words_are_written_next_to_the_trajectory(self):
        class Model:
            label = "2"

            def __init__(self):
                self.replies = [action("DONE"), action("DONE")]

            def predict(self, *_args, **_kwargs):
                return self.replies.pop(0), None

        with tempfile.TemporaryDirectory() as folder:
            history_path = Path(folder) / "history" / "os-task.jsonl"
            trajectory = open(Path(folder) / "trajectory.jsonl", "w", encoding="utf-8")
            try:
                with redirect_stdout(io.StringIO()):
                    run_task(FakeDesktop(), Model(), "os/task", {"instruction": "Rename it."}, 6, trajectory,
                             history_path=history_path)
            finally:
                trajectory.close()
            rows = [json.loads(line) for line in history_path.read_text(encoding="utf-8").splitlines()]
        self.assertTrue(any("prove it" in row["entry"].lower() for row in rows))
        self.assertEqual([row["turn"] for row in rows], list(range(1, len(rows) + 1)))

    def test_rejected_action_feedback_names_the_accepted_actions(self):
        class Model:
            label = "2"

            def __init__(self):
                self.replies = [{"action_type": "rename_directory", "parameters": {"source": "a", "destination": "b"}},
                                action("DONE")]
                self.histories = []

            def predict(self, _task, _step, _instruction, _screenshot, history, **_kwargs):
                self.histories.append(list(history))
                return self.replies.pop(0), None

        model = Model()
        with tempfile.TemporaryDirectory() as folder:
            trajectory = open(Path(folder) / "trajectory.jsonl", "w", encoding="utf-8")
            try:
                result = self.run_without_proof_gate(FakeDesktop(), model, "os/task", {"instruction": "Rename it"}, 3, trajectory)
            finally:
                trajectory.close()
        self.assertEqual(result["outcome"], "done")
        feedback = model.histories[1][-1]
        self.assertIn("rename_directory", feedback)
        self.assertIn("Accepted action_type values in this run: CLICK", feedback)
        self.assertIn("WAIT, DONE, FAIL", feedback)
        self.assertNotIn("BASH", feedback)

    def test_normalizes_model_json_without_relaxing_guest_action_validation(self):
        for content in (
            '{"action_type":"PRESS","parameters":{"key":"Escape"}}',
            '```json\n{"action_type":"press","key":"Escape"}\n```',
        ):
            self.assertEqual(validate_action(parse_action(content), 128, 128), action("PRESS", key="escape"))

    def test_model_configuration_fails_without_credentials(self):
        with self.assertRaisesRegex(BenchError, "Model 2 unavailable: set OSWORLD_MODEL_2_URL"):
            live_model("2", {})
        with self.assertRaisesRegex(BenchError, "set OSWORLD_MODEL_1_KEY_FILE"):
            live_model("1", {"OSWORLD_MODEL_1_KEY_FILE": "/dev/null"})

    def test_model_1_converts_normalized_actions_to_guest_pixels(self):
        for content in (
            '<action>RIGHT_CLICK<parameter=x>1.0</parameter><parameter=y>0.0</parameter></action></tool_call>',
            'Open the context menu.\n```json\n{"action_type":"RIGHT_CLICK","x":1.0,"y":0.0}\n```',
            'Open the context menu.\n{"action_type":"RIGHT_CLICK","x":1.0,"y":0.0}',
        ):
            self.assertEqual(parse_model_1_action(content, PNG), action("RIGHT_CLICK", x=127, y=0))
        for content in (
            '<action>CLICK<parameter=x>1.01</parameter><parameter=y>0</parameter></action>',
            '<action>CLICK<parameter=x>0</parameter><parameter=y>0</parameter></action>' * 2,
            'Choose an action.\n{"action_type":"DONE"}\n{"action_type":"FAIL"}',
            '{"parameters":{}}',
            '{"action_type":"CLICK"}',
        ):
            with self.subTest(content=content), self.assertRaises(BenchError):
                validate_action(parse_model_1_action(content, PNG), 128, 128)

    def test_openai_client_sends_pixels_and_redacts_provider_errors(self):
        observed = []

        class Endpoint(BaseHTTPRequestHandler):
            def log_message(self, *_args):
                pass

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                observed.append((self.path, self.headers["Authorization"], body))
                self.send_response(200 if len(observed) == 2 else 429)
                self.end_headers()
                self.wfile.write(json.dumps({
                    "model": "test-backend",
                    "choices": [{"message": {"content": json.dumps(action("DONE"))}}],
                    "error": "secret-token, backend-private-error",
                }).encode())

        with ThreadingHTTPServer(("127.0.0.1", 0), Endpoint) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                model = LiveModel("2", f"http://127.0.0.1:{server.server_port}/v1",
                                  ("secret-token", "next-token"), "alias")
                self.assertEqual(model.predict("task", 1, "Test", PNG, []), (action("DONE"), "account-2/test-backend"))
                with self.assertRaisesRegex(BenchError, r"^Model 2 unavailable: quota exhausted or rate limited\.$"):
                    model.predict("task", 2, "Test", PNG, [])
            finally:
                server.shutdown()
                thread.join()
        path, auth, request = observed[0]
        self.assertEqual(path, "/v1/chat/completions")
        self.assertEqual(auth, "Bearer secret-token")
        self.assertEqual(observed[1][1], "Bearer next-token")
        self.assertEqual(len(observed), 4)
        image_url = request["messages"][1]["content"][1]["image_url"]["url"]
        self.assertEqual(base64.b64decode(image_url.split(",", 1)[1]), PNG)

    def test_transient_endpoint_error_retries_instead_of_ending_the_arm(self):
        observed = []
        pauses = []

        class Endpoint(BaseHTTPRequestHandler):
            def log_message(self, *_args):
                pass

            def do_POST(self):
                self.rfile.read(int(self.headers["Content-Length"]))
                observed.append(self.path)
                self.send_response(503 if len(observed) == 1 else 200)
                self.end_headers()
                self.wfile.write(json.dumps({
                    "model": "test-backend",
                    "choices": [{"message": {"content": json.dumps(action("DONE"))}}],
                }).encode())

        with ThreadingHTTPServer(("127.0.0.1", 0), Endpoint) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            original = osworld_bench.pause
            osworld_bench.pause = pauses.append
            try:
                model = LiveModel("2", f"http://127.0.0.1:{server.server_port}/v1", ("secret-token",), "alias")
                self.assertEqual(model.predict("task", 1, "Test", PNG, []), (action("DONE"), "account-1/test-backend"))
            finally:
                osworld_bench.pause = original
                server.shutdown()
                thread.join()
        self.assertEqual(len(observed), 2)
        self.assertEqual(pauses, [2.0])
        self.assertEqual(model.last_retries, 1)

    def test_a_dropped_connection_is_retried_like_a_busy_route(self):
        calls = []
        pauses = []

        class Endpoint(BaseHTTPRequestHandler):
            def log_message(self, *_args):
                pass

            def do_POST(self):
                self.rfile.read(int(self.headers["Content-Length"]))
                calls.append("call")
                if len(calls) == 1:
                    # The endpoint drops the connection without answering, which is what a stalled route does.
                    self.close_connection = True
                    return
                self.send_response(200)
                self.end_headers()
                self.wfile.write(json.dumps({
                    "model": "test-backend",
                    "choices": [{"message": {"content": json.dumps(action("DONE"))}}],
                }).encode())

        with ThreadingHTTPServer(("127.0.0.1", 0), Endpoint) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            original = osworld_bench.pause
            osworld_bench.pause = pauses.append
            try:
                model = LiveModel("2", f"http://127.0.0.1:{server.server_port}/v1", ("secret-token",), "alias")
                self.assertEqual(model.predict("task", 1, "Test", PNG, []), (action("DONE"), "account-1/test-backend"))
            finally:
                osworld_bench.pause = original
                server.shutdown()
                thread.join()
        self.assertEqual(len(calls), 2)
        self.assertEqual(model.last_retries, 1)

    def test_quota_error_still_ends_the_arm_without_retrying(self):
        observed = []
        pauses = []

        class Endpoint(BaseHTTPRequestHandler):
            def log_message(self, *_args):
                pass

            def do_POST(self):
                self.rfile.read(int(self.headers["Content-Length"]))
                observed.append(self.path)
                self.send_response(429)
                self.end_headers()
                self.wfile.write(b'{"error": "usage limit"}')

        with ThreadingHTTPServer(("127.0.0.1", 0), Endpoint) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            original = osworld_bench.pause
            osworld_bench.pause = pauses.append
            try:
                model = LiveModel("2", f"http://127.0.0.1:{server.server_port}/v1", ("secret-token",), "alias")
                with self.assertRaisesRegex(BenchError, r"quota exhausted or rate limited"):
                    model.predict("task", 1, "Test", PNG, [])
            finally:
                osworld_bench.pause = original
                server.shutdown()
                thread.join()
        self.assertEqual(len(observed), 1)
        self.assertEqual(pauses, [])

    def test_capture_replies_writes_each_raw_reply(self):
        import tempfile
        from pathlib import Path

        class Endpoint(BaseHTTPRequestHandler):
            def log_message(self, *_args):
                pass

            def do_POST(self):
                self.rfile.read(int(self.headers["Content-Length"]))
                self.send_response(200)
                self.end_headers()
                self.wfile.write(json.dumps({
                    "model": "test-backend",
                    "choices": [{"message": {"content": json.dumps(action("DONE"))}}],
                }).encode())

        with tempfile.TemporaryDirectory() as folder:
            capture = Path(folder) / "replies.jsonl"
            with ThreadingHTTPServer(("127.0.0.1", 0), Endpoint) as server:
                thread = threading.Thread(target=server.serve_forever, daemon=True)
                thread.start()
                try:
                    model = LiveModel("2", f"http://127.0.0.1:{server.server_port}/v1", ("secret-token",), "alias",
                                      capture_path=str(capture))
                    model.predict("os/task", 1, "Test", PNG, [])
                finally:
                    server.shutdown()
                    thread.join()
            written = [json.loads(line) for line in capture.read_text().splitlines()]
        self.assertEqual(written, [{"task": "os/task", "step": 1, "content": json.dumps(action("DONE"))}])

    def test_model_1_grounds_current_element_and_falls_back_to_pixels(self):
        requests = []
        first_id = None

        class Endpoint(BaseHTTPRequestHandler):
            def log_message(self, *_args):
                pass

            def do_POST(self):
                nonlocal first_id
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                text = body["messages"][1]["content"][0]["text"]
                elements = json.loads(text.rsplit("\nCurrent accessibility elements: ", 1)[1])
                requests.append((body, elements))
                if len(requests) == 1:
                    first_id = elements[0]["element_id"]
                    chosen = action("CLICK", element_id=first_id, x=3, y=4)
                elif len(requests) == 2:
                    chosen = action("CLICK", element_id=first_id)
                elif len(requests) == 3:
                    chosen = action("RIGHT_CLICK", element_id=first_id, x=1.0, y=0.0)
                elif len(requests) == 4:
                    chosen = action("DOUBLE_CLICK", x=8, y=9)
                else:
                    chosen = action("DONE")
                self.send_response(200)
                self.end_headers()
                self.wfile.write(json.dumps({"choices": [{"message": {"content": json.dumps(chosen)}}]}).encode())

        class DesktopWithAccessibility(FakeDesktop):
            def reset(self, task_config):
                return {**super().reset(task_config), "accessibility_tree": AX_TREE}

            def step(self, chosen):
                observation, reward, done, info = super().step(chosen)
                if len(self.actions) == 1:
                    observation["accessibility_tree"] = AX_TREE
                elif len(self.actions) == 2:
                    observation["accessibility_tree"] = "<invalid"
                return observation, reward, done, info

        env = DesktopWithAccessibility()
        events = io.StringIO()
        with ThreadingHTTPServer(("127.0.0.1", 0), Endpoint) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                model = LiveModel("1", f"http://127.0.0.1:{server.server_port}/v1", ("test-key",), "alias")
                with redirect_stdout(io.StringIO()):
                    result = self.run_without_proof_gate(env, model, "task", {"instruction": "Open the menu."}, 5, events,
                                      use_accessibility=True)
            finally:
                server.shutdown()
                thread.join()
        self.assertEqual({key: result[key] for key in ("task", "score", "steps", "outcome")}, {"task": "task", "score": 0.25, "steps": 5, "outcome": "done"})
        self.assertEqual(env.actions, [
            action("CLICK", x=25, y=30), action("RIGHT_CLICK", x=127, y=0),
            action("DOUBLE_CLICK", x=8, y=9), action("DONE"),
        ])
        first_body, first_elements = requests[0]
        self.assertIn("prefer element_id", first_body["messages"][0]["content"])
        self.assertEqual(first_elements, [{"element_id": first_id, "role": "push-button", "label": "Open"}])
        self.assertNotEqual(requests[1][1][0]["element_id"], first_id)
        self.assertEqual(requests[2][1][0]["label"], "Open")
        self.assertEqual(requests[3][1], [])
        self.assertEqual([json.loads(line)["status"] for line in events.getvalue().splitlines()],
                         ["executed", "invalid_action", "executed", "executed", "executed"])
        self.assertNotIn(first_id, events.getvalue())
        self.assertNotIn("Open", events.getvalue())

    def test_code_actions_validation_respects_allow_code_flag(self):
        bash = action("BASH", command="ls -la ~/Desktop")
        py = action("PYTHON", code="print(1 + 1)")
        for chosen in (bash, py):
            with self.assertRaises(BenchError):
                validate_action(chosen, 128, 128, allow_code=False)
            self.assertEqual(validate_action(chosen, 128, 128, allow_code=True), chosen)
        for invalid in (
            {"command": "print(1)"},
            action("BASH", command=""),
            action("BASH", command="   \n\t "),
            action("BASH", command=123),
            action("BASH", command="ls", extra=True),
            action("BASH", command="x" * (MAX_CODE_LENGTH + 1)),
            action("PYTHON", code=""),
            action("PYTHON", code="   "),
            action("PYTHON", code=None),
            action("PYTHON", code="x" * (MAX_CODE_LENGTH + 1)),
        ):
            with self.subTest(invalid=invalid), self.assertRaises(BenchError):
                validate_action(invalid, 128, 128, allow_code=True)

    def test_parses_code_action_aliases_and_fenced_model_1_json(self):
        self.assertEqual(
            validate_action(parse_action('{"action_type":"bash","parameters":{"script":"pwd"}}'), 128, 128, allow_code=True),
            action("BASH", command="pwd"),
        )
        self.assertEqual(
            validate_action(parse_action('{"action_type":"python","script":"print(1)"}'), 128, 128, allow_code=True),
            action("PYTHON", code="print(1)"),
        )
        fenced = 'Check the dict {a: 1} then run python.\n```json\n{"action_type":"PYTHON","parameters":{"code":"d = {1: 2}\\nprint(d)"}}\n```'
        self.assertEqual(
            validate_action(parse_model_1_action(fenced, PNG), 128, 128, allow_code=True),
            action("PYTHON", code="d = {1: 2}\nprint(d)"),
        )

    def test_run_task_executes_code_actions_and_feeds_output_without_logging_code(self):
        prompts = []

        class HybridDesktop(FakeDesktop):
            def __init__(self):
                super().__init__()
                self.code_calls = []

            def execute_code(self, chosen):
                self.code_calls.append(chosen)
                if chosen["action_type"] == "BASH":
                    return {"returncode": 0, "output": "todo_list_Jan_1\n", "error": ""}, {"screenshot": PNG}
                return {"returncode": 1, "output": "", "error": "NameError: x"}, {"screenshot": PNG}

        class HybridModel(ReplayModel):
            label = "1"

            def predict(self, task, step, instruction, screenshot, history):
                request = image_request("test-model", instruction, screenshot, history, allow_code=True)
                prompts.append(request["messages"][1]["content"][0]["text"])
                return super().predict(task, step, instruction, screenshot, history)

        env = HybridDesktop()
        events = io.StringIO()
        actions = [
            action("BASH", command="ls ~/Desktop"),
            action("PYTHON", code="print(x)"),
            action("CLICK", x=10, y=20),
            action("DONE"),
        ]
        model = HybridModel({"task": actions})
        with redirect_stdout(io.StringIO()):
            result = self.run_without_proof_gate(env, model, "task", {"instruction": "Check Desktop."}, 6, events, allow_code=True)
        self.assertEqual({key: result[key] for key in ("task", "score", "steps", "outcome")}, {"task": "task", "score": 0.25, "steps": 4, "outcome": "done"})
        self.assertEqual(env.code_calls, actions[:2])
        self.assertEqual(env.actions, actions[2:])
        self.assertIn("Step 1 BASH (exit 0) | stdout: todo_list_Jan_1", prompts[1])
        self.assertIn("Step 2 PYTHON (exit 1) | stderr: NameError: x", prompts[2])
        rows = [json.loads(line) for line in events.getvalue().splitlines()]
        self.assertEqual([r["action"] for r in rows], ["BASH", "PYTHON", "CLICK", "DONE"])
        self.assertEqual(rows[0]["returncode"], 0)
        self.assertEqual(rows[1]["returncode"], 1)
        self.assertNotIn("todo_list_Jan_1", events.getvalue())
        self.assertNotIn("ls ~/Desktop", events.getvalue())

    def test_execute_code_action_posts_to_guest_execute_endpoint(self):
        received = []

        class GuestHandler(BaseHTTPRequestHandler):
            def log_message(self, *_args):
                pass

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                received.append((self.path, body))
                self.send_response(200)
                self.end_headers()
                rc = 124 if len(received) == 2 else 0
                self.wfile.write(json.dumps({
                    "status": "success",
                    "output": "ok\n" if rc == 0 else "",
                    "error": "",
                    "returncode": rc,
                }).encode())

        class StubController:
            def __init__(self, url):
                self.http_server = url

        class StubEnv:
            def __init__(self, url):
                self.controller = StubController(url)
                self.action_history = []
                self.is_environment_used = False
                self._step_no = 0

            def _get_obs(self):
                return {"screenshot": PNG}

        with ThreadingHTTPServer(("127.0.0.1", 0), GuestHandler) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                env = StubEnv(f"http://127.0.0.1:{server.server_port}")
                res1, obs1 = execute_code_action(env, action("BASH", command="echo ok"))
                res2, _ = execute_code_action(env, action("PYTHON", code="import time; time.sleep(99)"))
            finally:
                server.shutdown()
                thread.join()

        self.assertEqual(received[0], ("/execute", {"command": ["timeout", "30", "bash", "-lc", "echo ok"], "shell": False}))
        self.assertEqual(received[1][1]["command"][:4], ["timeout", "30", "python3", "-c"])
        self.assertEqual(res1, {"returncode": 0, "output": "ok\n", "error": ""})
        self.assertEqual(obs1, {"screenshot": PNG})
        self.assertEqual(res2["returncode"], 124)
        self.assertIn("timed out", res2["error"].lower())
        self.assertTrue(env.is_environment_used)
        self.assertEqual(len(env.action_history), 2)

    def test_format_code_feedback_truncates_long_output(self):
        feedback = format_code_feedback(1, "BASH", {"returncode": 0, "output": "a" * (MAX_CODE_OUTPUT + 50), "error": ""})
        self.assertIn("... [truncated]", feedback)
        self.assertLess(len(feedback), MAX_CODE_OUTPUT + 64)


if __name__ == "__main__":
    unittest.main()
