"use client";

import { useState, type PointerEvent } from "react";
import { useWidth } from "@/hooks/useWidth";
import { clock, number, percent } from "@/lib/format";
import { crossesAt, loadShare } from "@/lib/station";
import { theme } from "./theme";

const PAD = { top: 18, right: 108, bottom: 34, left: 46 };

/**
 * Back load building up over a shift, for one layout or for two. The dashed
 * line is where the lifting tool gives even odds that the job is high-risk.
 */
export function ShiftChart({
  before,
  after,
  shiftHours,
  liftsPerHour,
  hour,
  height = 320,
  dark = false,
}: {
  /** Damage over the whole shift, for the worst-off worker. */
  before: number;
  after?: number;
  shiftHours: number;
  liftsPerHour: number;
  /** Draws a marker at this point in the shift. */
  hour?: number;
  height?: number;
  dark?: boolean;
}) {
  const [box, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const c = dark ? theme.dark : theme.light;
  const narrow = width < 480;
  const pad = { ...PAD, right: narrow ? 84 : PAD.right, left: narrow ? 40 : PAD.left };

  const series = [
    { key: "Today", share: loadShare(before), color: c.before },
    ...(after === undefined ? [] : [{ key: "After", share: loadShare(after), color: c.after }]),
  ];
  const top = Math.max(1.2, Math.ceil(loadShare(before) * 5 + 0.4) / 5);
  const step = top > 2.4 ? 0.5 : 0.25;
  const ticks = Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => i * step);
  const x = (h: number) => pad.left + (h / shiftHours) * (width - pad.left - pad.right);
  const y = (share: number) => height - pad.bottom - (share / top) * (height - pad.top - pad.bottom);

  // Keep the two end labels from sitting on top of each other.
  const ends = series.map((s) => y(s.share));
  if (ends.length === 2 && ends[1] - ends[0] < 34) {
    const middle = (ends[0] + ends[1]) / 2;
    ends[0] = middle - 17;
    ends[1] = middle + 17;
    const over = ends[1] + 8 - (height - pad.bottom);
    if (over > 0) ends.forEach((_, i) => (ends[i] -= over));
  }

  const crossing = crossesAt(before, shiftHours);
  // The label goes on the left, unless "Shift limit" is already using that room.
  const labelLeft = crossing !== null && x(crossing) - pad.left > 200;
  const marker = hover ?? hour ?? null;
  const hourStep = narrow && shiftHours > 5 ? 2 : 1;
  const hours = Array.from({ length: Math.floor(shiftHours / hourStep) + 1 }, (_, i) => i * hourStep);

  const track = (e: PointerEvent<SVGSVGElement>) => {
    const left = e.clientX - e.currentTarget.getBoundingClientRect().left;
    const h = ((left - pad.left) / (width - pad.left - pad.right)) * shiftHours;
    setHover(h < -0.2 || h > shiftHours + 0.2 ? null : Math.min(shiftHours, Math.max(0, h)));
  };

  return (
    <figure>
      <div ref={box} className="relative [contain:inline-size]">
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={`Back load over the shift. ${series.map((s) => `${s.key}: ${percent(s.share)} of the shift limit by the end`).join(". ")}.`}
          onPointerMove={track}
          onPointerLeave={() => setHover(null)}
          className="block touch-pan-y"
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? c.axis : c.grid} />
              <text x={pad.left - 8} y={y(t) + 4} textAnchor="end" fontSize="12" fill={c.dim} className="tabular-nums">
                {percent(t)}
              </text>
            </g>
          ))}
          {hours.map((h) => (
            <text key={h} x={x(h)} y={height - 10} textAnchor="middle" fontSize="12" fill={c.dim} className="tabular-nums">
              {clock(h)}
            </text>
          ))}

          <line x1={pad.left} x2={width - pad.right} y1={y(1)} y2={y(1)} stroke={c.text} strokeWidth="1.5" strokeDasharray="5 5" />
          <text x={pad.left + 8} y={y(1) - 8} fontSize="12.5" fontWeight="600" fill={c.text}>
            Shift limit
          </text>

          {series.map((s, i) => (
            <g key={s.key}>
              <path
                d={`M${x(0)} ${y(0)}L${x(shiftHours)} ${y(s.share)}V${y(0)}Z`}
                fill={s.color}
                opacity={dark ? 0.13 : 0.08}
              />
              <line x1={x(0)} y1={y(0)} x2={x(shiftHours)} y2={y(s.share)} stroke={s.color} strokeWidth="2.25" strokeLinecap="round" />
              <circle cx={x(shiftHours)} cy={y(s.share)} r="5" fill={s.color} stroke={c.surface} strokeWidth="2" />
              <text x={x(shiftHours) + 13} y={ends[i] + 1} fontSize="17" fontWeight="600" fontFamily="var(--font-display)" fill={c.text}>
                {percent(s.share)}
              </text>
              <text x={x(shiftHours) + 13} y={ends[i] + 16} fontSize="12" fill={c.dim}>
                {s.key}
              </text>
            </g>
          ))}

          {crossing !== null && (
            <g>
              <circle cx={x(crossing)} cy={y(1)} r="6.5" fill={c.surface} stroke={c.before} strokeWidth="2.25" />
              <text
                x={x(crossing) + (labelLeft ? -10 : 8)}
                y={y(1) + (labelLeft ? -8 : 20)}
                textAnchor={labelLeft ? "end" : "start"}
                fontSize="12.5"
                fill={c.text}
              >
                Past it at {clock(crossing)}
              </text>
            </g>
          )}

          {marker !== null && (
            <g pointerEvents="none">
              <line x1={x(marker)} x2={x(marker)} y1={pad.top} y2={y(0)} stroke={c.dim} />
              {series.map((s) => (
                <circle
                  key={s.key}
                  cx={x(marker)}
                  cy={y((s.share * marker) / shiftHours)}
                  r="4.5"
                  fill={s.color}
                  stroke={c.surface}
                  strokeWidth="2"
                />
              ))}
            </g>
          )}
        </svg>

        {hover !== null && (
          <div
            className="pointer-events-none absolute top-2 z-10 min-w-36 rounded-lg border border-rule bg-card px-3 py-2 text-[13px] text-text shadow-lg"
            style={hover < shiftHours / 2 ? { left: x(hover) + 12 } : { right: width - x(hover) + 12 }}
          >
            <p className="font-medium tabular-nums">
              {clock(hover)}
              <span className="font-normal text-text-dim"> · {number(Math.round(hover * liftsPerHour))} lifts</span>
            </p>
            {series.map((s) => (
              <p key={s.key} className="mt-1 flex items-center gap-2">
                <span className="size-2 rounded-full" style={{ background: s.color }} />
                {s.key}
                <b className="ml-auto font-semibold tabular-nums">{percent((s.share * hover) / shiftHours)}</b>
              </p>
            ))}
          </div>
        )}
      </div>
      <details className="mt-2 text-sm" style={{ color: c.dim }}>
        <summary className="w-fit underline-offset-4 hover:underline">Show as a table</summary>
        <table className="mt-3 w-full max-w-md text-left tabular-nums">
          <thead>
            <tr>
              <th className="py-1 font-medium">Time</th>
              <th className="font-medium">Lifts</th>
              {series.map((s) => (
                <th key={s.key} className="font-medium">
                  {s.key}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: Math.floor(shiftHours) + 1 }, (_, h) => (
              <tr key={h} className="border-t" style={{ borderColor: c.grid }}>
                <td className="py-1">{clock(h)}</td>
                <td>{number(Math.round(h * liftsPerHour))}</td>
                {series.map((s) => (
                  <td key={s.key}>{percent((s.share * h) / shiftHours)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
