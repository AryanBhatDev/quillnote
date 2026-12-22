import { Box, Text } from "ink";
import { useEffect, useState } from "react";
import { useKeys } from "./keys.js";
import { Pointer } from "./screen.js";
import { Accent, Dim } from "./theme.js";

export interface TextFieldProps {
  initial?: string;
  /** Shown dim while the field is empty. */
  placeholder?: string;
  /** Suggestions for the current value (e.g. folders); Tab takes the highlighted one. */
  complete?: (value: string) => Promise<readonly string[]>;
  /** When false the field ignores keys (e.g. while a check is running). */
  active?: boolean;
  onChange?(value: string): void;
  onSubmit(value: string): void;
}

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const dropLast = (text: string) => [...segmenter.segment(text)].slice(0, -1).map((s) => s.segment).join("");
/** Control characters never end up in the value. */
const printable = (input: string) => input.replace(/[\u0000-\u001f\u007f]/g, "");

/**
 * A one-line text field. Typing appends, Backspace removes a character, Ctrl+U
 * clears, Enter submits. With `complete`, up to 5 suggestions show under the
 * field: ↑↓ move the highlight, Tab completes to it.
 */
export function TextField({ initial = "", placeholder, complete, active = true, onChange, onSubmit }: TextFieldProps) {
  const [value, setValue] = useState(initial);
  const [suggestions, setSuggestions] = useState<readonly string[]>([]);
  const [highlight, setHighlight] = useState(0);

  useEffect(() => {
    if (!complete) return;
    let stale = false;
    complete(value).then(
      (found) => {
        if (stale) return;
        setSuggestions(found.slice(0, 5));
        setHighlight(0);
      },
      () => !stale && setSuggestions([]),
    );
    return () => {
      stale = true;
    };
  }, [value, complete]);

  const change = (next: string) => {
    setValue(next);
    onChange?.(next);
  };

  useKeys(
    (input, key) => {
      if (key.return) onSubmit(value);
      else if (key.tab) {
        const pick = suggestions[highlight];
        if (pick !== undefined) change(pick);
      } else if (key.upArrow) setHighlight((h) => Math.max(0, h - 1));
      else if (key.downArrow) setHighlight((h) => Math.min(suggestions.length - 1, h + 1));
      else if (key.backspace || key.delete) change(dropLast(value));
      else if (key.ctrl && input === "u") change("");
      else if (!key.ctrl && !key.meta && !key.escape) {
        const text = printable(input);
        if (text) change(value + text);
      }
    },
    { isActive: active },
  );

  const shown = suggestions.filter((s) => s !== value);
  return (
    <Box flexDirection="column">
      <Text>
        {value ? <Text>{value}</Text> : null}
        {active ? <Accent>▏</Accent> : null}
        {!value && placeholder ? <Dim>{placeholder}</Dim> : null}
      </Text>
      {active && shown.length > 0
        ? shown.map((suggestion) => (
            <Pointer key={suggestion} focused={suggestion === suggestions[highlight]}>
              {suggestion}
            </Pointer>
          ))
        : null}
    </Box>
  );
}
