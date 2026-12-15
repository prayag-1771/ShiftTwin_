"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Assessment, Station } from "@/contracts/types";
import { listStations, type Loaded } from "@/lib/api";
import { index, number, percent } from "@/lib/format";
import {
  harderEnd,
  loadShare,
  resultFits,
  totalLifts,
  worst,
  type End,
} from "@/lib/station";
import { SampleBadge } from "./SampleBadge";
import { StationDrawing } from "./StationDrawing";
import { ButtonLink } from "./ui/Button";

const todayLoad = (s: Station) =>
  resultFits(s) ? loadShare(worst(s.result!.before).shift.damage) : -1;

export function StationList() {
  const [loaded, setLoaded] = useState<Loaded<Station[]> | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    listStations().then(setLoaded, (e: Error) => setProblem(e.message));
  }, []);

  if (problem) return <p role="alert">{problem}</p>;
  if (!loaded)
    return (
      <div role="status" aria-label="Loading stations" className="grid gap-5 lg:grid-cols-2">
        {[0, 1].map((i) => (
          <div key={i} className="h-96 animate-pulse rounded-card border border-rule bg-card" />
        ))}
      </div>
    );

  const stations = [...loaded.data].sort((a, b) => todayLoad(b) - todayLoad(a));
  if (!stations.length)
    return (
      <div className="rounded-card border border-dashed border-text-dim/50 px-6 py-16 text-center">
        <h2 className="text-2xl font-semibold">No stations yet</h2>
        <p className="mt-2 text-text-dim">Start with the lift that people complain about most.</p>
        <ButtonLink href="/stations/new" className="mt-6">
          Add a station
        </ButtonLink>
      </div>
    );

  return (
    <>
      {!loaded.live && (
        <p className="mb-5 rounded-lg border border-rule bg-card px-4 py-3 text-[15px] text-text-dim">
          These are the sample stations. The service that stores your own isn&apos;t running here.
        </p>
      )}
      <ul className="grid gap-5 lg:grid-cols-2">
        {stations.map((station) => (
          <li key={station.id}>
            <StationCard station={station} />
          </li>
        ))}
      </ul>
    </>
  );
}

function StationCard({ station }: { station: Station }) {
  const { task, population, site, name, others = [] } = station;
  const result = resultFits(station) ? station.result! : null;
  const middle = population[Math.floor(population.length / 2)];
  const end = harderEnd(task.layout, result?.before);
  return (
    <Link
      href={`/stations/${station.id}`}
      className="group block h-full rounded-card border border-rule bg-card p-5 transition-colors hover:border-text-dim sm:p-6"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold">{name}</h2>
          <p className="mt-1 text-[15px] text-text-dim">
            {site && `${site}. `}
            {others.length > 0 && `${others.length + 1} people, starting with ${station.clip?.lift_by}. `}
            {task.load_kg} kg, {number(totalLifts(task))} lifts a shift
          </p>
        </div>
        {result?.source === "sample" && <SampleBadge />}
      </div>
      <div className="mt-5 grid grid-cols-2 gap-4">
        <Side
          tone="before"
          label="Today"
          layout={task.layout}
          end={end}
          stature={middle.stature_cm}
          assessment={result?.before}
        />
        {result ? (
          <Side
            tone="after"
            label="Suggested"
            layout={result.after.layout}
            end={end}
            stature={middle.stature_cm}
            assessment={result.after}
          />
        ) : (
          <div className="grid place-items-center rounded-xl border border-dashed border-text-dim/40 px-4 text-center text-sm text-text-dim">
            Not scored yet
          </div>
        )}
      </div>
    </Link>
  );
}

function Side({
  tone,
  label,
  layout,
  end,
  stature,
  assessment,
}: {
  tone: "before" | "after";
  label: string;
  layout: Station["task"]["layout"];
  end: End;
  stature: number;
  assessment?: Assessment;
}) {
  return (
    <div>
      <div className="rounded-xl bg-paper px-2 pt-3 pb-2">
        <StationDrawing layout={layout} statureCm={stature} tone={tone} end={end} className="mx-auto h-52" />
      </div>
      <p className="mt-3 flex items-center gap-2 text-sm text-text-dim">
        <span className={`size-2 rounded-full ${tone === "before" ? "bg-before" : "bg-after"}`} />
        {label}, {end === "pick" ? "picking up" : "putting down"}
      </p>
      {assessment && (
        <p className="mt-1 text-sm text-text-dim">
          <b className="font-display text-2xl font-semibold text-text">
            {percent(loadShare(worst(assessment).shift.damage))}
          </b>{" "}
          of the limit, index {index(assessment.niosh.lifting_index)}
        </p>
      )}
    </div>
  );
}
