"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { DimensionName, StageScene, StageView } from "@/lib/scene";
import { cn } from "@/lib/cn";
import { StationDrawing } from "./StationDrawing";

const LABELS: Record<DimensionName, string> = {
  pickHeight: "Pick",
  pickReach: "Reach",
  placeHeight: "Place",
};

/**
 * The live 3D workstation. It only draws while it is on screen, holds still for
 * people who ask for less motion, and falls back to a drawing without WebGL.
 */
export function StationStage({
  view,
  load,
  cycle = 4.4,
  orbit = false,
  dimensions = true,
  insetTop = 0,
  insetBottom = 0,
  className,
}: {
  view: StageView;
  /** Load on the back as a share of the shift limit. */
  load: number;
  /** Seconds for one lift. */
  cycle?: number;
  orbit?: boolean;
  dimensions?: boolean;
  /** Pixels covered by controls at the top and bottom of the stage. */
  insetTop?: number;
  insetBottom?: number;
  className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<StageScene | null>(null);
  const latest = useRef({ view, load, cycle });
  const [state, setState] = useState<"loading" | "ready" | "flat">("loading");
  const tags = {
    pickHeight: useRef<HTMLDivElement>(null),
    pickReach: useRef<HTMLDivElement>(null),
    placeHeight: useRef<HTMLDivElement>(null),
  } satisfies Record<DimensionName, RefObject<HTMLDivElement | null>>;
  const tagsRef = useRef(tags);

  useEffect(() => {
    latest.current = { view, load, cycle };
    if (!scene.current) return;
    scene.current.setLoad(load);
    scene.current.cycle = cycle;
  }, [view, load, cycle]);

  useEffect(() => {
    scene.current?.setView(view);
  }, [view]);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let live = true;
    const cleanups: (() => void)[] = [];

    import("@/lib/scene")
      .then(({ StageScene }) => {
        if (!live) return;
        const stage = new StageScene(element, {
          orbit,
          dimensions,
          inset: [insetTop, insetBottom],
          still: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
          onDimensions: (labels) => {
            for (const name of Object.keys(labels) as DimensionName[]) {
              const tag = tagsRef.current[name].current;
              if (!tag) continue;
              const { y, cm } = labels[name];
              const x = Math.min(Math.max(labels[name].x, 46), element.clientWidth - 46);
              tag.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
              const value = tag.querySelector("b")!;
              const text = `${Math.round(cm)} cm`;
              if (value.textContent !== text) value.textContent = text;
            }
          },
        });
        scene.current = stage;
        stage.setView(latest.current.view);
        stage.setLoad(latest.current.load);
        stage.cycle = latest.current.cycle;

        const resize = new ResizeObserver(() => stage.resize());
        resize.observe(element);
        const seen = new IntersectionObserver(([entry]) => stage.setVisible(entry.isIntersecting));
        seen.observe(element);
        cleanups.push(() => resize.disconnect(), () => seen.disconnect(), () => stage.dispose());
        setState("ready");
      })
      .catch(() => live && setState("flat"));

    return () => {
      live = false;
      cleanups.forEach((clean) => clean());
      scene.current = null;
    };
  }, [orbit, dimensions, insetTop, insetBottom]);

  return (
    <div className={cn("relative overflow-hidden", className)}>
      {state === "flat" ? (
        <StationDrawing
          layout={view.layout}
          statureCm={view.statureCm}
          tone={view.tone}
          dark
          className="mx-auto h-full"
        />
      ) : (
        <canvas
          ref={canvas}
          aria-label={`A worker lifting a box from ${Math.round(view.layout.pick_height_cm)} cm to ${Math.round(view.layout.place_height_cm)} cm`}
          role="img"
          className={cn(
            "absolute inset-0 size-full transition-opacity duration-700",
            state === "ready" ? "opacity-100" : "opacity-0",
            orbit && "cursor-grab active:cursor-grabbing",
          )}
        />
      )}
      {dimensions && state === "ready" && (
        <div aria-hidden className="pointer-events-none absolute inset-0 text-xs">
          {(Object.keys(LABELS) as DimensionName[]).map((name) => (
            <div
              key={name}
              ref={tags[name]}
              className="absolute top-0 left-0 rounded-md border border-ink-600 bg-ink-950/85 px-2 py-1 whitespace-nowrap text-bone-dim will-change-transform"
            >
              {LABELS[name]} <b className="font-display font-semibold text-bone tabular-nums" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
