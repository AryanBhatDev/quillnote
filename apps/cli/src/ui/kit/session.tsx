import { useInput } from "ink";
import type { ReactElement, ReactNode } from "react";
import { KitProvider } from "./theme.js";

/** Draws an interactive screen. Ink's `render` in the bin; ink-testing-library's in tests. */
export type Renderer = (tree: ReactElement) => { unmount(): void; waitUntilExit?(): Promise<unknown> };

/** What commands need to ask the user something. */
export interface Ui {
  color: boolean;
  render: Renderer;
}

/** The user pressed Ctrl+C. `run()` prints the message and exits with 130 without saving anything. */
export class Cancelled extends Error {
  constructor(message: string) {
    super(message);
    this.name = "Cancelled";
  }
}

export interface Answer<T> {
  done(value: T): void;
}

/**
 * Shows one interactive screen until it calls `done(value)`, then removes it
 * (its last frame stays in the scrollback) and resolves with the value. Ctrl+C
 * at any point rejects with `Cancelled(cancelMessage)`.
 */
export function ask<T>(ui: Ui, cancelMessage: string, screen: (answer: Answer<T>) => ReactElement): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let finished = false;
    let instance: ReturnType<Renderer> | undefined;
    const finish = (settle: () => void) => {
      if (finished) return;
      finished = true;
      // Let the final state draw before the screen goes away.
      setTimeout(async () => {
        instance?.unmount();
        await instance?.waitUntilExit?.().catch(() => {});
        settle();
      }, 0);
    };
    instance = ui.render(
      <KitProvider color={ui.color}>
        <CtrlC onCancel={() => finish(() => reject(new Cancelled(cancelMessage)))}>
          {screen({ done: (value) => finish(() => resolve(value)) })}
        </CtrlC>
      </KitProvider>,
    );
  });
}

function CtrlC({ onCancel, children }: { onCancel(): void; children: ReactNode }) {
  useInput((input, key) => {
    if (key.ctrl && input === "c") onCancel();
  });
  return <>{children}</>;
}
