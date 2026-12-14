import { describe, expect, it } from "vitest";
import { quill, tempDir } from "./helpers.js";

const ANSI = /\u001b\[/;
const DIM = "\u001b[2m";

async function newAndList(options: { isTTY: boolean; env?: Record<string, string> }) {
  const dir = await tempDir();
  const env = { NOTE_DIR: dir, ...options.env };
  const saved = await quill(["new", "Buy milk"], { ...options, env });
  const listed = await quill(["list"], { ...options, env });
  const failed = await quill(["lst"], { ...options, env });
  return saved.stdout + listed.stdout + failed.stderr;
}

describe("colour", () => {
  it("on a terminal, dims metadata and colours the status symbol, keeping the symbol", async () => {
    const out = await newAndList({ isTTY: true });

    expect(out).toMatch(/\u001b\[[\d;]+m✓\u001b\[0m Saved/);
    expect(out).toMatch(/\u001b\[[\d;]+m✗\u001b\[0m Unknown command/);
    expect(out).toContain(DIM);
  });

  it("is off entirely when stdout isn't a terminal", async () => {
    const out = await newAndList({ isTTY: false });

    expect(out).not.toMatch(ANSI);
    expect(out).toContain("✓ Saved");
  });

  it("is off entirely when NO_COLOR is set, with meaning kept by symbols and text", async () => {
    const out = await newAndList({ isTTY: true, env: { NO_COLOR: "1" } });

    expect(out).not.toMatch(ANSI);
    expect(out).toContain("✓ Saved");
    expect(out).toContain("✗ Unknown command");
  });

  it("bolds help headings on a terminal and nothing else in help", async () => {
    const result = await quill(["--help"], { isTTY: true });

    expect(result.stdout).toContain("  \u001b[1mCommands\u001b[0m\n");
    expect(result.stdout).toMatch(/\n    new \[text\] +Save a note\n/);
  });
});
