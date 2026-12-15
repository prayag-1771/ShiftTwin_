import type { Assessment, Candidate } from "@/contracts/types";
import { index, percent } from "@/lib/format";
import { loadShare, worst } from "@/lib/station";

interface Tile {
  title: string;
  method: string;
  before: number | null;
  after: number | null;
  shown: (value: number | null) => string;
  max: number;
  limit: number;
  limitText: string;
  note: string;
}

const worstPosture = (a: Assessment) =>
  a.workers.reduce((high, w) => (w.reba.score > high.score ? w.reba : high), a.workers[0].reba);

/** The three scores, today and after, each on its own scale. */
export function ScoreTiles({
  before,
  after,
  picked,
}: {
  before: Assessment;
  after: Assessment;
  /** A layout chosen on the trade-off chart. It has no posture score. */
  picked: Candidate | null;
}) {
  const b = worst(before);
  const a = worst(after);
  const pb = worstPosture(before);
  const pa = worstPosture(after);
  const li = picked ? picked.lifting_index : after.niosh.lifting_index;

  const tiles: Tile[] = [
    {
      title: "Back load over the shift",
      method: "LiFFT",
      before: loadShare(b.shift.damage),
      after: loadShare(picked ? picked.damage : a.shift.damage),
      shown: (v) => (v === null ? "n/a" : percent(v)),
      max: Math.max(1.3, loadShare(b.shift.damage) * 1.1),
      limit: 1,
      limitText: "Shift limit",
      note: picked
        ? "The load that builds up in the lower back, lift after lift."
        : `For the worst-off worker. The chance that a job like this is classed as high-risk goes from ${percent(b.shift.risk)} to ${percent(a.shift.risk)}.`,
    },
    {
      title: "Lifting index",
      method: "NIOSH",
      before: before.niosh.lifting_index ?? null,
      after: li ?? null,
      shown: index,
      max: Math.max(2.5, (before.niosh.lifting_index ?? 0) * 1.15),
      limit: 1,
      limitText: "1.0",
      note:
        li == null
          ? "This lift is outside what the equation covers. Treat it as unsafe."
          : "The load divided by the weight the equation recommends. Above 1.0 means raised risk.",
    },
    {
      title: "Posture score",
      method: "REBA",
      before: pb.score,
      after: picked ? null : pa.score,
      shown: (v) => (v === null ? "Not scored" : String(v)),
      max: 15,
      limit: 8,
      limitText: "High risk",
      note: picked
        ? "Posture is scored for today's layout and the suggested one only."
        : `The worst posture in the lift, from 1 to 15. The risk is ${pb.level} today and ${pa.level} after.`,
    },
  ];

  return (
    <div className="grid gap-4 md:grid-cols-3">
      {tiles.map((t) => {
        const at = (v: number) => `${Math.min(100, (v / t.max) * 100)}%`;
        return (
          <section key={t.title} className="rounded-card border border-rule bg-card p-5">
            <header className="flex items-baseline justify-between gap-2">
              <h3 className="font-sans text-[15px] font-medium tracking-normal">{t.title}</h3>
              <span className="text-xs text-text-dim">{t.method}</span>
            </header>
            <p className="mt-3 flex h-11 items-baseline gap-2.5 font-display">
              <span className="text-2xl text-text-dim">{t.shown(t.before)}</span>
              <span aria-hidden className="text-text-dim">
                →
              </span>
              <span className="sr-only">to</span>
              <span className={`font-semibold ${t.after === null ? "text-2xl" : "text-[2.6rem] leading-none"}`}>
                {t.shown(t.after)}
              </span>
            </p>
            <div className="relative mt-4 h-9" aria-hidden>
              <span className="absolute inset-x-0 top-2 h-1 rounded-full bg-rule" />
              <span
                className="absolute top-0 h-5 border-l-[1.5px] border-dashed border-text"
                style={{ left: at(t.limit) }}
              />
              <span
                className="absolute top-5 -translate-x-1/2 text-xs whitespace-nowrap text-text-dim"
                style={{ left: at(t.limit) }}
              >
                {t.limitText}
              </span>
              {t.before !== null && <Dot left={at(t.before)} className="bg-before" />}
              {t.after !== null && <Dot left={at(t.after)} className="bg-after" />}
            </div>
            <p className="mt-3 text-sm text-text-dim">{t.note}</p>
          </section>
        );
      })}
    </div>
  );
}

function Dot({ left, className }: { left: string; className: string }) {
  return (
    <span
      className={`absolute top-[3px] size-3.5 -translate-x-1/2 rounded-full border-2 border-card transition-[left] duration-500 ${className}`}
      style={{ left }}
    />
  );
}
