import { Text } from "ink";
import { createContext, type ReactNode, useContext } from "react";
import { SYMBOL } from "../format.js";

/** The one accent: focus, selection and live state only. */
export const ACCENT = "#5E9BFF";
const SUCCESS = "#4CC38A";
const DANGER = "#FF7369";

const Kit = createContext({ color: false });

/** Every kit screen sits inside this; `color` is off for NO_COLOR or a non-terminal. */
export function KitProvider({ color, children }: { color: boolean; children: ReactNode }) {
  return <Kit.Provider value={{ color }}>{children}</Kit.Provider>;
}

/** Whether this screen draws colour (off for NO_COLOR or a non-terminal). */
export const useColorOn = () => useContext(Kit).color;

/** Focus, selection, the cursor. */
export function Accent({ children }: { children: ReactNode }) {
  return <Text {...(useColorOn() ? { color: ACCENT } : {})}>{children}</Text>;
}

/** Metadata and hints. */
export function Dim({ children }: { children: ReactNode }) {
  return <Text dimColor={useColorOn()}>{children}</Text>;
}

/** `✓` (coloured only when colour is on); always followed by text. */
export function Check() {
  return <Text {...(useColorOn() ? { color: SUCCESS } : {})}>{SYMBOL.success}</Text>;
}

/** `✗` (coloured only when colour is on); always followed by text. */
export function Cross() {
  return <Text {...(useColorOn() ? { color: DANGER } : {})}>{SYMBOL.failure}</Text>;
}
