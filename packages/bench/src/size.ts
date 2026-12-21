import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

export interface Size {
  bytes: number;
  /** Each file compressed on its own with gzip -9, added up. */
  gzipped: number;
}

/** The size of files and folders, added up. */
export async function size(paths: readonly string[]): Promise<Size> {
  const total: Size = { bytes: 0, gzipped: 0 };
  for (const path of paths) {
    if ((await stat(path)).isDirectory()) {
      const inside = await size((await readdir(path)).map((name) => join(path, name)));
      total.bytes += inside.bytes;
      total.gzipped += inside.gzipped;
    } else {
      const data = await readFile(path);
      total.bytes += data.length;
      total.gzipped += gzipSync(data, { level: 9 }).length;
    }
  }
  return total;
}
