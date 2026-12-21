// PROTOTYPE, throwaway (#33). The same app drawn with OpenTUI's React bindings.
import type { TextareaRenderable } from "@opentui/core";
import { createRoot, useKeyboard, useTerminalDimensions } from "@opentui/react";
import { memo, useRef, useSyncExternalStore } from "react";
import { start } from "./app.ts";
import { line, type Model } from "./model.ts";
import { handled } from "./trace.ts";

const ListRow = memo(function ListRow({ text, width, selected }: { text: string; width: number; selected: boolean }) {
  return (
    <text width={width} height={1} wrapMode="none" fg="#cccccc" bg={selected ? "#335577" : "transparent"}>
      {text}
    </text>
  );
});

function App({ model }: { model: Model }) {
  const { width } = useTerminalDimensions();
  useSyncExternalStore(
    (changed) => {
      model.onChange = changed;
      return () => {};
    },
    () => model.version,
  );
  const editor = useRef<TextareaRenderable>(null);
  model.text = () => editor.current?.plainText ?? model.draft;
  useKeyboard((event) => {
    const version = model.version;
    if (model.key(event)) event.preventDefault();
    handled(model.mode !== "edit" && model.version === version);
  });
  const listWidth = Math.floor(width * 0.4);
  const noteWidth = width - listWidth - 2;
  const height = model.height;
  return (
    <box>
      <box flexDirection="row" height={height} columnGap={2}>
        <box width={listWidth} height={height}>
          {model.rows.map((row, i) => (
            <ListRow key={i} text={line(row, listWidth)} width={listWidth} selected={i === model.selected - model.top} />
          ))}
        </box>
        <box width={noteWidth} height={height} overflow="hidden">
          <text width={noteWidth} height={2} wrapMode="none" fg="#ffffff">
            {model.current?.title ?? "No notes match."}
          </text>
          {model.mode === "edit" ? (
            <textarea
              ref={editor}
              focused
              width={noteWidth}
              height={height - 2}
              textColor="#ffffff"
              initialValue={model.draft}
              onContentChange={() => model.edited()}
              onCursorChange={({ line, visualColumn }) => model.moved(line, visualColumn)}
            />
          ) : (
            <text width={noteWidth} height={height - 2} wrapMode="word" fg="#dddddd">
              {model.body}
            </text>
          )}
        </box>
      </box>
      <text width={width} height={2} wrapMode="none" fg="#888888">
        {`${model.footer()}\n${model.count} notes`}
      </text>
    </box>
  );
}

await start((renderer, model) => createRoot(renderer).render(<App model={model} />));
