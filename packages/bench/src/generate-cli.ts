import { parseArgs } from "node:util";
import { type Format, writeCollection } from "./collection.ts";

const { values } = parseArgs({
  options: { count: { type: "string" }, out: { type: "string" }, format: { type: "string", default: "json" } },
});
const count = Number(values.count);
if (!values.out || !Number.isInteger(count) || count < 100 || !["json", "sqlite"].includes(values.format)) {
  console.error("Usage: bun run generate --count <100 or more> --out <folder> [--format json|sqlite]");
  process.exit(2);
}
console.log(await writeCollection(values.out, count, values.format as Format));
