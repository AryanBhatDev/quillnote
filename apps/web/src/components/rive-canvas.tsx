"use client";

import { Alignment, Fit, Layout, RuntimeLoader, useRive } from "@rive-app/react-canvas";
import { useEffect, useRef, useState } from "react";
import { type HeroArtboard, RIVE_WASM_FALLBACK_URL, RIVE_WASM_URL, SCENE_SRC, STATE_MACHINE } from "@/lib/scene/hero-scene";

// Before any runtime loads: the wasm comes from this origin, never a CDN.
RuntimeLoader.setWasmUrl(RIVE_WASM_URL);
RuntimeLoader.setWasmFallbackUrl(RIVE_WASM_FALLBACK_URL);

const layout = new Layout({ fit: Fit.Contain, alignment: Alignment.Center });

type Props = {
  artboard: HeroArtboard;
  reduced: boolean;
  dark: boolean;
  /** Whether the loop advances; false freezes it on the current frame. */
  running: boolean;
  /** The first correct frame is on the canvas. */
  onLive: () => void;
  /** The runtime, the file or its view model couldn't load; keep the poster. */
  onFail: () => void;
};

/**
 * The Rive hero scene (#25's `cli.riv`). Loaded lazily by HeroScene, so none
 * of this (or the 2.4 MB wasm) is on the page's critical path.
 */
export default function RiveCanvas({ artboard, reduced, dark, running, onLive, onFail }: Props) {
  // Wait for the wasm before creating the instance: a failed wasm load
  // rejects here, where `onLoadError` would never fire.
  const [runtime, setRuntime] = useState(false);
  const callbacks = useRef({ onLive, onFail });
  callbacks.current = { onLive, onFail };

  useEffect(() => {
    let cancelled = false;
    RuntimeLoader.awaitInstance().then(
      () => !cancelled && setRuntime(true),
      () => !cancelled && callbacks.current.onFail(),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  if (!runtime) return null;
  return <Scene artboard={artboard} reduced={reduced} dark={dark} running={running} callbacks={callbacks} />;
}

function Scene({
  artboard,
  reduced,
  dark,
  running,
  callbacks,
}: Omit<Props, "onLive" | "onFail"> & { callbacks: { current: Pick<Props, "onLive" | "onFail"> } }) {
  const [bound, setBound] = useState(false);
  const { rive, RiveComponent } = useRive({
    src: SCENE_SRC,
    artboard,
    stateMachines: STATE_MACHINE,
    layout,
    autoplay: true,
    autoBind: true,
    onLoad: () => setBound(true),
    onLoadError: () => callbacks.current.onFail(),
  });

  // Inputs follow the page: `reduced` jumps to the final frame, `dark` the theme.
  useEffect(() => {
    if (!rive || !bound) return;
    const vm = rive.viewModelInstance;
    const play = vm?.boolean("play");
    const reducedInput = vm?.boolean("reduced");
    const darkInput = vm?.boolean("dark");
    if (!play || !reducedInput || !darkInput) {
      callbacks.current.onFail();
      return;
    }
    play.value = true;
    reducedInput.value = reduced;
    darkInput.value = dark;
  }, [rive, bound, reduced, dark, callbacks]);

  // Pausing the runtime freezes the loop mid-frame (the `play` input would
  // jump to the final frame instead). Two frames first, so a change to the
  // inputs (e.g. `reduced`) is drawn before the freeze.
  const shown = useRef(false);
  useEffect(() => {
    if (!rive || !bound) return;
    if (running) rive.play();
    let raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => {
        if (!running) rive.pause();
        if (!shown.current) {
          shown.current = true;
          callbacks.current.onLive();
        }
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [rive, bound, running, reduced, dark, callbacks]);

  return <RiveComponent aria-hidden className="size-full" />;
}
