import type { KeyEvent } from "@opentui/core";

/** The one name for a key, however the terminal sent it: "j", "J", "ctrl+c", "shift+tab". */
export function keyName(key: Pick<KeyEvent, "name" | "ctrl" | "meta" | "option" | "shift">): string {
  const letter = [...key.name].length === 1;
  const name = letter && key.shift && !key.ctrl ? key.name.toUpperCase() : key.name;
  const modifiers = [key.ctrl && "ctrl", (key.meta || key.option) && "alt", key.shift && !(letter && !key.ctrl) && "shift"];
  return [...modifiers.filter(Boolean), name].join("+");
}
