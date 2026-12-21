// PROTOTYPE, throwaway (#33). Compiles the prototype: bun build.ts [--view core|react] [--target darwin-arm64] [--mode bytecode]
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";

const MODES = {
  plain: {},
  minify: { minify: true },
  bytecode: { minify: true, bytecode: true },
  // Bytecode laid out by a recorded start, and with the JIT held back while starting.
  order: { minify: true, bytecode: true },
  jit8: { minify: true, bytecode: true },
  // Experimental in Bun 1.5: machine code instead of a JIT. Only builds for the machine it runs on.
  aot: { minify: true },
} as const;

const host = `${process.platform}-${process.arch}`;
const { values } = parseArgs({
  options: {
    view: { type: "string", multiple: true, default: ["core", "react"] },
    target: { type: "string", multiple: true, default: [host] },
    mode: { type: "string", multiple: true, default: ["bytecode"] },
    trim: { type: "boolean", default: false },
  },
});
const here = import.meta.dir;
await mkdir(join(here, "dist"), { recursive: true });

/** The other platforms' native libraries, which pnpm doesn't install on this one. */
async function native(target: string): Promise<string> {
  const name = `core-${target}`;
  const prefix = join(here, ".native", target);
  const path = join(prefix, "node_modules/@opentui", name);
  if (!existsSync(path)) {
    await mkdir(prefix, { recursive: true });
    const done = Bun.spawnSync(["npm", "install", "--prefix", prefix, "--force", "--no-audit", "--no-fund", `@opentui/${name}@0.9.19`]);
    if (!done.success) throw new Error(done.stderr.toString());
  }
  return join(path, "index.bun.js");
}

for (const target of values.target) {
  const library = await native(target);
  const [os, , libc = "glibc"] = target.split("-");
  for (const view of values.view) {
    for (const mode of values.mode) {
      const outfile = join(here, "dist", [view, target, mode, ...(values.trim ? ["trim"] : [])].join("-"));
      await Bun.build({
        entrypoints: [join(here, `src/main-${view}.${view === "react" ? "tsx" : "ts"}`)],
        ...MODES[mode as keyof typeof MODES],
        format: "esm",
        compile: {
          target: `bun-${target}` as Bun.Build.CompileTarget,
          outfile,
          autoloadDotenv: false,
          autoloadBunfig: false,
          ...(values.trim ? { trim: true } : {}),
          ...(mode === "aot" ? { aot: true } : {}),
          ...(mode === "order" ? { bytecodeOrder: join(here, `dist/${view}.order`) } : {}),
          ...(mode === "jit8" ? { jitPolicy: 8 } : {}),
        } as Bun.CompileBuildOptions,
        define: {
          "process.env.NODE_ENV": '"production"',
          ...(os === "linux" ? { "process.env.OPENTUI_LIBC": JSON.stringify(libc) } : {}),
        },
        plugins: [
          {
            name: "native library for the target",
            // Every platform's name leads to the one library: with musl, Bun still asks for the unused glibc branch.
            setup: (build) => void build.onResolve({ filter: /^@opentui\/core-(darwin|linux|win32)-/ }, () => ({ path: library })),
          },
        ],
      });
      console.log(outfile, `${(Bun.file(outfile).size / 1e6).toFixed(1)} MB`);
    }
  }
}
