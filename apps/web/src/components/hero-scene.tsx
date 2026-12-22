"use client";

import dynamic from "next/dynamic";
import { Component, type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { artboardFor, DESKTOP_QUERY, type HeroArtboard, sceneShouldRun } from "@/lib/scene/hero-scene";
import { PauseIcon, PlayIcon } from "./icons";
import { ScenePoster } from "./scene-poster";

// Client-only and split out: the runtime never blocks the install box.
const SceneCanvas = dynamic(() => import("./scene-canvas"), { ssr: false });

type SceneState = "poster" | "live" | "failed";

function useMedia(query: string): boolean | null {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => null,
  );
}

/** The artboard for the viewport, re-read when it crosses the breakpoint; unknown on the server. */
function useArtboard(): HeroArtboard | undefined {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(DESKTOP_QUERY);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => artboardFor(window.innerWidth),
    () => undefined,
  );
}

function usePageHidden(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      document.addEventListener("visibilitychange", onChange);
      return () => document.removeEventListener("visibilitychange", onChange);
    },
    () => document.visibilityState === "hidden",
    () => false,
  );
}

/** Keeps a chunk-load or render error in the runtime from taking the page down. */
class SceneBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch() {
    this.props.onError();
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * The hero scene: the SVG poster on the server, then the Rive loop once the
 * frame's entrance has finished. The frame is sized by
 * the page, so the canvas swapping in shifts nothing. The loop pauses in a
 * hidden tab, off-screen and on the pause button; under reduced motion it
 * shows the final frame with no loop and no button. If anything fails, the
 * poster stays.
 */
export function HeroScene() {
  const frame = useRef<HTMLDivElement>(null);
  const [load, setLoad] = useState(false);
  const [state, setState] = useState<SceneState>("poster");
  const [paused, setPaused] = useState(false);
  const [offscreen, setOffscreen] = useState(false);

  const artboard = useArtboard();
  const reduced = useMedia("(prefers-reduced-motion: reduce)") ?? false;
  const dark = useMedia("(prefers-color-scheme: dark)") ?? true;
  const hidden = usePageHidden();

  // Start loading when the entrance ends, so the loop begins as the frame lands.
  useEffect(() => {
    const el = frame.current?.closest(".hero-enter");
    let cancelled = false;
    Promise.all(el?.getAnimations().map((a) => a.finished) ?? [])
      .catch(() => {})
      .then(() => !cancelled && setLoad(true));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const observer = new IntersectionObserver((changes) => {
      // A busy page can report several changes at once, oldest first.
      setOffscreen(!changes.at(-1)?.isIntersecting);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Each artboard has its own canvas, so the poster covers the change to a new one.
  const [drawnArtboard, setDrawnArtboard] = useState(artboard);
  if (artboard !== drawnArtboard) {
    setDrawnArtboard(artboard);
    if (state === "live") setState("poster");
  }

  const live = state === "live";
  const running = sceneShouldRun({ hidden, offscreen, paused, reduced });
  const fail = () => setState("failed");

  return (
    <div
      ref={frame}
      data-scene-state={state}
      className="scene-frame relative size-full overflow-hidden rounded-2xl bg-bg-1 shadow-elev-frame"
    >
      <div
        role="img"
        aria-label="quill running in a terminal: a note is typed into the list and saved to notes.json or notes.db."
        data-artboard={artboard}
        data-reduced={live ? String(reduced) : undefined}
        className="relative size-full"
      >
        <div className="scene-layer absolute inset-0" data-hidden={live}>
          <ScenePoster />
        </div>
        {load && artboard && state !== "failed" && (
          // Inset by the frame's 1px inset-shadow hairline, which the opaque artboard would otherwise paint over.
          <div className="scene-layer absolute inset-px overflow-hidden rounded-2xl" data-hidden={!live}>
            <SceneBoundary onError={fail}>
              <SceneCanvas
                key={artboard}
                artboard={artboard}
                reduced={reduced}
                dark={dark}
                running={running}
                onLive={() => setState("live")}
                onRestart={() => setState("poster")}
                onFail={fail}
              />
            </SceneBoundary>
          </div>
        )}
      </div>

      {live && !reduced && (
        <button
          type="button"
          aria-label={paused ? "Play animation" : "Pause animation"}
          onClick={() => setPaused((p) => !p)}
          className="scene-control hit-area pressable absolute right-3 bottom-3 grid size-control-sm place-items-center rounded-sm text-text-3 select-none hover:bg-bg-hover hover:text-text-1"
        >
          <PauseIcon className="swap-icon col-start-1 row-start-1 size-4" data-hidden={paused} />
          <PlayIcon className="swap-icon col-start-1 row-start-1 size-4" data-hidden={!paused} />
        </button>
      )}
    </div>
  );
}
