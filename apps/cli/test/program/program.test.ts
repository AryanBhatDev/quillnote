import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, it } from "vitest";
import { compile } from "../../packaging/build.js";
import { hostPlatform } from "../../packaging/platforms.js";
import { checks, runCheck } from "./checks.js";

let folder: string;
let program: string;

// Compiles the program users get, for this machine.
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "quill-program-"));
  program = join(folder, "quill");
  await compile(hostPlatform(), program);
}, 120_000);

afterAll(() => rm(folder, { recursive: true, force: true }));

describe("the compiled program", () => {
  it.each(checks.map((check) => [check.name, check] as const))("%s", (_, check) => runCheck(check, program), 90_000);
});
