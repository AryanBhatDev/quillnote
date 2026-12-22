import { expect, it } from "vitest";
import { lineEndings } from "../src/app/line-endings.js";

it.each([
  ["nothing changed", "a\r\nb\rc\nd", "a\nb\nc\nd", "a\r\nb\rc\nd"],
  ["a line added", "a\nb\rc\r\nd", "a\nb\nx\nc\nd", "a\nb\rx\nc\r\nd"],
  ["a line removed", "a\nb\rc\r\nd", "a\nc\nd", "a\nc\r\nd"],
  ["two lines edited", "a\nb\rc\r\nd\re", "a\nB\nc\nD\ne", "a\nB\rc\r\nD\re"],
  ["the same line twice", "a\r\na\na\rb", "a\na\nb", "a\r\na\nb"],
  ["everything removed", "a\r\nb\n", "", ""],
])("with %s, the lines that are left keep their endings", (_, original, text, expected) => {
  expect(lineEndings(original)(text)).toBe(expected);
});
