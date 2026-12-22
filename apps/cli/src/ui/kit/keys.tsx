import { type Key, useInput } from "ink";
import { createContext, type ReactNode, useContext, useLayoutEffect, useRef } from "react";

type Handler = (input: string, key: Key) => void;

const Listeners = createContext<Set<Handler>>(new Set());

/** Reads the keyboard for as long as the screen is open and passes each key to `useKeys`. */
export function KeysProvider({ children }: { children: ReactNode }) {
  const listeners = useRef(new Set<Handler>()).current;
  useInput((input, key) => {
    for (const listener of [...listeners]) listener(input, key);
  });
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
