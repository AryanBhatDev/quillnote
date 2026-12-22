/**
 * The text area ends every line in \n. This gives back the endings `original`
 * had: a new or edited line gets the first one's, and any other keeps its own.
 */
export function lineEndings(original: string): (text: string) => string {
  if (!original.includes("\r")) return (text) => text;
  const own = original.match(/\r\n|\r|\n/g)!;
  const first = own[0]!;
  // The usual case, and the quick one.
  if (own.every((ending) => ending === first)) return (text) => text.replaceAll("\n", first);
  const before = original.split(/\r\n|\r|\n/);
  return (text) => {
    const after = text.split("\n");
    const most = Math.min(before.length, after.length);
    let top = 0;
    while (top < most && before[top] === after[top]) top++;
    let bottom = 0;
    while (bottom < most - top && before.at(-1 - bottom) === after.at(-1 - bottom)) bottom++;
    // The edit is between them. With as many lines as before, each is where it was.
    const moved = after.length - before.length;
    return after
      .map((line, i) => {
        if (i === after.length - 1) return line;
        const at = i < top || moved === 0 ? i : i >= after.length - bottom ? i - moved : -1;
        return line + (own[at] ?? first);
      })
      .join("");
  };
}
