import { readdir } from "node:fs/promises";
import type { Env } from "../context.js";
import { expandPath } from "../config.js";

/** Shows a path under HOME as `~/…`, the way the user would type it. */
export function tildePath(path: string, env: Env): string {
  const home = env.HOME;
  if (!home) return path;
  if (path === home) return "~";
  return path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path;
}

/**
 * Folders that complete what's typed so far, in the same form (`~/pro` →
 * `~/projects/`). Matching is case-insensitive; hidden folders only show once
 * a `.` is typed. Sorted, at most `limit`.
 */
export async function completeFolder(typed: string, env: Env, cwd: string, limit = 5): Promise<string[]> {
  if (typed === "") return [];
  const slash = typed.lastIndexOf("/");
  const head = slash === -1 ? "" : typed.slice(0, slash + 1);
  const partial = typed.slice(slash + 1).toLowerCase();
  const parent = head === "" ? cwd : expandPath(head === "~/" ? "~" : head, env, cwd);
  let entries;
  try {
    entries = await readdir(parent, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .filter((name) => name.toLowerCase().startsWith(partial) && (partial.startsWith(".") || !name.startsWith(".")))
    .sort((a, b) => a.localeCompare(b))
    .slice(0, limit)
    .map((name) => `${head}${name}/`);
}
