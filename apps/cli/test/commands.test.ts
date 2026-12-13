import { jsonStore } from "../src/store/json.js";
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
