import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { ContextImportPanel } from "./ContextImportPanel";

const provenance = " | Source: this chat | Uncertainty: none known; coverage: partial";

async function preview(text: string): Promise<void> {
  await fireEvent.click(screen.getByRole("button", { name: "Import from ChatGPT or Claude" }));
  await fireEvent.click(await screen.findByRole("button", { name: "Import from ChatGPT" }));
  const pasted = await screen.findByRole("textbox", { name: "Pasted answer" });
  await fireEvent.input(pasted, { target: { value: text } });
  await fireEvent.click(screen.getByRole("button", { name: "Preview" }));
  await screen.findAllByRole("textbox", { name: "Imported entry" });
}

it("keeps entries beyond capacity available after saving the entries that fit", async () => {
  const [room, setRoom] = createSignal(1);
  const save = vi.fn(async (_texts: string[]): Promise<string[]> => {
    setRoom(0);
    return [];
  });
  render(() => <ContextImportPanel room={room()} limit={64} onSave={save} />);
  await preview(`- Uses Linux${provenance}\n- Builds Dani-Dex${provenance}`);
  await fireEvent.click(screen.getByRole("button", { name: "Save 1 memories" }));
  await waitFor(() => expect(screen.getAllByRole("textbox", { name: "Imported entry" })).toHaveLength(1));
  expect(screen.getByRole("textbox", { name: "Imported entry" })).toHaveValue(
    `Imported from ChatGPT (historical): Builds Dani-Dex${provenance}`,
  );
  expect(save).toHaveBeenCalledWith([`Imported from ChatGPT (historical): Uses Linux${provenance}`]);
  setRoom(1);
  await fireEvent.click(await screen.findByRole("button", { name: "Save 1 memories" }));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
});

it("reports malformed lines and saves nothing when nothing parses", async () => {
  const save = vi.fn(async (_texts: string[]): Promise<string[]> => []);
  render(() => <ContextImportPanel room={10} limit={64} onSave={save} />);
  await fireEvent.click(screen.getByRole("button", { name: "Import from ChatGPT or Claude" }));
  await fireEvent.click(await screen.findByRole("button", { name: "Import from Claude" }));
  const pasted = await screen.findByRole("textbox", { name: "Pasted answer" });
  await fireEvent.input(pasted, { target: { value: "just some prose without the format" } });
  await fireEvent.click(screen.getByRole("button", { name: "Preview" }));
  await screen.findByText("No lines in the requested format were found. Nothing to import.");
  expect(save).not.toHaveBeenCalled();
});
