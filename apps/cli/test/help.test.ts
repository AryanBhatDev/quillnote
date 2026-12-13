import { describe, expect, it } from "vitest";
import { quill } from "./helpers.js";

describe("help", () => {
  it("quill --help lists commands aligned, with examples", async () => {
    const result = await quill(["--help"]);

    expect(result.code).toBe(0);
    expect(result.stdout).toBe(
      [
        "  quill: notes in your terminal",
        "",
        "  Usage",
        "    quill <command> [options]",
        "",
        "  Commands",
        "    new <text>  Save a note",
        "    list        List notes, most recently edited first",
        "    config      Show or change where notes live and in what format",
        "",
        "  Examples",
        '    quill new "Buy milk"        Save a one-line note',
        "    quill list                  Show every note",
        "    quill config --dir ~/Notes  Keep notes in ~/Notes",
        "",
        "  Run quill <command> --help for more on a command.",
        "",
      ].join("\n"),
    );
  });

  it("-h is the same as --help", async () => {
    expect((await quill(["-h"])).stdout).toBe((await quill(["--help"])).stdout);
  });

  it("quill with no arguments shows help for now", async () => {
    const result = await quill([]);

    expect(result.code).toBe(0);
    expect(result.stdout).toBe((await quill(["--help"])).stdout);
  });

  it("quill <command> --help shows that command's usage and examples", async () => {
    const result = await quill(["new", "--help"]);

    expect(result.code).toBe(0);
    expect(result.stdout).toBe(
      [
        "  quill new <text>",
        "  Save a note",
        "",
        "  Examples",
        '    quill new "Buy milk"  Save a one-line note',
        "",
      ].join("\n"),
    );
  });

  it("quill --version prints the version", async () => {
    const result = await quill(["--version"]);

    expect(result.code).toBe(0);
    expect(result.stdout).toBe("  0.1.0\n");
  });
});
