import { OtpInput } from "@openbot/ui/features/account/OtpInput";
import { fireEvent, render } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { expect, it } from "vitest";

function field(): { input: HTMLInputElement; container: HTMLElement; value: () => string } {
  const [value, setValue] = createSignal("");
  const { container } = render(() => (
    <OtpInput
      value={value()}
      onChange={(next) => {
        setValue(next);
      }}
    />
  ));
  const input = container.querySelector("input");
  if (!input) throw new Error("expected the code field");
  return { input, container, value };
}

it("ignores the stale value the field echoes after a keystroke", () => {
  const { input, value } = field();
  fireEvent.input(input, { target: { value: "K65A" } });
  expect(value()).toBe("K65A");
  // The echo of the previous value, which used to wipe the character just typed.
  fireEvent.input(input, { target: { value: "K65" } });
  expect(value()).toBe("K65A");
});

it("takes a whole code pasted into the field", () => {
  const { input, value } = field();
  fireEvent.input(input, { target: { value: "K65ACUU7" } });
  expect(value()).toBe("K65ACUU7");
});
