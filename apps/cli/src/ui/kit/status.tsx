import { Box, Text } from "ink";
import { useEffect, useState } from "react";
import { Check, Cross, Dim } from "./theme.js";

const FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
/** A spinner only shows for real waits. */
export const SPINNER_DELAY = 150;

export type Status =
  | { state: "idle" }
  | { state: "pending"; text: string }
  | { state: "success"; text: string }
  | { state: "error"; message: string; hint: string };

/** idle → pending → ✓ success / ✗ error. Pending shows nothing for 150ms, then a dim spinner. */
export function StatusLine({ status }: { status: Status }) {
  switch (status.state) {
    case "idle":
      return null;
    case "pending":
      return <Pending text={status.text} />;
    case "success":
      return (
        <Text>
          <Check /> {status.text}
        </Text>
      );
    case "error":
      return <ErrorBox message={status.message} hint={status.hint} />;
  }
}

function Pending({ text }: { text: string }) {
  const [frame, setFrame] = useState(-1);
  useEffect(() => {
    let timer: NodeJS.Timeout | undefined;
    const delay = setTimeout(() => {
      setFrame(0);
      timer = setInterval(() => setFrame((f) => (f + 1) % FRAMES.length), 80);
    }, SPINNER_DELAY);
    return () => {
      clearTimeout(delay);
      if (timer) clearInterval(timer);
    };
  }, []);
  if (frame < 0) return null;
  return <Dim>{`${FRAMES[frame]} ${text}`}</Dim>;
}

/** An inline two-line error: `✗ what went wrong`, then how to fix it, aligned under the message. */
export function ErrorBox({ message, hint }: { message: string; hint: string }) {
  return (
    <Box flexDirection="column">
      <Text>
        <Cross /> {message}
      </Text>
      <Box paddingLeft={2}>
        <Dim>{hint}</Dim>
      </Box>
    </Box>
  );
}
