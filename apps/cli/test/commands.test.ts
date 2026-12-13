import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { jsonStore } from "../src/store/json.js";
import { sqliteStore } from "../src/store/sqlite.js";
import { commandScenarios } from "./command-scenarios.js";
import { runScenarios } from "./scenarios.js";

runScenarios(
  {
    name: "json",
    env: (dir) => ({ NOTE_DIR: dir }),
    seed: (dir, notes) => jsonStore(dir).import(notes),
  },
  commandScenarios,
);

runScenarios(
  {
    name: "sqlite",
    env: () => ({}),
    // The format only comes from the config file, so write one as `quill config` would.
    async setup(home, dir) {
      await mkdir(join(home, ".config", "note"), { recursive: true });
      await writeFile(join(home, ".config", "note", "config.json"), JSON.stringify({ dir, format: "sqlite" }));
    },
    seed: (dir, notes) => sqliteStore(dir).import(notes),
  },
  commandScenarios,
);
