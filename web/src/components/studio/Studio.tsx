"use client";

import { Pause, Play, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState, type CSSProperties } from "react";
import { ClipStage } from "@/components/ClipStage";
import { Dumbbells } from "@/components/charts/Dumbbells";
import { ShiftChart } from "@/components/charts/ShiftChart";
import { TradeoffChart } from "@/components/charts/TradeoffChart";
import { SampleBadge } from "@/components/SampleBadge";
import { useSearchShow } from "@/components/SearchShow";
import { StationMessage } from "@/components/StationMessage";
import { StationStage } from "@/components/StationStage";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Segmented } from "@/components/ui/Segmented";
import type { Candidate, Layout, OptimiseResult, Station } from "@/contracts/types";
import { useShift } from "@/hooks/useShift";
import { useStation } from "@/hooks/useStation";
import { deleteStation, searchStation } from "@/lib/api";
import type { ClipView } from "@/lib/clipScene";
import { cn } from "@/lib/cn";
import { clock, number, percent } from "@/lib/format";
import { recorded } from "@/lib/searchReel";
import {
  crossesAt,
  liftsOf,
  loadShare,
  resultFits,
  stageView,
  stationFor,
  totalLifts,
  whoToAsk,
  withLift,
  workerIn,
  worst,
  type Lift,
} from "@/lib/station";
import { Factors } from "./Factors";
import { FixPanel } from "./FixPanel";
import { LimitsPanel } from "./LimitsPanel";
import { ScoreTiles } from "./ScoreTiles";

interface Props {
  /** The station as it is for the person called `label`. */
  station: Station;
  /** The station with everyone in it. */
  whole: Station;
  lifts: Lift[];
  label: string;
  onChoose: (label: string) => void;
  live: boolean;
  onUpdate: (whole: Station) => void;
}

export function Studio({ id }: { id: string }) {
  const [state, update] = useStation(id);
  if (state.status !== "ready") return <StationMessage state={state} />;
  return <Everyone whole={state.station} live={state.live} onUpdate={update} />;
}

/** A clip can show several people. The page is about one of them at a time. */
function Everyone(shared: Pick<Props, "whole" | "live" | "onUpdate">) {
  const { whole } = shared;
  const [chosen, setChosen] = useState(whole.clip?.lift_by ?? "");
  const lifts = useMemo(() => liftsOf(whole), [whole]);
  const lift = lifts.find((l) => l.label === chosen) ?? lifts[0];
  const station = useMemo(() => stationFor(whole, lift), [whole, lift]);
  const props = { ...shared, station, lifts, label: lift.label, onChoose: setChosen };
  // A result for some other layout is never shown as if it were this station's.
  return resultFits(station) ? (
    <Scored {...props} result={station.result!} />
  ) : (
    <Unscored {...props} />
  );
}

function WhoseLift({ lifts, label, onChoose }: Pick<Props, "lifts" | "label" | "onChoose">) {
  return (
    <Segmented
      dark
      label="Whose lift to look at"
      value={label}
      onChange={onChoose}
      options={lifts.map((l) => ({ value: l.label, label: l.label }))}
    />
  );
}

function Title({ station, sample }: { station: Station; sample: boolean }) {
  const { task, site, name } = station;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-3xl font-semibold sm:text-4xl">{name}</h1>
        {sample && <SampleBadge dark />}
      </div>
      <p className="mt-2 text-bone-dim">
        {site && `${site}. `}
        {task.load_kg} kg, {task.lifts_per_hour} lifts an hour for {task.shift_hours} hours. That is{" "}
        {number(totalLifts(task))} lifts a shift.
      </p>
    </div>
  );
}

const STAGE =
  "h-[420px] rounded-card border border-ink-700 bg-ink-950/40 sm:h-[480px] lg:h-[min(62svh,620px)]";

type Side = "before" | "after" | "picked";

