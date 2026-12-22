import type { Env } from "../context.js";
import { type Config, configPath, expandPath, prepareFolder, writeConfig } from "../config.js";
import type { Output } from "../ui/format.js";
import { ask, type Ui } from "../ui/kit/index.js";
import { formatIn } from "../store/open.js";
import { completeFolder, tildePath } from "./folders.js";
import { Wizard } from "./wizard.js";

/**
 * Runs the first-run wizard, saves the answers and returns them. Ctrl+C
 * rejects with `Cancelled` before anything is written to the config.
 */
export async function runSetup(ui: Ui, env: Env, cwd: string, out: Output): Promise<Config> {
  const display = (path: string) => tildePath(path, env);
  const complete = (typed: string) => completeFolder(typed, env, cwd);
  const dir = await ask<string>(ui, "Setup cancelled. Nothing was saved.", ({ done }) => (
    <Wizard
      display={display}
      expand={(path) => expandPath(path, env, cwd)}
      cwd={cwd}
      prepare={prepareFolder}
      complete={complete}
      onDone={done}
    />
  ));
  const config = { dir, format: formatIn(dir) };
  await writeConfig(env, config);
  out.success(`Saved to ${display(configPath(env))}. Change it any time with quill config.`);
  out.line();
  return config;
}
