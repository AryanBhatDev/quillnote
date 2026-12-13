import { Box, Text, useInput } from "ink";
import { useState } from "react";
import { padEnd, displayWidth } from "../format.js";
import { Pointer } from "./screen.js";
import { Dim } from "./theme.js";

export interface Choice<T> {
  value: T;
  label: string;
  /** One dim line of explanation, shown after the label. */
  detail?: string;
}

export interface SelectProps<T> {
  choices: ReadonlyArray<Choice<T>>;
  /** The index focused at first. */
  initial?: number;
  /** When false the select ignores keys (e.g. while a check is running). */
  active?: boolean;
  onSubmit(value: T): void;
}

/** A vertical list: ↑↓ or j/k move instantly, Enter chooses. Labels line up; details are dim. */
export function Select<T>({ choices, initial = 0, active = true, onSubmit }: SelectProps<T>) {
  const [focus, setFocus] = useState(initial);
  useInput(
    (input, key) => {
      if (key.upArrow || input === "k") setFocus((f) => Math.max(0, f - 1));
      else if (key.downArrow || input === "j") setFocus((f) => Math.min(choices.length - 1, f + 1));
      else if (key.return) {
        const choice = choices[focus];
        if (choice) onSubmit(choice.value);
      }
    },
    { isActive: active },
  );
  const width = Math.max(...choices.map((c) => displayWidth(c.label)));
  return (
    <Box flexDirection="column">
      {choices.map((choice, i) => (
        <Text key={choice.label}>
          <Pointer focused={i === focus}>{choice.detail ? padEnd(choice.label, width) : choice.label}</Pointer>
          {choice.detail ? (
            <>
              {"  "}
              <Dim>{choice.detail}</Dim>
            </>
          ) : null}
        </Text>
      ))}
    </Box>
  );
}
