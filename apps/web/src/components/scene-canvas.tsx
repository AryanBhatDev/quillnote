"use client";

import { useEffect, useRef, useState } from "react";
import type { drawScene, SceneEvents, SceneInputs } from "@/lib/scene/draw-scene";
import type { HeroArtboard } from "@/lib/scene/hero-scene";
import type { FromSceneWorker, ToSceneWorker } from "@/lib/scene/scene.worker";

type Props = Omit<SceneInputs, "width" | "height"> & SceneEvents & {
  artboard: HeroArtboard;
  /** The worker failed, perhaps after it was live: the canvas is blank until the page has drawn on a new one. */
  onRestart: () => void;
};
type StartScene = (...args: Parameters<typeof drawScene>) => ReturnType<typeof drawScene>;

function canDrawInWorker(): boolean {
  return (
    typeof Worker !== "undefined" &&
    typeof OffscreenCanvas !== "undefined" &&
    "transferControlToOffscreen" in HTMLCanvasElement.prototype &&
    // Some browsers had OffscreenCanvas for WebGL before 2D.
    new OffscreenCanvas(1, 1).getContext("2d") !== null
  );
}

/** After this many the page draws the scene itself. A hidden tab has no frames, so its wait doesn't count. */
const FRAMES_TO_WAIT = 180;

/**
 * Calls back once a worker's drawing is on the page's own canvas. A worker can't
 * tell: Safari shows its frames some time after the worker has drawn them.
 */
function whenShown(canvas: HTMLCanvasElement, onShown: () => void, onNever: () => void): () => void {
  const probe = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
  let waited = 0;
  let frame = 0;
  const look = () => {
    // The scene is opaque, so its middle pixel is enough. A hidden scene has no size and nothing to wait for.
    const { width, height } = canvas;
    if (width && height) probe?.drawImage(canvas, width >> 1, height >> 1, 1, 1, 0, 0, 1, 1);
    if (!canvas.clientWidth || probe?.getImageData(0, 0, 1, 1).data[3]) return onShown();
    waited += 1;
    if (waited > FRAMES_TO_WAIT) return onNever();
    frame = requestAnimationFrame(look);
  };
  look();
  return () => cancelAnimationFrame(frame);
}

const startInWorker: StartScene = (target, artboard, inputs, { onLive, onFail }) => {
  const canvas = target as HTMLCanvasElement;
  const worker = new Worker(new URL("../lib/scene/scene.worker.ts", import.meta.url), { type: "module" });
  const post = (message: ToSceneWorker, transfer: Transferable[] = []) => worker.postMessage(message, transfer);
  let stopWaiting = () => {};
  worker.onmessage = ({ data }: MessageEvent<FromSceneWorker>) => {
    if (data === "live") stopWaiting = whenShown(canvas, onLive, onFail);
    else onFail();
  };
  worker.onerror = onFail;
  const offscreen = canvas.transferControlToOffscreen();
  post({ canvas: offscreen, artboard, inputs }, [offscreen]);
  return {
    update: (inputs) => post({ inputs }),
    stop() {
      stopWaiting();
      worker.terminate();
    },
  };
};

/** For browsers that can't draw from a worker; the runtime downloads only then. */
const startOnPage: StartScene = (canvas, artboard, inputs, events) => {
  let latest = inputs;
  let stopped = false;
  let scene: ReturnType<StartScene> | undefined;
  import("@/lib/scene/draw-scene").then(({ drawScene }) => {
    if (!stopped) scene = drawScene(canvas, artboard, latest, events);
  }, events.onFail);
  return {
    update(inputs) {
      latest = inputs;
      scene?.update(inputs);
    },
    stop() {
      stopped = true;
      scene?.stop();
    },
  };
};

/** The hero scene's canvas, drawn by a worker, or by the page if that isn't possible or fails. */
export default function SceneCanvas({ artboard, reduced, dark, running, onLive, onRestart, onFail }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [inWorker, setInWorker] = useState(canDrawInWorker);
  const inputs = useRef<SceneInputs>({ reduced, dark, running, width: 0, height: 0 });
  const scene = useRef<ReturnType<StartScene> | undefined>(undefined);
  const events = useRef({ onLive, onRestart, onFail });
  events.current = { onLive, onRestart, onFail };

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    // Made here, not rendered: a canvas can be handed to a worker only once.
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    canvas.className = "block size-full";
    el.append(canvas);

    // One canvas pixel per screen pixel: never fewer, and never more than can be seen.
    const measure = () => {
      const { width, height } = el.getBoundingClientRect();
      inputs.current = {
        ...inputs.current,
        width: Math.trunc(width * devicePixelRatio),
        height: Math.trunc(height * devicePixelRatio),
      };
      if (scene.current) return scene.current.update(inputs.current);
      const start = inWorker ? startInWorker : startOnPage;
      scene.current = start(canvas, artboard, inputs.current, {
        onLive: () => events.current.onLive(),
        onFail: () => {
          if (!inWorker) return events.current.onFail();
          events.current.onRestart();
          setInWorker(false);
        },
      });
    };
    // Reports once on observe, which starts the scene.
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    // Page zoom and moving to another screen change the pixel ratio.
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("resize", measure);
      observer.disconnect();
      scene.current?.stop();
      scene.current = undefined;
      canvas.remove();
    };
  }, [artboard, inWorker]);

  useEffect(() => {
    inputs.current = { ...inputs.current, reduced, dark, running };
    scene.current?.update(inputs.current);
  }, [reduced, dark, running]);

  return <div ref={host} className="size-full" />;
}
