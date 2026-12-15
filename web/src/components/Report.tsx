"use client";

import Link from "next/link";
import { Printer } from "lucide-react";
import type { Assessment, OptimiseResult, Station } from "@/contracts/types";
import { useStation } from "@/hooks/useStation";
import { index, number, percent } from "@/lib/format";
import {
  changeText,
  FIELDS,
  FIELD_TEXT,
  harderEnd,
  liftsOf,
  loadShare,
  resultFits,
  stationFor,
  totalLifts,
  withUnit,
  workerIn,
  worst,
} from "@/lib/station";
import { SampleBadge } from "./SampleBadge";
import { StationDrawing } from "./StationDrawing";
import { StationMessage } from "./StationMessage";
import { StillHigh } from "./StillHigh";
import { Button, ButtonLink } from "./ui/Button";

/** One printed page for the person who signs off the change, or one for each
    person's lift when the clip shows several. */
export function Report({ id }: { id: string }) {
  const [state] = useStation(id);
  if (state.status !== "ready") return <StationMessage state={state} />;
  const { station } = state;
  const lifts = liftsOf(station);
  const scored = lifts.filter(resultFits);
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 print:max-w-none print:p-0">
      <div className="no-print mb-6 flex items-center justify-between gap-4">
        <Link href={`/stations/${id}`} className="text-[15px] underline underline-offset-4">
          Back to {station.name}
        </Link>
        <Button size="sm" onClick={() => window.print()}>
          <Printer className="size-4" /> Print
        </Button>
      </div>
      {scored.map((lift) => (
        <div key={lift.label} className="not-first:mt-6 not-last:break-after-page print:not-first:mt-0">
          <Sheet
            station={stationFor(station, lift)}
            who={lifts.length > 1 ? lift.label : undefined}
            result={lift.result!}
          />
        </div>
      ))}
      {!scored.length && (
        <div className="rounded-card border border-rule bg-card p-8">
          <h1 className="text-2xl font-semibold">There is nothing to report yet</h1>
          <p className="mt-2 text-text-dim">Score the station first, then come back to print this.</p>
          <ButtonLink href={`/stations/${id}`} className="mt-5">
            Open the station
          </ButtonLink>
        </div>
      )}
    </div>
  );
}

