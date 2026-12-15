"use client";

import { Check, Lock, LockOpen, X } from "lucide-react";
import { useId, useState } from "react";
import { SampleBadge } from "@/components/SampleBadge";
import { useSearchShow } from "@/components/SearchShow";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type { LayoutLimits, ParsedLimits, Station } from "@/contracts/types";
import { readLimits, searchStation, updateStation } from "@/lib/api";
import { cn } from "@/lib/cn";
import { number } from "@/lib/format";
import { FIELDS, FIELD_TEXT, whoToAsk, withLift, withUnit, type Field } from "@/lib/station";

/** Drops empty fields, so that two sets of limits can be compared. */
const clean = (limits: LayoutLimits): LayoutLimits =>
  Object.fromEntries(
    FIELDS.filter((f) => limits[f]).map((f) => [f, { min: limits[f]!.min, max: limits[f]!.max }]),
  );

/** What the site can't change. The search never goes outside these. */
export function LimitsPanel({
  station,
  whole,
  label,
  live,
  onUpdate,
}: {
  /** The station as it is for the person called `label`. */
  station: Station;
  /** The station with everyone in it, which is what gets saved. */
  whole: Station;
  label: string;
  live: boolean;
  onUpdate: (station: Station) => void;
}) {
  const id = useId();
  const saved = clean(station.limits ?? {});
  const [text, setText] = useState("");
  const [parsed, setParsed] = useState<ParsedLimits | null>(null);
  const [limits, setLimits] = useState<LayoutLimits>(saved);
  const [busy, setBusy] = useState<"reading" | "searching" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [show, watch] = useSearchShow();
  const changed = JSON.stringify(clean(limits)) !== JSON.stringify(saved);

  const run = async (what: "reading" | "searching", job: () => Promise<void>) => {
    setBusy(what);
    setProblem(null);
    try {
      await job();
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const read = () =>
    run("reading", async () => {
      const answer = await readLimits(text.trim(), station.task);
      setParsed(answer);
      setLimits((old) => ({ ...old, ...clean(answer.limits) }));
    });

  const search = () =>
    run("searching", async () => {
      const { task, population } = station;
      const next = withLift(whole, { label, task, limits: clean(limits) });
      const { name, site, clip, others } = next;
      const result = await watch(task, population, false, async (tell) => {
        await updateStation(next.id, {
          name, site, task: next.task, population, clip, limits: next.limits, others,
        });
        return searchStation(next.id, tell, whoToAsk(next, label));
      });
      onUpdate({ ...station, limits: clean(limits), result });
    });

  const toggle = (field: Field) =>
    setLimits((old) => {
      const now = station.task.layout[field];
      return { ...old, [field]: old[field] ? undefined : { min: now, max: now } };
    });

  let status = `${number(station.result?.layouts_tested ?? 0)} layouts tried with these limits.`;
  if (changed) status = "Your limits have changed.";
  if (!live) status = "This copy of the site only shows samples, so it can't run a new search.";
  if (problem) status = problem;

  return (
    <Card
      title="What has to stay put?"
      note="Say it the way you would to a colleague, or use the locks. The search stays inside these."
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) void read();
        }}
      >
        <label htmlFor={id} className="sr-only">
          Limits at your site
        </label>
        <textarea
          id={id}
          rows={2}
          maxLength={1000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="We can't move the conveyor, and nothing goes above 110 cm."
          className="w-full resize-y rounded-lg border border-rule bg-paper/60 px-3 py-2.5 text-[15px] placeholder:text-text-dim/80 focus:border-text-dim"
        />
        <Button
          type="submit"
          look="outline"
          size="sm"
          className="mt-2"
          disabled={!text.trim() || busy !== null || !live}
        >
          {busy === "reading" ? "Reading…" : "Read my limits"}
        </Button>
      </form>

      {parsed && (
        <div className="mt-4 space-y-2 text-sm" aria-live="polite">
          {parsed.written_by === "sample" && <SampleBadge />}
          {parsed.understood.map((u) => (
            <p key={u.phrase + u.effect} className="flex gap-2">
              <Check className="mt-0.5 size-4 shrink-0 text-after" />
              <span>
                {u.effect} <span className="text-text-dim">(“{u.phrase}”)</span>
              </span>
            </p>
          ))}
          {parsed.not_understood.map((phrase) => (
            <p key={phrase} className="flex gap-2">
              <X className="mt-0.5 size-4 shrink-0 text-before" />
              <span>We didn&apos;t understand “{phrase}”. Use the locks below for that.</span>
            </p>
          ))}
        </div>
      )}

      <ul className="mt-5 divide-y divide-rule border-y border-rule">
        {FIELDS.map((field) => {
          const range = limits[field];
          const label = FIELD_TEXT[field].label;
          return (
            <li key={field} className="flex items-center justify-between gap-3 py-2">
              <span className="text-[15px]">{label}</span>
              <button
                type="button"
                aria-pressed={!!range}
                title={range ? "Let it move" : "Keep it as it is"}
                onClick={() => toggle(field)}
                className={cn(
                  "flex h-9 items-center gap-2 rounded-full border px-3.5 text-sm tabular-nums transition-colors",
                  range
                    ? "border-text bg-text text-bone"
                    : "border-rule text-text-dim hover:border-text-dim",
                )}
              >
                <span className="sr-only">{label}:</span>
                {range ? <Lock className="size-3.5" /> : <LockOpen className="size-3.5" />}
                {!range && "Can move"}
                {range &&
                  (range.min === range.max
                    ? `Stays at ${withUnit(field, range.min)}`
                    : `${Math.round(range.min)} to ${withUnit(field, range.max)}`)}
              </button>
            </li>
          );
        })}
      </ul>

      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button onClick={search} disabled={busy !== null || !live || !changed}>
          {busy === "searching" ? "Searching…" : "Search again"}
        </Button>
        <p className="min-w-40 flex-1 text-sm text-text-dim" role="status">
          {status}
        </p>
      </div>
      {show}
    </Card>
  );
}
