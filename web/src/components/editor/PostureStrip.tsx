import type { PostureTime } from "@/contracts/types";

const LEVELS = [
  { key: "low_seconds", label: "Low risk", upTo: 3, color: "var(--color-after)" },
  { key: "medium_seconds", label: "Medium risk", upTo: 7, color: "var(--color-amber)" },
  { key: "high_seconds", label: "High risk", upTo: 15, color: "var(--color-before)" },
] as const;
const TALLEST = 12; // scores above this are drawn at full height
const [W, H] = [600, 56];

const secs = (n: number) => `${n < 10 ? n.toFixed(1) : Math.round(n)} s`;

/** How long someone spent in each kind of posture, and when. */
export function PostureStrip({ time, now }: { time: PostureTime; now?: number }) {
  const { samples } = time;
  const start = samples[0].seconds;
  const end = samples[samples.length - 1].seconds;
  const gaps = samples.slice(1).map((s, i) => s.seconds - samples[i].seconds);
  const step = gaps.length ? [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)] : 1;
  const x = (seconds: number) => ((seconds - start) / (end - start + step)) * W;
  const facts = [
    time.bent_seconds >= 0.5 && `The back was bent past 60° for ${secs(time.bent_seconds)}.`,
    time.arms_up_seconds >= 0.5 && `An arm was above the shoulder for ${secs(time.arms_up_seconds)}.`,
  ].filter((text) => text !== false);

  return (
    <div>
      <h4 className="font-sans text-[15px] font-medium tracking-normal">Time in each posture</h4>
      <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2">
        {LEVELS.map(({ key, label, color }) => (
          <div key={key} className="flex flex-col-reverse">
            <dt className="mt-1 flex items-center gap-1.5 text-xs text-text-dim">
              <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: color }} />
              {label}
            </dt>
            <dd className="font-display text-2xl leading-none font-semibold tabular-nums">{secs(time[key])}</dd>
          </div>
        ))}
      </dl>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label="Posture risk through the clip. Taller bars are harder on the body."
        className="mt-4 h-14 w-full border-b border-rule"
      >
        {samples.map(({ seconds, score }) => {
          const tall = (Math.min(TALLEST, score) / TALLEST) * H;
          return (
            <rect
              key={seconds}
              x={x(seconds)}
              y={H - tall}
              width={Math.max(1, (step / (end - start + step)) * W - 1)}
              height={tall}
              fill={LEVELS.find((level) => score <= level.upTo)!.color}
            >
              <title>{`${secs(seconds)}: score ${score}`}</title>
            </rect>
          );
        })}
        {now !== undefined && now >= start && now <= end + step && (
          <line x1={x(now)} x2={x(now)} y1={0} y2={H} stroke="var(--color-text)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        )}
      </svg>
      <div className="mt-1 flex justify-between text-xs text-text-dim tabular-nums">
        <span>{secs(start)}</span>
        <span>{secs(end)}</span>
      </div>
      <p className="mt-3 text-sm text-text-dim">
        {facts.join(" ")} Scored with REBA from posture alone, without the weight of the load. Moments
        we couldn&apos;t see clearly are left out.
      </p>
    </div>
  );
}