function Sheet({ station, who, result }: { station: Station; who?: string; result: OptimiseResult }) {
  const { task } = station;
  const { before, after } = result;
  const b = worst(before);
  const a = worst(after);
  const end = harderEnd(before.layout, before);
  const reba = (x: Assessment) => Math.max(...x.workers.map((w) => w.reba.score));

  const scores = [
    ["Back load over the shift (LiFFT)", percent(loadShare(b.shift.damage)), percent(loadShare(a.shift.damage)), "Under 100%"],
    ["Chance the job is classed as high-risk (LiFFT)", percent(b.shift.risk), percent(a.shift.risk), "Under 50%"],
    ["Lifting index (NIOSH)", index(before.niosh.lifting_index), index(after.niosh.lifting_index), "1.0 or less"],
    ["Posture score (REBA)", String(reba(before)), String(reba(after)), "3 or less is low risk"],
  ];

  return (
    <article className="rounded-card border border-rule bg-card p-6 sm:p-10 print:border-0 print:bg-white print:p-0 print:text-[10.5pt]">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-text pb-5 print:pb-3">
        <div>
          <p className="text-sm text-text-dim">Workstation change report</p>
          <h1 className="mt-1 text-3xl font-semibold print:text-2xl">{station.name}</h1>
          <p className="mt-1 text-text-dim">{[station.site, who && `${who}'s lift`].filter(Boolean).join(". ")}</p>
        </div>
        <dl className="grid grid-cols-[auto_auto] gap-x-4 gap-y-0.5 text-sm">
          <dt className="text-text-dim">Load</dt>
          <dd>{task.load_kg} kg</dd>
          <dt className="text-text-dim">Rate</dt>
          <dd>{task.lifts_per_hour} lifts an hour</dd>
          <dt className="text-text-dim">Shift</dt>
          <dd>
            {task.shift_hours} hours, {number(totalLifts(task))} lifts
          </dd>
          <dt className="text-text-dim">Grip</dt>
          <dd className="capitalize">{task.grip}</dd>
        </dl>
      </header>

      {result.source === "sample" && (
        <p className="mt-5 flex flex-wrap items-center gap-3 text-sm print:mt-3">
          <SampleBadge /> These numbers show what a report looks like. Don&apos;t act on them.
        </p>
      )}

      <section className="mt-7 grid gap-8 sm:grid-cols-[1fr_1.15fr] print:mt-4 print:grid-cols-[1fr_1.25fr]">
        <div className="grid grid-cols-2 gap-3">
          {([["Today", before, "before"], ["Suggested", after, "after"]] as const).map(([label, x, tone]) => (
            <div key={label}>
              <StationDrawing
                layout={x.layout}
                statureCm={b.worker.stature_cm}
                tone={tone}
                end={end}
                className="w-full rounded-lg bg-paper print:bg-transparent"
              />
              <p className="mt-2 text-center text-sm">
                <b className="font-medium">{label}</b>, {end === "pick" ? "picking up" : "putting down"}
              </p>
            </div>
          ))}
        </div>
        <div>
          <h2 className="text-xl font-semibold print:text-base">What to move</h2>
          <ul className="mt-2 divide-y divide-rule border-y border-rule">
            {result.changes.map((c) => (
              <li key={c.field} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2 print:py-1">
                <span>{changeText(c.field, c.before, c.after)}</span>
                <span className="font-semibold tabular-nums">
                  {withUnit(c.field, c.before)} → {withUnit(c.field, c.after)}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-text-dim">
            Best of {number(result.layouts_tested)} layouts tried.
            {FIELDS.filter((f) => station.limits?.[f]).map((f) => {
              const r = station.limits![f]!;
              return ` ${FIELD_TEXT[f].label} was ${r.min === r.max ? `fixed at ${withUnit(f, r.min)}` : `kept between ${Math.round(r.min)} and ${withUnit(f, r.max)}`}.`;
            })}
          </p>
        </div>
      </section>

      <Table
        title="Scores"
        head={["For the worst-off worker", "Today", "After", "Aim for"]}
        rows={scores}
      />
      <StillHigh result={result} className="mt-4 print:mt-3 print:py-2 print:text-[10pt]" />
      <Table
        title="By body size"
        head={["Back load, share of the shift limit", "Today", "After", ""]}
        rows={before.workers.map((w) => [
          `${w.worker.label}, ${w.worker.stature_cm} cm and ${w.worker.mass_kg} kg`,
          percent(loadShare(w.shift.damage)),
          percent(loadShare(workerIn(after, w.worker.label).shift.damage)),
          "",
        ])}
      />

      <section className="mt-7 print:mt-4">
        <h2 className="text-xl font-semibold print:text-base">Before anyone moves anything</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-[15px] print:text-[10pt]">
          <li>Measure the station again by hand. These scores are only as good as the heights and distances above.</li>
          <li>Check that the new layout leaves room for feet, for other people and for the next job.</li>
          <li>Use the scores to compare the two layouts. They don&apos;t predict whether one person will be hurt.</li>
        </ul>
      </section>

      <footer className="mt-10 grid grid-cols-3 gap-6 text-sm text-text-dim print:mt-8">
        {["Checked by", "Role", "Date"].map((label) => (
          <p key={label} className="border-t border-text pt-1.5">
            {label}
          </p>
        ))}
      </footer>
    </article>
  );
}

function Table({ title, head, rows }: { title: string; head: string[]; rows: string[][] }) {
  return (
    <section className="mt-7 print:mt-4">
      <h2 className="text-xl font-semibold print:text-base">{title}</h2>
      <table className="mt-2 w-full text-left text-[15px] tabular-nums print:text-[10pt]">
        <thead className="border-b border-text text-sm text-text-dim">
          <tr>
            {head.map((h, i) => (
              <th key={h || i} className="py-1.5 pr-3 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, today, after, aim]) => (
            <tr key={name} className="border-b border-rule">
              <td className="py-2 pr-3 print:py-1">{name}</td>
              <td className="pr-3">{today}</td>
              <td className="pr-3 font-semibold">{after}</td>
              <td className="text-text-dim">{aim}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
