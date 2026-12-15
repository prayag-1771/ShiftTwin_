import { Hero } from "@/components/landing/Hero";
import { Steps } from "@/components/landing/Steps";
import { ShiftChart } from "@/components/charts/ShiftChart";
import { SampleBadge } from "@/components/SampleBadge";
import { StationDrawing } from "@/components/StationDrawing";
import { ButtonLink } from "@/components/ui/Button";
import { samples } from "@/lib/api";
import { clock, number, percent } from "@/lib/format";
import {
  changeText,
  crossesAt,
  loadShare,
  totalLifts,
  withUnit,
  workerIn,
  worst,
} from "@/lib/station";

const station = samples[0];
const { task } = station;
const result = station.result!;
const before = worst(result.before);
const after = workerIn(result.after, before.worker.label);
const lifts = totalLifts(task);
const crossing = crossesAt(before.shift.damage, task.shift_hours);

const section = "mx-auto max-w-7xl px-4 sm:px-6";
const heading = "text-[clamp(2rem,4.2vw,3.25rem)] leading-[1.05] font-semibold";

export default function Home() {
  return (
    <>
      <Hero />

      <section className={`${section} grid items-center gap-10 py-20 sm:py-28 *:min-w-0 lg:grid-cols-[5fr_7fr] lg:gap-16`}>
        <div>
          <h2 className={heading}>One lift looks fine. {number(lifts)} don&apos;t.</h2>
          <p className="mt-5 text-lg text-text-dim">
            A normal check scores one lift and stops there. But the lower back keeps count. At{" "}
            {task.load_kg} kg and {task.lifts_per_hour} lifts an hour, this worker passes the shift
            limit{crossing ? ` at ${clock(crossing)}` : ""}, before the shift is over.
          </p>
          <p className="mt-4 text-lg text-text-dim">
            Move the same bin and the same person ends the day at{" "}
            {percent(loadShare(after.shift.damage))} of that limit.
          </p>
        </div>
        <div className="rounded-card border border-rule bg-card p-4 sm:p-6">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-semibold">Load on the lower back through one shift</h3>
              <p className="text-sm text-text-dim">
                Share of the shift limit, for someone {before.worker.stature_cm} cm tall
              </p>
            </div>
            <SampleBadge />
          </div>
          <ShiftChart
            before={before.shift.damage}
            after={after.shift.damage}
            shiftHours={task.shift_hours}
            liftsPerHour={task.lifts_per_hour}
            height={340}
          />
        </div>
      </section>

      <section className="border-y border-rule bg-[#eae7df]">
        <div className={`${section} py-20 sm:py-28`}>
          <h2 className={`${heading} max-w-3xl`}>From a CCTV clip to a better station</h2>
          <div className="mt-12">
            <Steps />
          </div>
        </div>
      </section>

      <section className="graph-dark text-bone">
        <div className={`${section} grid items-center gap-12 py-20 sm:py-28 lg:grid-cols-2 lg:gap-16`}>
          <div className="grid grid-cols-2 gap-3 sm:gap-6">
            {([["before", result.before, before, "Today"], ["after", result.after, after, "After"]] as const).map(
              ([tone, assessment, person, label]) => (
                <div key={tone} className="rounded-card border border-ink-700 bg-ink-950/60 p-3 sm:p-5">
                  <StationDrawing
                    dark
                    tone={tone}
                    layout={assessment.layout}
                    statureCm={before.worker.stature_cm}
                    className="mx-auto h-56 sm:h-80"
                  />
                  <p className="mt-3 text-sm text-bone-dim">{label}</p>
                  <p className="font-display text-3xl font-semibold sm:text-4xl">
                    {percent(loadShare(person.shift.damage))}
                  </p>
                  <p className="text-sm text-bone-dim">of the shift limit</p>
                </div>
              ),
            )}
          </div>
          <div>
            <h2 className={heading}>Same worker. Same box. Same {number(lifts)} lifts.</h2>
            <p className="mt-5 text-lg text-bone-dim">
              Nobody had to learn to lift properly or wear a belt. The furniture moved.
            </p>
            <dl className="mt-8 divide-y divide-ink-700 border-y border-ink-700">
              {result.changes.map((change) => (
                <div key={change.field} className="flex items-baseline justify-between gap-4 py-3.5">
                  <dt>{changeText(change.field, change.before, change.after)}</dt>
                  <dd className="shrink-0 font-display text-lg tabular-nums">
                    <span className="text-bone-dim">{withUnit(change.field, change.before)} → </span>
                    <span className="font-semibold">{withUnit(change.field, change.after)}</span>
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      <section className={`${section} py-20 sm:py-28`}>
        <div className="grid gap-12 lg:grid-cols-[5fr_7fr] lg:gap-16">
          <div>
            <h2 className={heading}>Good for everyone on the line</h2>
            <p className="mt-5 text-lg text-text-dim">
              A bench that suits one person can hurt the next. ShiftTwin scores every layout for a
              range of body sizes and judges it by whoever has it worst.
            </p>
          </div>
          <ul className="grid grid-cols-3 items-end gap-2 sm:gap-6">
            {result.after.workers.map((w, i) => (
              <li key={w.worker.label}>
                <StationDrawing
                  tone="after"
                  layout={result.after.layout}
                  statureCm={w.worker.stature_cm}
                  dimensions={false}
                  className="w-full"
                />
                <div className="mt-2 border-t border-rule pt-3">
                  <p className="font-display text-lg font-semibold">{w.worker.stature_cm} cm</p>
                  <p className="text-sm text-text-dim tabular-nums">
                    {percent(loadShare(result.before.workers[i].shift.damage))} →{" "}
                    <b className="font-semibold text-text">{percent(loadShare(w.shift.damage))}</b>
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="border-t border-rule bg-[#eae7df]">
        <div className={`${section} grid gap-10 py-20 sm:py-28 *:min-w-0 lg:grid-cols-[5fr_7fr] lg:gap-16`}>
          <div>
            <h2 className={heading}>What it won&apos;t tell you</h2>
            <p className="mt-5 text-lg text-text-dim">
              These scores are for comparing layouts. They were built from groups of workers, and
              they say nothing certain about one person.
            </p>
            <ButtonLink href="/method" look="outline" className="mt-7">
              Read the method
            </ButtonLink>
          </div>
          <dl className="divide-y divide-[#cfcabb] border-y border-[#cfcabb]">
            {[
              ["Who will get hurt", "The risk score is the chance that a job like this would be classed as high-risk. It is not anyone's chance of an injury."],
              ["Things a camera can't see", "CCTV looks down from high up, so twist is hard to read. ShiftTwin says how sure it is of each number and asks you to check the rest."],
              ["Whether to go ahead", "Have an ergonomist look at a layout before you build it. The report is there to give them a head start."],
            ].map(([term, text]) => (
              <div key={term} className="grid gap-1 py-5 sm:grid-cols-[13rem_1fr] sm:gap-6">
                <dt className="font-display text-lg font-semibold">{term}</dt>
                <dd className="text-text-dim">{text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="graph-dark text-bone">
        <div className={`${section} flex flex-col items-start gap-8 py-20 sm:py-24 lg:flex-row lg:items-center lg:justify-between`}>
          <h2 className={`${heading} max-w-2xl`}>Which station on your floor hurts most?</h2>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/stations/new" look="accent">Add a station</ButtonLink>
            <ButtonLink href="/stations" look="ghost">See the samples</ButtonLink>
          </div>
        </div>
      </section>
    </>
  );
}
