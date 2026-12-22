import { type ChildProcess, spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { dirname, join } from "node:path";

/** A private npm registry in `folder`, for trying a release and installing it. It knows only what is published to it. */
export interface Registry {
  port: number;
  url: string;
  /** Environment for npm, pnpm and bun: this registry, and no settings of the user's. */
  env: NodeJS.ProcessEnv;
  stop(): void;
}

export async function startRegistry(folder: string): Promise<Registry> {
  // On a Mac, Docker reaches the host's own address. On Linux the containers come in through the bridge.
  const host = process.platform === "darwin" ? "127.0.0.1" : "0.0.0.0";
  const port = await freePort();
  const home = join(folder, "home");
  await mkdir(home, { recursive: true });
  const config = join(folder, "verdaccio.yaml");
  await writeFile(
    config,
    `storage: ${folder}/storage
auth: { htpasswd: { file: ${folder}/htpasswd } }
packages: { "**": { access: $all, publish: $all, unpublish: $all } }
max_body_size: 500mb
web: { enable: false }
log: { type: file, path: ${folder}/verdaccio.log, level: warn }
`,
  );
  const require = createRequire(import.meta.url);
  const verdaccio = join(dirname(require.resolve("verdaccio/package.json")), "bin/verdaccio");
  const child: ChildProcess = spawn("node", [verdaccio, "--config", config, "--listen", `${host}:${port}`], { stdio: "ignore", env: { PATH: process.env.PATH, HOME: home } });
  const stop = () => void child.kill();
  process.once("exit", stop);

  const url = `http://127.0.0.1:${port}/`;
  const deadline = Date.now() + 60_000;
  while (!(await fetch(`${url}-/ping`).then((r) => r.ok, () => false))) {
    if (child.exitCode !== null || Date.now() > deadline) throw new Error(`The test registry didn't start; see ${folder}/verdaccio.log`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  // npm won't publish without signing in, though anyone may.
  const user = { name: "tester", password: "only-in-this-folder" };
  const signedUp = await fetch(`${url}-/user/org.couchdb.user:tester`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(user) });
  const { token } = (await signedUp.json()) as { token: string };
  await writeFile(join(home, ".npmrc"), `registry=${url}\n//127.0.0.1:${port}/:_authToken=${token}\n`);
  return { port, url, env: { PATH: process.env.PATH, HOME: home, TMPDIR: process.env.TMPDIR }, stop };
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}
