import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { quill } from "./helpers.js";

const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };

describe("help", () => {
  it("quill --help lists commands aligned, with examples", async () => {
    const result = await quill(["--help"]);

    expect(result.code).toBe(0);
    expect(result.stdout).toBe(
      [
        "  quill: notes in your terminal",
        "",
        "  Usage",
        "    quill                      Open your notes",
        "    quill <command> [options]  Run one command",
        "    quill --classic            Open the older notes view, while the new one is being finished",
        "",
        "  In the notes view",
        "    e or Enter   Edit the selected note here. It's saved as you type",
        "    Ctrl+T, Esc  Edit its title, or stop editing",
        "    E            Edit it in your own editor ($VISUAL or $EDITOR)",
        "",
        "  Commands",
        "    new [text]            Save a note",
        "    list                  List notes, most recently edited first",
        "    find <text>           List notes containing some text",
        "    show <id>             Print a whole note",
        "    edit <id>             Open a note in your editor",
        "    rm <id>               Move a note to Trash, where it stays for 30 days",
        "    trash [action]        List, show, restore or delete forever the notes in Trash",
        "    move <id> <notebook>  Move a note to a notebook",
        "    tag [id] [tags]       Tag a note, or list every tag",
        "    favorite <id>         Add a note to your favorites",
        "    pin <id>              Keep a note at the top of its list in the app",
        "    archive <id>          Put a note away without deleting it",
        "    notebook [action]     List, create, rename, move or delete notebooks",
        "    config                Show or change where notes live",
        "    migrate               Move notes from Quillnote 0.2 to the new format",
        "",
        "  Examples",
        '    quill new "Buy milk"        Save a one-line note',
        "    quill list                  Show every note",
        "    quill find milk             Notes with milk in the title, body or tags",
        "    quill show k3f9a2           Print the note with id k3f9a2",
        "    quill edit k3f9a2           Open the note in your editor",
        "    quill rm k3f9a2             Delete a note after confirming",
        "    quill trash                 List the notes in Trash, the last deleted first",
        "    quill move k3f9a2 Work/API  Move a note to the notebook API in Work",
        "    quill tag                   List every tag and how many notes have it",
        "    quill favorite k3f9a2       Add a note to your favorites",
        "    quill pin k3f9a2            Keep a note at the top of its list in the app",
        "    quill archive k3f9a2        Put a note away without deleting it",
        "    quill notebook              List notebooks and how many notes each has",
        "    quill config --dir ~/Notes  Keep notes in ~/Notes",
        "    quill migrate --to sqlite   Move them, and keep the old file as a backup",
        "",
        "  Run quill <command> --help for more on a command.",
        "",
      ].join("\n"),
    );
  });

  it("-h is the same as --help", async () => {
    expect((await quill(["-h"])).stdout).toBe((await quill(["--help"])).stdout);
  });

  it("quill with no arguments, not on a terminal and not set up, says how to set up (like quill list)", async () => {
    const result = await quill([]);

    expect(result).toEqual(await quill(["list"]));
    expect(result.code).toBe(1);
  });

  it("quill <command> --help shows that command's usage and examples", async () => {
    const result = await quill(["new", "--help"]);

    expect(result.code).toBe(0);
    expect(result.stdout).toBe(
      [
        "  quill new [text]",
        "  Save a note",
        "",
        "  Options",
        "    -t, --tags <tags>          Comma-separated tags; can be repeated",
        "    -n, --notebook <notebook>  The notebook it goes in, such as Work/API",
        "",
        "  Examples",
        '    quill new "Buy milk"                  Save a one-line note',
        '    quill new "Call mum" -t family,phone  Save a tagged note',
        '    make 2>&1 | quill new "Build log"     Save piped output as the body',
        "    pbpaste | quill new                   Save piped text; its first line is the title",
        "",
      ].join("\n"),
    );
  });

  it("documents --json on the commands that have it", async () => {
    const list = await quill(["list", "--help"]);
    const show = await quill(["show", "--help"]);

    expect(list.stdout).toMatch(
      /\n    --json +Print an array of notes as JSON \(keys: id, title, body, tags, createdAt, updatedAt, notebook, favorite, pinned, archivedAt\)\n/,
    );
    expect(show.stdout).toMatch(/\n    --json +Print the note as JSON \(keys: id, title, body, tags, createdAt, updatedAt, notebook, favorite, pinned, archivedAt\)\n/);
  });

  it("quill --version prints the version in package.json", async () => {
    const result = await quill(["--version"]);

    expect(result.code).toBe(0);
    expect(result.stdout).toBe(`  ${version}\n`);
  });
});
