import type { KeyEvent } from "@opentui/core";

/** The one name for a key, however the terminal sent it: "j", "J", "ctrl+c", "shift+tab". */
export function keyName(key: Pick<KeyEvent, "name" | "ctrl" | "meta" | "option" | "shift"> & { sequence?: string }): string {
  const letter = [...key.name].length === 1;
  // Terminals with the newer key reports name the key without shift, "/", and give what it types, "?", beside it.
  const typed = key.sequence !== undefined && /^[^\0-\x20\x7f]$/u.test(key.sequence) && key.sequence !== key.name ? key.sequence : key.name.toUpperCase();
  const name = letter && key.shift && !key.ctrl ? typed : key.name;
  const modifiers = [key.ctrl && "ctrl", (key.meta || key.option) && "alt", key.shift && !(letter && !key.ctrl) && "shift"];
  return [...modifiers.filter(Boolean), name].join("+");
}
