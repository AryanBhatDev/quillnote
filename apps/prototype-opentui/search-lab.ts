// PROTOTYPE, throwaway (#33). The database work on its own, without a screen: bun search-lab.ts <prototype db>
// Compares ranking every match (bm25) with the capped search the app uses.
import { cpSync } from "node:fs";
import { loadavg } from "node:os";
import { fuzzyTitles, openDb } from "./src/db.ts";

const copy = "/tmp/quill-prototype-search.db";
cpSync(process.argv[2]!, copy);
const db = openDb(copy);
const time = (name: string, work: () => { length: number } | void, times = 100) => {
  const ms: number[] = [];
  let size: number | undefined;
  for (let i = 0; i < times; i++) {
    const start = performance.now();
    size = work()?.length;
    ms.push(performance.now() - start);
  }
  ms.sort((a, b) => a - b);
  console.log(`${name.padEnd(34)} best ${ms[0]!.toFixed(2)}  median ${ms[Math.floor(times / 2)]!.toFixed(2)}  worst ${ms.at(-1)!.toFixed(2)}  ${size ?? ""}`);
};
console.log(`load ${loadavg()[0]!.toFixed(1)}, ${db.count()} notes, ms`);
for (const query of ["zephyrine", "z", "t", "the", "the and", "silver meeting 07000"]) {
  time(`"${query}" ranking every match`, () => db.rankAll(query), 30);
  time(`"${query}" capped`, () => db.search(query));
}
const titles = db.titles();
time("read every title", () => db.titles(), 30);
time('fuzzy titles "slvmt"', () => fuzzyTitles(titles, "slvmt", 50));
time("list page at the top", () => db.page(0, 38));
time("list page at the end", () => db.page(db.count() - 38, 38));
const [small, large] = [titles[3]!.id, titles.at(-1)!.id];
time("preview of a 100 KB note", () => db.preview(large));
time("whole 100 KB note", () => db.body(large));
time("save a small note", () => db.save(small, `${db.body(small)}x`));
time("save a 100 KB note", () => db.save(large, `${db.body(large)}x`), 30);
db.close();
