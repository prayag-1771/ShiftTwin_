"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { SampleBadge } from "@/components/SampleBadge";
import { StationStage } from "@/components/StationStage";
import { ButtonLink } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Segmented";
import { useShift } from "@/hooks/useShift";
import { samples } from "@/lib/api";
import { clock, number, percent } from "@/lib/format";
import { loadShare, stageView, workerIn } from "@/lib/station";

const station = samples[0];
const result = station.result!;
const { task } = station;
/** The same person does both shifts. */
const person = result.before.worst_worker;
type Side = "before" | "after";

/** Today's shift plays through, then the same shift at the fixed station. */
export function Hero() {
  const [side, setSide] = useState<Side>("before");
  const { hour, playing, done, toggle, restart } = useShift(task.shift_hours, 12);

  useEffect(() => {
    // Someone who asked for less motion starts with the shift at rest.
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) restart();
  }, [restart]);

  useEffect(() => {
    if (!done) return;
    const next = setTimeout(
      () => {
        setSide(side === "before" ? "after" : "before");
        restart();
      },
      side === "before" ? 1800 : 3200,
    );
    return () => clearTimeout(next);
  }, [done, side, restart]);

  const view = useMemo(() => {
    const who = workerIn(result[side], person);
    return stageView(task, result[side].layout, who.worker, side, who);
  }, [side]);
  const share = loadShare(workerIn(result[side], person).shift.damage, hour / task.shift_hours);

  return (
    <section className="graph-dark overflow-hidden text-bone">
      <div className="mx-auto grid max-w-7xl items-center px-4 sm:px-6 lg:min-h-[min(calc(100svh-4rem),860px)] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="relative z-10 pt-12 pb-4 sm:pt-16 lg:py-16">
          <h1 className="text-[clamp(2.6rem,6.2vw,5rem)] leading-[0.98] font-semibold">
            Fix the workstation, not the worker.
          </h1>
          <p className="mt-6 max-w-lg text-lg text-bone-dim">
            Take one lift from your CCTV. ShiftTwin repeats it over a whole shift on a digital twin,
            then finds the layout that takes the load off the back.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href={`/stations/${station.id}`} look="accent">
              Open this station
            </ButtonLink>
            <ButtonLink href="/stations/new" look="ghost">
              Add your own
            </ButtonLink>
          </div>
        </div>

        <div className="relative -mx-4 sm:-mx-6 lg:mx-0 lg:h-full">
          <StationStage
            view={view}
            load={share}
            cycle={playing ? 2.1 : 4.4}
            insetTop={70}
            insetBottom={120}
            className="stage-fade h-[500px] sm:h-[560px] lg:h-full lg:min-h-[640px]"
          />
          <div className="absolute inset-x-4 top-4 flex items-center justify-between gap-3 sm:inset-x-6 lg:inset-x-0 lg:top-8">
            <Segmented
              dark
              label="Which layout"
              value={side}
              onChange={(next) => {
                setSide(next);
                restart();
              }}
              options={[
                { value: "before", label: "Today", dot: "#e8693a" },
                { value: "after", label: "After the fix", dot: "#3dae96" },
              ]}
            />
            <SampleBadge dark />
          </div>

          <div className="absolute inset-x-4 bottom-4 sm:inset-x-6 lg:inset-x-0 lg:bottom-8">
            <div className="overflow-hidden rounded-card border border-ink-700 bg-ink-950/80 backdrop-blur">
              <div className="flex items-end justify-between gap-4 px-4 py-3 sm:px-5">
                <button
                  type="button"
                  onClick={toggle}
                  aria-label={playing ? "Pause the shift" : "Play the shift"}
                  className="mb-0.5 grid size-10 shrink-0 place-items-center rounded-full bg-bone text-ink-950 transition-transform active:scale-95"
                >
                  {playing ? (
                    <Pause className="size-4" fill="currentColor" />
                  ) : (
                    <Play className="size-4 translate-x-px" fill="currentColor" />
                  )}
                </button>
                <Reading label="Time" value={clock(hour)} />
                <Reading label="Lifts" value={number(Math.round(hour * task.lifts_per_hour))} />
                <Reading label="Of the shift limit" value={percent(share)} strong />
              </div>
              <div className="h-1 bg-ink-700" aria-hidden>
                <div className="h-full bg-bone-dim" style={{ width: `${(hour / task.shift_hours) * 100}%` }} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Reading({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={strong ? "min-w-24 text-right sm:min-w-32" : "min-w-14 sm:min-w-20"}>
      <p
        className={`font-display leading-none font-semibold tabular-nums ${strong ? "text-3xl sm:text-4xl" : "text-xl sm:text-2xl"}`}
      >
        {value}
      </p>
      <p className="mt-1.5 text-xs text-bone-dim">{label}</p>
    </div>
  );
}
