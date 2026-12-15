"use client";

import { useMemo, useState, type PointerEvent } from "react";
import type { Candidate, Layout } from "@/contracts/types";
import { useWidth } from "@/hooks/useWidth";
import { index, number, percent } from "@/lib/format";
import { FIELDS, FIELD_TEXT, loadShare, sameLayout, withUnit } from "@/lib/station";
import { theme } from "./theme";

const c = theme.light;

/** Every layout the search tried: how much has to move against how much load is left. */
export function TradeoffChart({
  candidates,
  before,
  after,
  selected,
  tested,
  onSelect,
  height = 360,
}: {
  candidates: Candidate[];
  before: Layout;
  after: Layout;
  selected: Candidate | null;
  /** How many layouts were scored. Only some of them come back to be drawn. */
  tested: number;
  onSelect: (candidate: Candidate) => void;
  height?: number;
}) {
  const [box, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<Candidate | null>(null);
  const pad = { top: 16, right: 20, bottom: 46, left: 48 };

  const { shown, hidden, front, today, fix, top } = useMemo(() => {
    const today = candidates.find((p) => sameLayout(p.layout, before));
    const start = loadShare(today?.damage ?? Math.max(...candidates.map((p) => p.damage)));
    // Layouts far worse than today's would squash the part that matters.
    const top = Math.ceil(start * 1.25 * 5) / 5;
    const shown = candidates.filter((p) => loadShare(p.damage) <= top);
    return {
      today,
      top,
      shown,
      hidden: candidates.length - shown.length,
      front: shown.filter((p) => p.on_front).sort((a, b) => a.effort - b.effort || b.damage - a.damage),
      fix: candidates.find((p) => sameLayout(p.layout, after)),
    };
  }, [candidates, before, after]);

  const widest = Math.max(20, Math.ceil(Math.max(...shown.map((p) => p.effort)) / 20) * 20);
  const x = (effort: number) => pad.left + (effort / widest) * (width - pad.left - pad.right);
  const y = (p: number) => height - pad.bottom - (p / top) * (height - pad.top - pad.bottom);
  const px = (p: Candidate) => x(p.effort);
  const py = (p: Candidate) => y(loadShare(p.damage));
  const step = top > 2 ? 0.5 : top > 0.9 ? 0.25 : top > 0.3 ? 0.1 : 0.05;
  const ticks = Array.from({ length: Math.floor(top / step + 1e-6) + 1 }, (_, i) => i * step);

  const nearest = (e: PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    let best: Candidate | null = null;
    let gap = 26;
    for (const p of shown) {
      // The best layouts win a near tie, since they are the useful ones.
      const d = Math.hypot(px(p) - mx, py(p) - my) - (p.on_front ? 5 : 0);
      if (d < gap) {
        gap = d;
        best = p;
      }
    }
    return best;
  };

  const named = (p: Candidate | undefined, text: string, color: string) => {
    if (!p) return null;
    const right = px(p) > width - 150;
    const low = py(p) > height - pad.bottom - 34;
    return (
      <g pointerEvents="none">
        <circle cx={px(p)} cy={py(p)} r="7" fill={color} stroke={c.surface} strokeWidth="2.5" />
        <text
          x={px(p) + (right ? -12 : 12)}
          y={py(p) + (low ? -11 : 5)}
          textAnchor={right ? "end" : "start"}
          fontSize="13"
          fontWeight="600"
          fill={c.text}
          stroke={c.surface}
          strokeWidth="4"
          paintOrder="stroke"
        >
          {text}
        </text>
      </g>
    );
  };

  const tip = hover ?? null;
  return (
    <figure>
      <div ref={box} className="relative [contain:inline-size]">
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={`${candidates.length} layouts. Each one shows how much of the station has to move against the back load that is left. The table below lists the best ones.`}
          className="block touch-pan-y"
          style={{ cursor: hover ? "pointer" : "default" }}
          onPointerMove={(e) => setHover(nearest(e))}
          onPointerLeave={() => setHover(null)}
          onClick={(e) => {
            const p = nearest(e as unknown as PointerEvent<SVGSVGElement>);
            if (p) onSelect(p);
          }}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? c.axis : c.grid} />
              <text x={pad.left - 8} y={y(t) + 4} textAnchor="end" fontSize="12" fill={c.dim} className="tabular-nums">
                {percent(t)}
              </text>
            </g>
          ))}
          {width > 480 && (
            <text x={pad.left} y={height - 10} fontSize="12.5" fill={c.dim}>
              Change nothing
            </text>
          )}
          <text x={width - pad.right} y={height - 10} textAnchor="end" fontSize="12.5" fill={c.dim}>
            More of the station moves →
          </text>
          {top > 1 && (
            <g>
              <line x1={pad.left} x2={width - pad.right} y1={y(1)} y2={y(1)} stroke={c.text} strokeWidth="1.5" strokeDasharray="5 5" />
              <text x={width - pad.right} y={y(1) - 8} textAnchor="end" fontSize="12.5" fontWeight="600" fill={c.text}>
                Shift limit
              </text>
            </g>
          )}

          <g fill={c.mute} opacity="0.42">
            {shown.filter((p) => !p.on_front).map((p, i) => (
              <circle key={i} cx={px(p)} cy={py(p)} r="3" />
            ))}
          </g>
          <path
            d={front.map((p, i) => `${i ? "L" : "M"}${px(p)} ${py(p)}`).join("")}
            fill="none"
            stroke={c.after}
            strokeWidth="2.25"
            strokeLinejoin="round"
          />
          {named(today, "Today", c.before)}
          {named(fix, "Suggested", c.after)}
          {selected && (
            <circle cx={px(selected)} cy={py(selected)} r="8" fill="none" stroke={c.text} strokeWidth="2.25" />
          )}
          {tip && <circle cx={px(tip)} cy={py(tip)} r="6" fill={tip.on_front ? c.after : c.mute} stroke={c.text} strokeWidth="2" />}
        </svg>
        {tip && (
          <div
            className="pointer-events-none absolute z-10 w-52 rounded-lg border border-rule bg-card px-3 py-2.5 text-[13px] shadow-lg"
            style={{
              top: Math.min(Math.max(0, py(tip) - 60), height - 190),
              ...(px(tip) < width / 2 ? { left: px(tip) + 16 } : { right: width - px(tip) + 16 }),
            }}
          >
            <p className="font-medium">
              {percent(loadShare(tip.damage))} back load
              <span className="font-normal text-text-dim"> · index {index(tip.lifting_index)}</span>
            </p>
            <dl className="mt-1.5 space-y-0.5 text-text-dim">
              {FIELDS.map((f) => (
                <div key={f} className="flex justify-between">
                  <dt>{FIELD_TEXT[f].label}</dt>
                  <dd className="text-text tabular-nums">{withUnit(f, tip.layout[f])}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>

      <figcaption className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-text-dim">
        <span className="flex items-center gap-2">
          <span className="h-0.5 w-5 rounded bg-after" /> Best for the effort
        </span>
        <span className="flex items-center gap-2">
          <span className="size-2 rounded-full bg-[#a39c8c]" /> Other layouts tried
        </span>
        <span>
          Showing {number(shown.length)} of {number(tested)}
          {hidden > 0 && `. ${hidden} more are off the top of the chart.`}
        </span>
      </figcaption>

      <details className="mt-3 text-sm text-text-dim">
        <summary className="w-fit underline-offset-4 hover:underline">Show the best layouts as a table</summary>
        <div className="mt-3 max-h-72 overflow-auto rounded-lg border border-rule">
          <table className="w-full min-w-[560px] text-left tabular-nums">
            <thead className="sticky top-0 bg-paper">
              <tr>
                <th className="px-3 py-2 font-medium">Back load</th>
                <th className="font-medium">Index</th>
                {FIELDS.map((f) => (
                  <th key={f} className="font-medium">
                    {FIELD_TEXT[f].label}
                  </th>
                ))}
                <th className="px-3" />
              </tr>
            </thead>
            <tbody className="text-text">
              {front.map((p, i) => (
                <tr key={i} className="border-t border-rule">
                  <td className="px-3 py-1.5">{percent(loadShare(p.damage))}</td>
                  <td>{index(p.lifting_index)}</td>
                  {FIELDS.map((f) => (
                    <td key={f}>{withUnit(f, p.layout[f])}</td>
                  ))}
                  <td className="px-3 text-right">
                    <button type="button" className="underline underline-offset-4" onClick={() => onSelect(p)}>
                      See it
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
