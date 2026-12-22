import { describe, expect, it } from "bun:test";
import { certainlyOver, type Report } from "../src/report.ts";
import { stats } from "../src/stats.ts";

const usage = { rss: 1, cpu: 0 } as Report["runs"][number]["memory"]["ready"];
const run = ({ startup = [50], move = [0.5], search = [5], slowestKey = Math.min(...search), peakRss = 100e6 }): Report["runs"][number] => ({
  target: "t",
  count: 10_000,
  startup: { ms: stats(startup), first: 1, firstKey: stats([1]), cpu: stats([1]) },
  scenarios: [
    { name: "move", ms: stats(move), slowestKey: 0, settled: stats(move), cpuPerKey: 1 },
    { name: "search", ms: stats(search), slowestKey, settled: stats(search), cpuPerKey: 1 },
  ],
  memory: { ready: usage, end: usage, peakRss },
  load: { before: [1], after: [1] },
  size: { bytes: 1, gzipped: 1 },
});

describe("the limits on a noisy machine", () => {
  it("passes when some try was within every limit, however slow the others were", () => {
    expect(certainlyOver({ runs: [run({ startup: [99, 900], move: [0.9, 40], search: [9, 80] })] }, {})).toEqual({ failures: [], known: [], fixed: [] });
  });

  it("fails when even the best try, or the memory, is over", () => {
    const { failures } = certainlyOver({ runs: [run({ startup: [100, 101], move: [1.2], search: [11], peakRss: 150e6 })] }, {});
    expect(failures.map((line) => line.split(":")[0]!)).toEqual(["startup", "move", "search", "memory"]);
  });

  it("fails when one key of a search is always slow, though another was quick", () => {
    const { failures } = certainlyOver({ runs: [run({ search: [2, 400], slowestKey: 400 })] }, {});
    expect(failures).toEqual(["search: the best time was 400 ms, and the limit is 10 ms"]);
  });

  it("lists a known failure with its ticket, and says when it is within the limit", () => {
    const result = certainlyOver({ runs: [run({ search: [4000] })] }, { search: "#37", startup: "#38" });
    expect(result.failures).toEqual([]);
    expect(result.known).toEqual(["search: the best time was 4000 ms, and the limit is 10 ms (#37)"]);
    expect(result.fixed).toEqual(["startup"]);
  });

  it("still fails for a known failure without a ticket", () => {
    const result = certainlyOver({ runs: [run({ search: [4000] })] }, { search: "slow for now" });
    expect(result.failures).toHaveLength(1);
    expect(result.known).toEqual([]);
  });
});
