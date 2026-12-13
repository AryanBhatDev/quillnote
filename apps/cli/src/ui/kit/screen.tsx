import { Box, Text } from "ink";
import type { ReactNode } from "react";
import { Accent, Dim } from "./theme.js";

/**
 * The frame of every interactive screen: the one 2-column margin, and exactly
 * one blank line between the groups passed as children.
 */
export function Screen({ children }: { children: ReactNode }) {
  return (
    <Box flexDirection="column" paddingLeft={2} rowGap={1}>
      {children}
    </Box>
  );
}

/** A question (the group's first line), an optional dim detail, then its control, tight together. */
export function Prompt({ label, detail, children }: { label: string; detail?: string | undefined; children?: ReactNode }) {
  return (
    <Box flexDirection="column">
      <Text>{label}</Text>
      {detail ? <Dim>{detail}</Dim> : null}
      {children}
    </Box>
  );
}

/** One dim line of key hints: `↑↓ move · Enter choose`. */
export function KeyHints({ keys }: { keys: ReadonlyArray<readonly [key: string, action: string]> }) {
  return <Dim>{keys.map(([key, action]) => `${key} ${action}`).join(" · ")}</Dim>;
}

/** A row marker: `›` in the accent when focused, two spaces otherwise, so focus never relies on colour. */
export function Pointer({ focused, children }: { focused: boolean; children: ReactNode }) {
  return focused ? (
    <Accent>
      {"› "}
      {children}
    </Accent>
  ) : (
    <Text>
      {"  "}
      {children}
    </Text>
  );
}
