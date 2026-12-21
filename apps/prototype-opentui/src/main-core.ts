// PROTOTYPE, throwaway (#33). The app drawn with OpenTUI Core.
import { BoxRenderable, TextareaRenderable, TextRenderable } from "@opentui/core";
import { start } from "./app.ts";
import { line } from "./model.ts";
import { handled } from "./trace.ts";

await start((renderer, model) => {
  const listWidth = Math.floor(renderer.width * 0.4);
  const noteWidth = renderer.width - listWidth - 2;
  const height = model.height;

  const panes = new BoxRenderable(renderer, { flexDirection: "row", height, columnGap: 2 });
  const list = new BoxRenderable(renderer, { width: listWidth, height });
  const rows = Array.from({ length: height }, () => new TextRenderable(renderer, { width: listWidth, height: 1, wrapMode: "none", fg: "#cccccc" }));
  for (const row of rows) list.add(row);
  const note = new BoxRenderable(renderer, { width: noteWidth, height, overflow: "hidden" });
  const title = new TextRenderable(renderer, { width: noteWidth, height: 2, wrapMode: "none", fg: "#ffffff" });
  const body = new TextRenderable(renderer, { width: noteWidth, height: height - 2, wrapMode: "word", fg: "#dddddd" });
  const editor = new TextareaRenderable(renderer, {
    width: noteWidth,
    height: height - 2,
    visible: false,
    textColor: "#ffffff",
    onContentChange: () => model.mode === "edit" && model.edited(),
    onCursorChange: ({ line, visualColumn }) => model.mode === "edit" && model.moved(line, visualColumn),
  });
  const footer = new TextRenderable(renderer, { width: renderer.width, height: 2, wrapMode: "none", fg: "#888888" });
  note.add(title);
  note.add(body);
  note.add(editor);
  panes.add(list);
  panes.add(note);
  renderer.root.add(panes);
  renderer.root.add(footer);
  model.text = () => editor.plainText;

  let editing = false;
  let shownRows: unknown;
  let shownSelected = -1;
  const draw = () => {
    const selected = model.selected - model.top;
    if (model.rows !== shownRows) {
      for (let i = 0; i < height; i++) rows[i]!.content = model.rows[i] ? line(model.rows[i]!, listWidth) : "";
      shownRows = model.rows;
    }
    if (selected !== shownSelected) {
      if (rows[shownSelected]) rows[shownSelected]!.bg = "transparent";
      rows[selected]!.bg = "#335577";
      shownSelected = selected;
    }
    footer.content = `${model.footer()}\n${model.count} notes`;
    if (model.mode === "edit") {
      if (editing) return;
      editing = true;
      body.visible = false;
      editor.editBuffer.setText(model.draft);
      editor.visible = true;
      editor.focus();
      return;
    }
    if (editing) {
      editing = false;
      editor.blur();
      editor.visible = false;
      body.visible = true;
    }
    title.content = model.current?.title ?? "No notes match.";
    body.content = model.body;
  };
  model.onChange = draw;
  renderer.keyInput.on("keypress", (event) => {
    const version = model.version;
    if (model.key(event)) event.preventDefault();
    handled(model.mode !== "edit" && model.version === version);
  });
  draw();
});
