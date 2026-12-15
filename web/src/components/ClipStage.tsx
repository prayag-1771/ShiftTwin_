"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { Clip } from "@/contracts/types";
import { cn } from "@/lib/cn";
import type { ClipScene, ClipView, TagName } from "@/lib/clipScene";

const MEASURED: Record<TagName, string> = { pick: "Pick", reach: "Reach", place: "Place" };

/** Everyone from a clip in 3D, moving as they did, or as they would at a better
    layout. With `video`, the two keep the same time, so they can be watched side
    by side. */
export function ClipStage({
  clip,
  view,
  chosen = clip.lift_by,
  video,
  className,
}: {
  clip: Clip;
  view?: ClipView;
  /** Whose name stands out. */
  chosen?: string;
  video?: RefObject<HTMLVideoElement | null>;
  className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const tags = useRef<Record<string, HTMLDivElement | null>>({});
  const scene = useRef<ClipScene | null>(null);
  const latest = useRef({ clip, view });
  const [state, setState] = useState<"loading" | "ready" | "flat">("loading");

  useEffect(() => {
    latest.current = { clip, view };
  }, [clip, view]);
  useEffect(() => {
    scene.current?.setClip(clip);
  }, [clip]);
  useEffect(() => {
    scene.current?.setView(view ?? {});
  }, [view]);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let live = true;
    const cleanups: (() => void)[] = [];
    import("@/lib/clipScene")
      .then(({ ClipScene }) => {
        if (!live) return;
        const stage = new ClipScene(element, {
          still: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
          time: () => {
            const playing = video?.current;
            return playing && playing.readyState >= 2 ? playing.currentTime : null;
          },
          onTags: (found) => {
            for (const { id, x, y } of found) {
              const tag = tags.current[id];
              if (!tag) continue;
              const name = !(id in MEASURED);
              const inside = name ? x : Math.min(Math.max(x, 46), element.clientWidth - 46);
              // A short reach would hide under its own label, or under the pick's.
              const pick = id === "reach" && found.find((t) => t.id === "pick");
              const below = pick ? Math.max(24, Math.abs(pick.x - x) < 90 ? pick.y + 30 - y : 0) : 0;
              tag.style.transform =
                `translate(${inside.toFixed(1)}px, ${(y + below).toFixed(1)}px) ` +
                `translate(-50%, ${name ? -100 : -50}%)`;
            }
          },
        });
        scene.current = stage;
        stage.setView(latest.current.view ?? {});
        stage.setClip(latest.current.clip);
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
  }, [video]);

  const { people } = clip;
  const keep = (id: string) => (tag: HTMLDivElement | null) => {
    tags.current[id] = tag;
  };
  const measured = people.some((p) => p.label === view?.measured?.label && p.carries.length > 0)
    ? view!.measured!.layout
    : null;
  return (
    <div className={cn("relative overflow-hidden", className)}>
      {state === "flat" ? (
        <p className="grid h-full place-items-center px-6 text-center text-sm text-bone-dim">
          This browser can&apos;t draw in 3D, so the replay isn&apos;t shown.
        </p>
      ) : (
        <canvas
          ref={canvas}
          role="img"
          aria-label={
            `${people.length === 1 ? "One person" : `${people.length} people`} from the clip, ` +
            (view?.layouts ? "moving as they would at the new layout" : "moving as they did in it")
          }
          className={cn(
            "absolute inset-0 size-full cursor-grab transition-opacity duration-700 active:cursor-grabbing",
            state === "ready" ? "opacity-100" : "opacity-0",
          )}
        />
      )}
      {state === "ready" && (
        <div aria-hidden className="pointer-events-none absolute inset-0 text-xs">
          {measured &&
            (Object.keys(MEASURED) as TagName[]).map((name) => (
              <div
                key={name}
                ref={keep(name)}
                className="absolute top-0 left-0 rounded-md border border-ink-600 bg-ink-950/85 px-2 py-1 whitespace-nowrap text-bone-dim will-change-transform"
              >
                {MEASURED[name]}{" "}
                <b className="font-display font-semibold text-bone tabular-nums">
                  {Math.round(
                    name === "pick"
                      ? measured.pick_height_cm
                      : name === "reach"
                        ? measured.pick_distance_cm
                        : measured.place_height_cm,
                  )}{" "}
                  cm
                </b>
              </div>
            ))}
          {people.map(({ label }) => (
            <div
              key={label}
              ref={keep(label)}
              className={cn(
                "absolute top-0 left-0 rounded-md border px-2 py-1 whitespace-nowrap will-change-transform",
                label === chosen
                  ? "border-bone bg-bone font-medium text-ink-950"
                  : "border-ink-600 bg-ink-950/85 text-bone-dim",
              )}
            >
              {label}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
