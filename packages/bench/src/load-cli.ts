// Exits 3 when the machine is too busy to time anything. With --wait <seconds>, gives it that long to settle first.
import { parseArgs } from "node:util";
import { load, maxLoad } from "./load.ts";

const { values } = parseArgs({ options: { wait: { type: "string", default: "0" }, "max-load": { type: "string" } } });
const limit = values["max-load"] === undefined ? maxLoad() : Number(values["max-load"]);
const deadline = Date.now() + Number(values.wait) * 1_000;
while (load() > limit && Date.now() < deadline) await Bun.sleep(2_000);
console.log(`Load ${load().toFixed(1)}; timing needs ${limit} or less.`);
process.exit(load() > limit ? 3 : 0);
