/**
 * Draws the hero scene off the main thread, on a canvas the page hands over,
 * so the page stays free to respond while the runtime starts and draws.
 */
import { drawScene, type SceneInputs } from "./draw-scene";
import type { HeroArtboard } from "./hero-scene";

/** The first message starts the scene; each later one is its new inputs. */
export type ToSceneWorker =
  | { canvas: OffscreenCanvas; artboard: HeroArtboard; inputs: SceneInputs }
  | { canvas?: undefined; inputs: SceneInputs };

export type FromSceneWorker = "live" | "failed";

const worker = self as unknown as {
  onmessage: ((event: MessageEvent<ToSceneWorker>) => void) | null;
  postMessage(message: FromSceneWorker): void;
};

let scene: ReturnType<typeof drawScene> | undefined;

worker.onmessage = ({ data }) => {
  if (!data.canvas) return scene?.update(data.inputs);
  scene = drawScene(data.canvas, data.artboard, data.inputs, {
    onLive: () => worker.postMessage("live"),
    onFail: () => worker.postMessage("failed"),
  });
};
