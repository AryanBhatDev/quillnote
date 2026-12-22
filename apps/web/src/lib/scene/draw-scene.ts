import Rive, { type RiveCanvas } from "@rive-app/canvas-advanced";
import { type HeroArtboard, RIVE_WASM_FALLBACK_URL, RIVE_WASM_URL, SCENE_SRC, STATE_MACHINE } from "./hero-scene";

/** What the page tells the scene. `running: false` freezes the loop on its current frame. */
export type SceneInputs = {
  reduced: boolean;
  dark: boolean;
  running: boolean;
  /** The canvas's size in device pixels. */
  width: number;
  height: number;
};

export type SceneEvents = {
  /** The first correct frame is drawn. */
  onLive: () => void;
  /** The runtime, the file or its view model couldn't load, or drawing broke; nothing more will be drawn. */
  onFail: () => void;
};

/** Frames drawn after an input changes, so the change shows even while the loop is stopped. */
const FRAMES_AFTER_CHANGE = 2;

/** Rive's second wasm build is for processors that can't run the first. */
function loadRuntime(): Promise<RiveCanvas> {
  const load = (url: string) => Rive({ locateFile: () => url });
  return load(RIVE_WASM_URL).catch(() => load(RIVE_WASM_FALLBACK_URL));
}

async function loadFile(): Promise<Uint8Array> {
  const response = await fetch(SCENE_SRC);
  if (!response.ok) throw new Error(`${SCENE_SRC}: ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

/**
 * Draws the hero scene (`cli.riv`) on a canvas, from a worker or the page.
 * Uses Rive's low-level API because the high-level one needs a DOM.
 */
export function drawScene(
  canvas: OffscreenCanvas | HTMLCanvasElement,
  artboardName: HeroArtboard,
  initial: SceneInputs,
  { onLive, onFail }: SceneEvents,
): { update: (inputs: SceneInputs) => void; stop: () => void } {
  let inputs = initial;
  let applyInputs = () => {};
  let release = () => {};
  let stopped = false;

  async function start() {
    const [rive, bytes] = await Promise.all([loadRuntime(), loadFile()]);
    const file = await rive.load(bytes);
    if (stopped) return file.unref();

    const artboard = file.artboardByName(artboardName);
    const machine = new rive.StateMachineInstance(artboard.stateMachineByName(STATE_MACHINE), artboard);
    const viewModel = file.defaultArtboardViewModel(artboard).defaultInstance();
    artboard.bindViewModelInstance(viewModel);
    machine.bindViewModelInstance(viewModel);
    const play = viewModel.boolean("play");
    const reduced = viewModel.boolean("reduced");
    const dark = viewModel.boolean("dark");
    if (!play || !reduced || !dark) throw new Error("the scene's inputs are missing");

    const renderer = rive.makeRenderer(canvas);
    let frame = 0;
    let last: number | undefined;
    let owed = 0;
    let resized = true;
    let live = false;

    const draw = (time: number) => {
      frame = 0;
      try {
        drawFrame(time);
      } catch {
        return onFail();
      }
      if (owed > 0) owed -= 1;
      if (!live && owed === 0) {
        live = true;
        onLive();
      }
      schedule();
    };

    const drawFrame = (time: number) => {
      // Setting a canvas's size clears it, so only when it changed, and only just before drawing.
      if (canvas.width !== inputs.width || canvas.height !== inputs.height) {
        canvas.width = inputs.width;
        canvas.height = inputs.height;
        resized = true;
      }
      machine.advanceAndApply(last === undefined ? 0 : (time - last) / 1000);
      last = time;
      if (artboard.didChange() || resized) {
        resized = false;
        renderer.clear();
        renderer.save();
        const area = { minX: 0, minY: 0, maxX: canvas.width, maxY: canvas.height };
        renderer.align(rive.Fit.contain, rive.Alignment.center, area, artboard.bounds);
        artboard.draw(renderer);
        renderer.restore();
        renderer.flush();
      }
      rive.resolveAnimationFrame();
    };

    const schedule = () => {
      if (frame) return;
      if (inputs.running || owed > 0) frame = requestAnimationFrame(draw);
      // Stopped: the time spent stopped must not count when the loop resumes.
      else last = undefined;
    };

    applyInputs = () => {
      play.value = true;
      reduced.value = inputs.reduced;
      dark.value = inputs.dark;
      owed = FRAMES_AFTER_CHANGE;
      schedule();
    };
    release = () => {
      cancelAnimationFrame(frame);
      renderer.delete();
      machine.delete();
      artboard.delete();
      file.unref();
    };
    applyInputs();
  }

  start().catch(() => !stopped && onFail());

  return {
    update(next) {
      inputs = next;
      if (!stopped) applyInputs();
    },
    stop() {
      stopped = true;
      try {
        release();
      } catch {
        // A runtime that broke while drawing can't clean up either.
      }
    },
  };
}
