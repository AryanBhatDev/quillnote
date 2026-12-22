// quill, broken: j fails while handling a key, t in a timer, r in a promise, w while drawing.
import { BoxRenderable, type RenderContext } from "@opentui/core";
import { App } from "../../src/app/app.js";
import { openScreen } from "../../src/app/screen.js";
import { run } from "../../src/run.js";

const boom = () => {
  throw new Error("boom");
};
App.prototype.move = boom;
process.exitCode = await run({
  argv: [],
  env: process.env,
  stdin: process.stdin,
  stdout: process.stdout,
  stderr: process.stderr,
  isTTY: true,
  cwd: process.cwd(),
  openScreen: async () => {
    const screen = await openScreen();
    const { renderer } = screen;
    renderer.keyInput.on("keypress", ({ name }) => {
      if (name === "t") setTimeout(boom, 0);
      if (name === "r") void Promise.resolve().then(boom);
      if (name === "w") renderer.root.add(new BoxRenderable(renderer as RenderContext, { width: 1, height: 1, renderAfter: boom }));
    });
    return screen;
  },
});
