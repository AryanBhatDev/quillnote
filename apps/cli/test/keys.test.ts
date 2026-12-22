import { render } from "ink-testing-library";
import { createElement, type ReactElement, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { NewNoteBox } from "../src/tui/actions.js";
import { fullScreen, TextField, type Ui } from "../src/ui/kit/index.js";
import { KEY } from "./terminal.js";

/** Shows `screen` and sends every key at once, before anything is drawn again, as when the machine is busy. */
async function burst(screen: ReactElement, keys: string[], done: () => void): Promise<void> {
  let shown: ReturnType<typeof render> | undefined;
  const ui: Ui = { color: false, render: (tree) => (shown = render(tree)) };
  void fullScreen(ui, () => screen);
  await vi.waitFor(() => expect(shown!.stdin.listenerCount("readable")).toBeGreaterThan(0), 5_000);
  for (const key of keys) shown!.stdin.write(key);
  try {
    await vi.waitFor(done, 15_000);
    // Time for a key too many to show.
    await new Promise((resolve) => setTimeout(resolve, 100));
    done();
  } finally {
    shown!.unmount();
  }
}

describe("keys that arrive before the screen is drawn again", { timeout: 30_000 }, () => {
  it("are all in the text that Enter submits", async () => {
    const submitted: string[] = [];
    const field = createElement(TextField, { onSubmit: (value: string) => void submitted.push(value) });
    await burst(field, ["m", "i", "l", "x", KEY.backspace, "k", KEY.enter], () => expect(submitted).toEqual(["milk"]));
  });

  // React gives up after 50 updates made while drawing, so more than that.
  it("are handled in order, however many there are", async () => {
    const submitted: string[] = [];
    const field = createElement(TextField, { onSubmit: (value: string) => void submitted.push(value) });
    const text = "0123456789".repeat(6);
    await burst(field, [...text, KEY.enter], () => expect(submitted).toEqual([text]));
  });

  it("go to the next question once one is answered", async () => {
    const calls: string[] = [];
    const Box = () => {
      const [title, setTitle] = useState<string>();
      const [saved, setSaved] = useState(false);
      if (saved) return null;
      return createElement(NewNoteBox, {
        title,
        onTitle: setTitle,
        onSave: ({ title, body }) => {
          calls.push(`${title}/${body}`);
          setSaved(true);
        },
        onCancel: () => void calls.push("cancelled"),
      });
    };
    await burst(createElement(Box), ["a", KEY.enter, "b", KEY.enter, KEY.enter], () => expect(calls).toEqual(["a/b"]));
  });
});
