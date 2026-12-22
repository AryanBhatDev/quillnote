/** @jsxImportSource @opentui/react */
import { BoxRenderable, type OptimizedBuffer, RGBA } from "@opentui/core";
import { extend } from "@opentui/react";
import { displayWidth, padEnd, truncate } from "../ui/format.js";
import type { App } from "./app.js";
import { whyNot } from "./commands.js";
import type { CommandItem, Overlay } from "./overlay.js";
import { chunk, marked, styled, type Theme } from "./theme.js";

/** A box that hides what's under it, in the terminal's own colours: OpenTUI draws a transparent background over the text there. */
class Cover extends BoxRenderable {
  protected override renderSelf(buffer: OptimizedBuffer): void {
    const right = Math.min(this.x + this.width, buffer.width);
    const bottom = Math.min(this.y + this.height, buffer.height);
    for (let y = Math.max(0, this.y); y < bottom; y++) for (let x = Math.max(0, this.x); x < right; x++) buffer.setCell(x, y, " ", RGBA.defaultForeground(), RGBA.defaultBackground());
    super.renderSelf(buffer);
  }
}
declare module "@opentui/react" {
  interface OpenTUIComponents {
    cover: typeof Cover;
  }
}
extend({ cover: Cover });

const MAX_WIDTH = 78;
const KEYS_WIDTH = 14;

/** The palette and help: a query, the commands that match, and a line about the chosen one. The footer stays in view. */
export function OverlayView({ app, overlay, theme }: { app: App; overlay: Overlay; theme: Theme }) {
  const { columns, rows } = app.layout;
  const help = overlay.kind === "help";
  const bordered = columns >= 24 && rows >= 9;
  const edge = bordered ? 2 : 0;
  const outer = bordered ? Math.min(columns - 2, MAX_WIDTH) : columns;
  const width = Math.max(1, outer - 2 * edge);
  // On a screen too low for it, the footer is covered too.
  const height = bordered ? Math.min(rows - 2, Math.max(9, Math.floor(rows * 0.85))) : rows;
  const inner = Math.max(1, height - edge);
  const detail = inner >= 6 ? 2 : 0;
  const list = Math.max(0, inner - 1 - detail - (bordered ? 1 : 0));
  const { from, items } = overlay.window(list);
  const { chosen } = overlay;
  // The rows have no room for the reason, or, on the lowest screens, nothing has.
  const reason = !help && width < 60 && chosen ? whyNot(chosen, app) : undefined;
  const said = !bordered && !detail ? app.message?.text : undefined;
  const line = (key: string | number, ...content: Parameters<typeof styled>) => <text key={key} width={width} height={1} flexShrink={0} wrapMode="none" content={styled(...content)} />;
  return (
    <cover
      position="absolute"
      zIndex={10}
      left={Math.floor((columns - outer) / 2)}
      top={bordered ? Math.floor((rows - 2 - height) / 2) : 0}
      width={outer}
      height={height}
      flexDirection="column"
      overflow="hidden"
      {...(bordered ? { border: true, borderStyle: "single" as const, borderColor: theme.focus.fg ?? RGBA.defaultForeground(), title: help ? " Help " : " Commands ", paddingLeft: 1, paddingRight: 1 } : {})}
    >
      <box flexDirection="row" height={1} width={width} flexShrink={0}>
        {width > 4 ? <text width={2} height={1} content={styled(chunk("> ", theme.focus))} /> : null}
        <input focused width={Math.max(1, width > 4 ? width - 2 : width)} value={overlay.query} placeholder={truncate(help ? "Type a word or a key" : "Type part of a command's name", Math.max(1, width - 2))} onInput={(value: string) => app.setOverlayQuery(value)} />
      </box>
      {bordered ? line("rule", chunk("─".repeat(width), theme.dim)) : null}
      <box flexDirection="column" width={width} height={list} flexShrink={0} overflow="hidden">
        {items.length === 0 ? line("none", chunk(truncate(`No ${help ? "key or command" : "command"} matches "${truncate(overlay.query.trim(), 30)}".`, width), theme.plain)) : null}
        {said ? line("said", chunk(truncate(said, width), theme.plain)) : null}
        {items.slice(0, said ? Math.max(0, list - 1) : list).map((item, i) =>
          "heading" in item ? line(from + i, chunk(truncate(item.heading, width), theme.strong)) : line(from + i, ...(help ? helpRow : paletteRow)(item, from + i === overlay.selected, whyNot(item.command, app), width, theme, overlay.query !== "")),
        )}
      </box>
      {detail ? line("space", chunk("", theme.plain)) : null}
      {detail ? line("about", chunk(truncate(reason ?? chosen?.description ?? "Press backspace to change it, or esc to close.", width), theme.dim)) : null}
    </cover>
  );
}

/** The name, why it can't be run, and its key at the end, with where it works when that's not here. */
function paletteRow({ command, keys, place, matched }: CommandItem, selected: boolean, reason: string | undefined, width: number, theme: Theme) {
  const look = selected ? theme.focus : reason ? theme.dim : theme.plain;
  const name = truncate(command.title, Math.max(1, width - 2));
  const left = width - 2 - displayWidth(name);
  const whole = place && !reason && keys ? `${keys} ${place}` : keys;
  const right = displayWidth(whole) + 2 <= left ? whole : displayWidth(keys) + 2 <= left ? keys : "";
  const room = left - displayWidth(right) - 4;
  const why = reason && room >= 12 ? `  ${truncate(reason, room)}` : "";
  return [
    chunk(selected ? "› " : "  ", look),
    ...marked(name, name === command.title ? matched : undefined, look, theme),
    chunk(padEnd(why, Math.max(0, left - displayWidth(right))), theme.dim),
    chunk(right, reason || place ? theme.dim : theme.plain),
  ];
}

/** The keys first, as a list of shortcuts is read, then the name, and where it works when searching through all. */
function helpRow({ command, keys, place, matched }: CommandItem, selected: boolean, _reason: string | undefined, width: number, theme: Theme, searching: boolean) {
  const look = selected ? theme.focus : theme.plain;
  const column = Math.min(KEYS_WIDTH, Math.max(1, Math.floor((width - 2) / 2)));
  const name = truncate(command.title, Math.max(1, width - 4 - column));
  const left = width - 4 - column - displayWidth(name);
  const where = searching && place && displayWidth(place) + 2 <= left ? place : "";
  return [
    chunk(selected ? "› " : "  ", look),
    chunk(`${padEnd(truncate(keys, column), column)}  `, look),
    ...marked(name, name === command.title ? matched : undefined, look, theme),
    chunk(" ".repeat(Math.max(0, left - displayWidth(where))) + where, theme.dim),
  ];
}
