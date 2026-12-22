import type { ReactElement, ReactNode } from "react";
import { Cancelled } from "../../errors.js";
import { KeysProvider, useKeys } from "./keys.js";
import { KitProvider } from "./theme.js";

export interface RenderOptions {
  /** Take over the whole terminal (the alternate screen); leaving restores what was there. */
  fullScreen?: boolean;
}

/** Draws an interactive screen. Ink's `render` in the bin; ink-testing-library's in tests. */
export type Renderer = (
  tree: ReactElement,
  options?: RenderOptions,
) => Rendered | Promise<Rendered>;

interface Rendered {
  unmount(): void;
  waitUntilExit?(): Promise<unknown>;
}

/** What commands need to ask the user something. */
export interface Ui {
  color: boolean;
  render: Renderer;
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
  return mount<T>(ui, {}, (done, cancel) => (
    <CtrlC onCancel={() => cancel(new Cancelled(cancelMessage))}>{screen({ done })}</CtrlC>
  ));
}

/**
 * Shows a full-screen app (the alternate screen) until it calls `done(value)`;
 * leaving puts the terminal back as it was. Unlike `ask`, Ctrl+C is the
 * screen's own key: a browser treats it as quit, not as a cancelled question.
 */
export function fullScreen<T>(ui: Ui, screen: (answer: Answer<T>) => ReactElement): Promise<T> {
  return mount<T>(ui, { fullScreen: true }, (done) => screen({ done }));
}

function mount<T>(
  ui: Ui,
  options: RenderOptions,
  screen: (done: (value: T) => void, cancel: (error: Error) => void) => ReactElement,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let finished = false;
    let instance: Rendered | Promise<Rendered> | undefined;
    const finish = (settle: () => void) => {
      if (finished) return;
      finished = true;
      // Let the final state draw before the screen goes away.
      setTimeout(async () => {
        const shown = await instance;
        shown?.unmount();
        await shown?.waitUntilExit?.().catch(() => {});
        settle();
      }, 0);
    };
    instance = ui.render(
      <KitProvider color={ui.color}>
        <KeysProvider>
          {screen(
            (value) => finish(() => resolve(value)),
            (error) => finish(() => reject(error)),
          )}
        </KeysProvider>
      </KitProvider>,
      options,
    );
    void Promise.resolve(instance).catch(reject);
  });
}

function CtrlC({ onCancel, children }: { onCancel(): void; children: ReactNode }) {
  useKeys((input, key) => {
    if (key.ctrl && input === "c") onCancel();
  });
  return <>{children}</>;
}