function Scored({
  station,
  whole,
  lifts,
  label,
  onChoose,
  result,
  live,
  onUpdate,
}: Props & { result: OptimiseResult }) {
  const { task, clip } = station;
  const [side, setSide] = useState<Side>("before");
  const [height, setHeight] = useState(result.before.worst_worker);
  // People in a clip have their own heights, so there it is always the worst-off.
  const who = clip ? result.before.worst_worker : height;
  const [picked, setPicked] = useState<Candidate | null>(null);
  const shift = useShift(task.shift_hours, 14);

  const worker = workerIn(result.before, who).worker;
  const choice = side === "picked" ? picked : null;
  const scored = choice ? undefined : workerIn(side === "after" ? result.after : result.before, who);
  const layout = choice?.layout ?? (side === "after" ? result.after : result.before).layout;
  const damage = choice?.damage ?? scored!.shift.damage;

  const view = useMemo(
    () => stageView(task, layout, worker, side === "before" ? "before" : "after", scored),
    [task, layout, worker, side, scored],
  );
  const share = loadShare(damage, shift.hour / task.shift_hours);
  const crossing = crossesAt(damage, task.shift_hours);
  const past = crossing !== null && shift.hour >= crossing;

  const layouts = useMemo(() => {
    if (side === "before") return undefined;
    const better = lifts.filter(resultFits).map((l) => [l.label, l.result!.after.layout]);
    return { ...Object.fromEntries(better), [label]: layout } as Record<string, Layout>;
  }, [side, lifts, label, layout]);
  const clipView: ClipView = {
    layouts,
    measured: { label, layout },
    tone: side === "before" ? "before" : "after",
    speed: shift.playing ? 2.5 : 1,
    // Before the shift starts, the spines show how far each back is bent.
    loads: shift.hour
      ? Object.fromEntries(
          lifts.filter(resultFits).map((l) => {
            const theirs = side === "before" ? l.result!.before : l.result!.after;
            const dose = l.label === label ? damage : worst(theirs).shift.damage;
            return [l.label, loadShare(dose, shift.hour / task.shift_hours)];
          }),
        )
      : undefined,
  };

  const pick = useCallback((candidate: Candidate) => {
    setPicked(candidate);
    setSide("picked");
  }, []);

  const choose = (next: string) => {
    setPicked(null);
    if (side === "picked") setSide("after");
    onChoose(next);
  };

  const update = (next: Station) => {
    setPicked(null);
    setSide("after");
    onUpdate(withLift(whole, { ...next, label }));
    window.scrollTo({ top: 0 });
  };

  const [show, watch] = useSearchShow();
  const [problem, setProblem] = useState<string | null>(null);
  const replay = async () => {
    setProblem(null);
    try {
      const next = await watch(
        task,
        station.population,
        false,
        async (tell) => {
          if (live) return searchStation(station.id, tell, whoToAsk(whole, label));
          recorded(result).forEach(tell);
          return result;
        },
        lifts.length > 1 ? label : undefined,
      );
      update({ ...station, result: next });
    } catch (error) {
      setProblem((error as Error).message);
    }
  };

  return (
    <>
      <section className="graph-dark text-bone">
        <div className="mx-auto max-w-7xl px-4 pt-8 pb-6 sm:px-6">
          <Title station={station} sample={result.source === "sample"} />

          <div className="relative mt-5">
            <div className="z-10 mb-3 flex flex-wrap justify-between gap-2 sm:absolute sm:inset-x-4 sm:top-4 sm:mb-0">
              <Segmented
                dark
                label="Which layout"
                value={side}
                onChange={setSide}
                options={[
                  { value: "before", label: "Today", dot: "#e8693a" },
                  { value: "after", label: "Suggested", dot: "#3dae96" },
                  ...(picked ? [{ value: "picked" as const, label: "Your pick" }] : []),
                ]}
              />
              {clip && lifts.length > 1 && <WhoseLift lifts={lifts} label={label} onChoose={choose} />}
              {!clip && (
                <Segmented
                  dark
                  label="Height of the worker"
                  value={who}
                  onChange={setHeight}
                  options={result.before.workers.map(({ worker: w }) => ({
                    value: w.label,
                    label: `${w.stature_cm} cm`,
                  }))}
                />
              )}
            </div>
            {clip ? (
              <>
                <ClipStage clip={clip} view={clipView} chosen={label} className={STAGE} />
                <p className="pointer-events-none absolute inset-x-0 bottom-0 px-4 py-3 text-sm text-bone-dim">
                  {side === "before"
                    ? "Your clip in 3D, as it was filmed."
                    : "The same clip with the stations moved. This part is worked out, not filmed."}
                </p>
              </>
            ) : (
              <StationStage
                view={view}
                load={share}
                orbit
                cycle={shift.playing ? 1.7 : 4.4}
                insetTop={56}
                insetBottom={44}
                className={STAGE}
              />
            )}
          </div>

          <div className="mt-4 grid items-center gap-x-8 gap-y-4 md:grid-cols-[auto_1fr_auto]">
            <div className="flex items-center justify-between gap-4">
              <button
                type="button"
                onClick={shift.toggle}
                className="flex h-12 items-center gap-2.5 rounded-full bg-before-lit pr-5 pl-4 font-medium whitespace-nowrap text-ink-950 transition-transform active:scale-[0.98]"
              >
                {shift.playing ? (
                  <Pause className="size-4.5" fill="currentColor" />
                ) : shift.done ? (
                  <RotateCcw className="size-4.5" />
                ) : (
                  <Play className="size-4.5" fill="currentColor" />
                )}
                {shift.playing ? "Pause" : shift.done ? "Play it again" : "Play the shift"}
              </button>
              <p className="font-display text-3xl font-semibold tabular-nums md:hidden">
                {clock(shift.hour)}
              </p>
            </div>
            <div>
              <input
                type="range"
                className="range"
                aria-label="Time in the shift"
                aria-valuetext={`${clock(shift.hour)}, ${percent(share)} of the shift limit`}
                min={0}
                max={task.shift_hours}
                step={0.05}
                value={shift.hour}
                onChange={(e) => shift.seek(Number(e.target.value))}
                style={
                  {
                    "--fill": `${(shift.hour / task.shift_hours) * 100}%`,
                    "--range-fill": "var(--color-bone-dim)",
                  } as CSSProperties
                }
              />
              <div className="flex justify-between text-xs text-bone-dim tabular-nums">
                <span>{clock(0)}</span>
                <span>{clock(task.shift_hours)}</span>
              </div>
            </div>
            <dl className="flex justify-between gap-6 tabular-nums">
              <Reading label="Time" value={clock(shift.hour)} className="max-md:hidden" />
              <Reading
                label="Lifts done"
                value={number(Math.round(shift.hour * task.lifts_per_hour))}
              />
              <Reading
                label={past ? `Past the limit since ${clock(crossing)}` : "Of the shift limit"}
                value={percent(share)}
                className="min-w-44 max-md:text-right"
              />
            </dl>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-4 px-4 py-6 sm:px-6 sm:py-8">
        {lifts.length > 1 && (
          <h2 className="text-2xl font-semibold" aria-live="polite">
            {label}&apos;s lift
          </h2>
        )}
        <ScoreTiles before={result.before} after={result.after} picked={choice} />

        <div className="grid items-start gap-4 lg:grid-cols-2">
          <FixPanel station={station} />
          <LimitsPanel
            key={label + JSON.stringify(station.limits)}
            station={station}
            whole={whole}
            label={label}
            live={live}
            onUpdate={update}
          />
        </div>

        <Card
          title={`${number(result.layouts_tested)} other ways to set this up`}
          note="Each dot is a layout. Lower is easier on the back, and further left means less to move. Click one to see it on the stage."
          action={
            <Button look="outline" size="sm" onClick={replay}>
              <Play className="size-4" /> Watch the search
            </Button>
          }
        >
          {show}
          <p role="alert" className="mb-3 text-sm text-before empty:hidden">
            {problem}
          </p>
          <TradeoffChart
            candidates={result.candidates}
            before={result.before.layout}
            after={result.after.layout}
            selected={choice}
            tested={result.layouts_tested}
            onSelect={pick}
          />
        </Card>

        <Card title="Load through the shift" note="Share of the shift limit, for the worst-off worker.">
          <ShiftChart
            before={worst(result.before).shift.damage}
            after={choice?.damage ?? worst(result.after).shift.damage}
            shiftHours={task.shift_hours}
            liftsPerHour={task.lifts_per_hour}
            hour={shift.hour > 0 ? shift.hour : undefined}
            height={300}
          />
        </Card>

        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Card
            title="Who it works for"
            note={`Back load over the shift by body height.${clip ? "" : " Choose one to put them on the stage."}`}
          >
            <Dumbbells
              max={Math.max(1.1, ...result.before.workers.map((w) => loadShare(w.shift.damage) * 1.06))}
              mark={{ at: 1, label: "Shift limit" }}
              rows={result.before.workers.map(({ worker: w, shift: load }) => ({
                key: w.label,
                label: (
                  <>
                    {w.label}
                    <span className="block text-xs text-text-dim">
                      {w.stature_cm} cm, {w.mass_kg} kg
                    </span>
                  </>
                ),
                before: loadShare(load.damage),
                after: loadShare(workerIn(result.after, w.label).shift.damage),
                shown: percent,
                on: !clip && who === w.label,
                onClick: clip ? undefined : () => setHeight(w.label),
              }))}
            />
          </Card>
          <Card
            title="What makes this lift hard"
            note="From the NIOSH equation. 1.00 is ideal, and lower costs more."
          >
            <Factors before={result.before} after={result.after} />
          </Card>
        </div>

        {live && <DeleteStation station={station} />}
      </div>
    </>
  );
}

