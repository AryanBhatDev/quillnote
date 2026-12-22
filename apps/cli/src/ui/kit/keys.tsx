import { type Key, useInput } from "ink";
import { createContext, type ReactNode, useContext, useLayoutEffect, useRef, useState } from "react";

type Handler = (input: string, key: Key) => void;

const Listeners = createContext<Set<Handler>>(new Set());

/**
 * Reads the keyboard for as long as the screen is open and passes each key to
 * `useKeys`. Keys can arrive faster than the screen is drawn. Each one waits
 * until what the one before it did is on screen, so that it meets the text,
 * selection or question the user would see, and not the previous one.
 */
export function KeysProvider({ children }: { children: ReactNode }) {
  const listeners = useRef(new Set<Handler>()).current;
  const waiting = useRef<Parameters<Handler>[]>([]).current;
  const busy = useRef(false);
  const [handled, setHandled] = useState(0);

  const next = () => {
    const pressed = waiting.shift();
    busy.current = pressed !== undefined;
    if (!pressed) return;
    for (const listener of [...listeners]) listener(...pressed);
    // Drawn together with whatever the key changed; the effect below then runs.
    setHandled((n) => n + 1);
  };
  useInput((...pressed) => {
    waiting.push(pressed);
    if (!busy.current) next();
  });
  useLayoutEffect(() => {
    if (!busy.current) return;
    if (!waiting.length) {
      busy.current = false;
      return;
    }
    // Not right here: React stops a long run of updates made while it draws.
    const timer = setImmediate(next);
    return () => clearImmediate(timer);
  }, [handled]);
  return <Listeners.Provider value={listeners}>{children}</Listeners.Provider>;
}

/**
 * Ink's `useInput`, for parts that appear while a screen is open. `useInput`
 * starts listening a moment after the part is drawn, and loses a key pressed
 * in between; this listens by the time it's drawn.
 */
export function useKeys(handler: Handler, { isActive = true }: { isActive?: boolean } = {}): void {
  const listeners = useContext(Listeners);
  useLayoutEffect(() => {
    if (!isActive) return;
    listeners.add(handler);
    return () => void listeners.delete(handler);
  });
}
