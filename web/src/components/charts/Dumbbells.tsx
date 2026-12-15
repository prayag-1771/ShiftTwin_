import type { ReactNode } from "react";

export interface Row {
  key: string;
  label: ReactNode;
  before: number;
  after: number;
  /** How the numbers are written. */
  shown: (value: number) => string;
  onClick?: () => void;
  on?: boolean;
}

/** Before and after on one shared scale, joined by a line. */
export function Dumbbells({
  rows,
  max,
  mark,
}: {
  rows: Row[];
  max: number;
  mark?: { at: number; label: string };
}) {
  const at = (v: number) => `${Math.min(100, (v / max) * 100)}%`;
  return (
    <div>
      <div className="mb-3 flex gap-5 text-sm text-text-dim">
        <span className="flex items-center gap-2">
          <span className="size-2.5 rounded-full bg-before" /> Today
        </span>
        <span className="flex items-center gap-2">
          <span className="size-2.5 rounded-full bg-after" /> After
        </span>
      </div>
      <ul className="divide-y divide-rule border-y border-rule">
        {rows.map((row) => {
          const low = Math.min(row.before, row.after);
          const high = Math.max(row.before, row.after);
          const inner = (
            <>
              <span className="w-32 shrink-0 text-left text-sm sm:w-40">{row.label}</span>
              <span className="relative h-8 flex-1">
                <span className="absolute inset-x-0 top-1/2 h-px bg-rule" />
                {mark && (
                  <span
                    className="absolute inset-y-0 border-l-[1.5px] border-dashed border-text"
                    style={{ left: at(mark.at) }}
                  />
                )}
                <span
                  className="absolute top-1/2 h-[3px] -translate-y-1/2 rounded bg-[#bdb7a8]"
                  style={{ left: at(low), width: `calc(${at(high)} - ${at(low)})` }}
                />
                <span
                  className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-before"
                  style={{ left: at(row.before) }}
                />
                <span
                  className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-after"
                  style={{ left: at(row.after) }}
                />
              </span>
              <span className="w-24 shrink-0 text-right text-sm tabular-nums">
                <span className="text-text-dim">{row.shown(row.before)} → </span>
                <b className="font-semibold">{row.shown(row.after)}</b>
              </span>
            </>
          );
          return (
            <li key={row.key}>
              {row.onClick ? (
                <button
                  type="button"
                  onClick={row.onClick}
                  aria-pressed={row.on}
                  className={`flex w-full items-center gap-3 py-2 transition-colors hover:bg-paper sm:gap-4 ${row.on ? "bg-paper" : ""}`}
                >
                  {inner}
                </button>
              ) : (
                <div className="flex items-center gap-3 py-2 sm:gap-4">{inner}</div>
              )}
            </li>
          );
        })}
      </ul>
      {mark && (
        <p className="mt-3 flex items-center gap-2 text-sm text-text-dim">
          <span className="h-4 border-l-[1.5px] border-dashed border-text" /> {mark.label}
        </p>
      )}
    </div>
  );
}