function Reading({ label, value, className = "" }: { label: string; value: string; className?: string }) {
  return (
    <div className={`flex min-w-20 flex-col-reverse ${className}`}>
      <dt className="mt-1.5 text-xs text-bone-dim">{label}</dt>
      <dd className="font-display text-2xl leading-none font-semibold sm:text-3xl">{value}</dd>
    </div>
  );
}

function Unscored({ station, whole, lifts, label, onChoose, live, onUpdate }: Props) {
  const { task, population } = station;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [show, watch] = useSearchShow();
  const worker = population[Math.floor(population.length / 2)];
  const view = useMemo(
    () => stageView(task, task.layout, worker, "before"),
    [task, worker],
  );

  const score = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const search = (who: string) => (tell: Parameters<typeof searchStation>[1]) =>
        searchStation(station.id, tell, whoToAsk(whole, who));
      let next = whole;
      const waiting = lifts.filter((l) => l.label !== label && !resultFits(l));
      const result = await watch(
        task,
        population,
        false,
        search(label),
        lifts.length > 1 ? label : undefined,
        waiting.map((l) => ({
          label: l.label,
          search: async () => {
            const found = await search(l.label)(() => {});
            next = withLift(next, { ...l, result: found });
            return found;
          },
        })),
      );
      onUpdate(withLift(next, { ...station, label, result }));
      window.scrollTo({ top: 0 });
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <section className="graph-dark text-bone">
        <div className="mx-auto max-w-7xl px-4 pt-8 pb-8 sm:px-6">
          <Title station={station} sample={false} />
          {lifts.length > 1 && (
            <div className="mt-5">
              <WhoseLift lifts={lifts} label={label} onChoose={onChoose} />
            </div>
          )}
          {station.clip ? (
            <ClipStage clip={station.clip} chosen={label} className={cn("mt-5", STAGE)} />
          ) : (
            <StationStage
              view={view}
              load={0}
              orbit
              insetBottom={44}
              className="mt-5 h-[480px] rounded-card border border-ink-700 bg-ink-950/40 lg:h-[min(62svh,620px)]"
            />
          )}
        </div>
      </section>
      <div className="mx-auto max-w-7xl space-y-4 px-4 py-8 sm:px-6">
        <Card
          title={`${lifts.length > 1 ? `${label}'s lift` : "This station"} hasn't been scored yet`}
          note="Scoring repeats the lift over the whole shift and tries other layouts inside your limits."
        >
          <Button onClick={score} disabled={busy || !live}>
            {busy ? "Searching…" : lifts.length > 1 ? "Score it" : "Score this station"}
          </Button>
          <p role="status" className="mt-3 max-w-prose text-sm text-text-dim empty:hidden">
            {message}
          </p>
          {show}
        </Card>
        {live && <DeleteStation station={station} />}
      </div>
    </>
  );
}

function DeleteStation({ station }: { station: Station }) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const remove = async () => {
    if (!window.confirm(`Delete “${station.name}”? This can't be undone.`)) return;
    try {
      await deleteStation(station.id);
      router.push("/stations");
    } catch (error) {
      setProblem((error as Error).message);
    }
  };
  return (
    <p className="pt-4 text-sm text-text-dim">
      <button type="button" onClick={remove} className="underline underline-offset-4 hover:text-text">
        Delete this station
      </button>
      {problem && <span role="alert"> {problem}</span>}
    </p>
  );
}
