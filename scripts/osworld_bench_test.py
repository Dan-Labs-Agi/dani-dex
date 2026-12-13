import base64
import io
import json
import threading
import unittest
from contextlib import redirect_stdout
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from osworld_bench import (
    BenchError, LiveModel, ReplayModel, action, image_request, live_model, parse_action, parse_model_1_action,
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
        self.assertEqual(result, {"task": "task", "score": 0.25, "steps": 2, "outcome": "done"})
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
        self.assertEqual(result, {"task": "task", "score": 0.25, "steps": 3, "outcome": "invalid_action"})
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
            result = run_task(env, model, "task", {"instruction": "Press Enter."}, 6, events)
        self.assertEqual(result, {"task": "task", "score": 0.25, "steps": 6, "outcome": "done"})
        self.assertEqual(env.actions, [press, done])
        self.assertIn("Step 1 rejected and not executed: Use an allowed action", prompts[1])
        self.assertNotIn('"x":128', prompts[1])
        self.assertEqual([json.loads(line)["step"] for line in events.getvalue().splitlines()], list(range(1, 7)))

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
                    result = run_task(env, model, "task", {"instruction": "Open the menu."}, 5, events,
                                      use_accessibility=True)
            finally:
                server.shutdown()
                thread.join()
        self.assertEqual(result, {"task": "task", "score": 0.25, "steps": 5, "outcome": "done"})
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


if __name__ == "__main__":
    unittest.main()
