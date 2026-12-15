"use client";

import { Printer } from "lucide-react";
import { useEffect, useState } from "react";
import { StillHigh } from "@/components/StillHigh";
import { ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Segmented } from "@/components/ui/Segmented";
import type { Advice, Language, Station } from "@/contracts/types";
import { getAdvice } from "@/lib/api";
import { changeText, withUnit } from "@/lib/station";

/** The job list for whoever moves the furniture. */
export function FixPanel({ station }: { station: Station }) {
  const result = station.result!;
  const [language, setLanguage] = useState<Language>("en");
  const [answer, setAnswer] = useState<{ key: string; advice: Advice | null; error?: string }>();
  const key = `${language} ${JSON.stringify(result.changes)}`;

  useEffect(() => {
    let current = true;
    getAdvice(station, language)
      .then((advice) => current && setAnswer({ key, advice }))
      .catch((e: Error) => current && setAnswer({ key, advice: null, error: e.message }));
    return () => {
      current = false;
    };
  }, [station, language, key]);

  const ready = answer?.key === key;
  const advice = ready ? answer.advice : null;

  return (
    <Card
      title="What to move"
      note={
        result.damage_cut_pct > 0
          ? `This takes ${Math.round(result.damage_cut_pct)}% of the back load off the worst-off worker.`
          : "Nothing inside your limits beats today's layout."
      }
      action={
        <ButtonLink href={`/stations/${station.id}/report`} look="outline" size="sm">
          <Printer className="size-4" /> Report
        </ButtonLink>
      }
    >
      <ol className="divide-y divide-rule border-y border-rule">
        {result.changes.map((change) => (
          <li
            key={change.field}
            className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3"
          >
            <span className="text-[15px]">
              {changeText(change.field, change.before, change.after)}
            </span>
            <span className="font-display text-lg tabular-nums">
              <span className="text-text-dim">{withUnit(change.field, change.before)} → </span>
              <b className="font-semibold">{withUnit(change.field, change.after)}</b>
            </span>
          </li>
        ))}
      </ol>

      <StillHigh result={result} className="mt-4" />

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-sans text-[15px] font-medium tracking-normal">In plain words</h3>
        <Segmented
          label="Language"
          value={language}
          onChange={setLanguage}
          options={[
            { value: "en", label: "English" },
            { value: "hi", label: "हिन्दी" },
          ]}
        />
      </div>
      <div className="mt-3 text-[15px]" aria-live="polite">
        {!ready && <p className="animate-pulse text-text-dim">Writing it up…</p>}
        {ready && answer.error && <p className="text-text-dim">{answer.error}</p>}
        {ready && !answer.error && !advice && (
          <p className="text-text-dim">
            {language === "hi"
              ? "The Hindi version isn't ready yet. The list above still applies."
              : "This station has no written explanation yet. The list above still applies."}
          </p>
        )}
        {advice && (
          <div lang={advice.language}>
            <p className="font-medium">{advice.headline}</p>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              {advice.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ul>
            <p className="mt-3 text-text-dim">{advice.why}</p>
            {advice.caveats.map((caveat) => (
              <p key={caveat} className="mt-2 text-text-dim">
                {caveat}
              </p>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}
