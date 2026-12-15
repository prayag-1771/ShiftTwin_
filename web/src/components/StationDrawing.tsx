import type { Joint, Layout } from "@/contracts/types";
import { handsAt, poseAtEnd, type End } from "@/lib/station";

const SCALE = 100;
const LEFT = 0.98; // metres in front of the ankles, on the left of the drawing
const RIGHT = 0.6;

type P = [number, number];
const X = (m: number) => (LEFT - m) * SCALE;

/**
 * A side view of one end of the lift, drawn like a setting-out sketch. Used
 * where a page needs many stations, or where 3D is not available.
 */
export function StationDrawing({
  layout,
  statureCm,
  tone,
  end = "pick",
  dark = false,
  dimensions = true,
  top = 1.92,
  className,
}: {
  layout: Layout;
  statureCm: number;
  tone: "before" | "after";
  end?: End;
  dark?: boolean;
  dimensions?: boolean;
  /** Metres shown above the floor. Less of it makes a bent worker larger. */
  top?: number;
  className?: string;
}) {
  const Y = (m: number) => (top - m) * SCALE;
  const { height, distance } = handsAt(layout, end);
  const pose = poseAtEnd(layout, statureCm, end);
  const at = (j: Joint): P => [X(pose[j][0]), Y(pose[j][1])];
  const path = (...list: Joint[]) => "M" + list.map((j) => at(j).join(" ")).join("L");

  const accent = dark
    ? tone === "before" ? "var(--color-before-lit)" : "var(--color-after-lit)"
    : tone === "before" ? "var(--color-before)" : "var(--color-after)";
  const body = dark ? "#d9d2c2" : "#4a463b";
  const far = dark ? "#837c6c" : "#a09a8b";
  const line = dark ? "var(--color-ink-600)" : "#bdb7a8";
  const ink = dark ? "var(--color-bone)" : "var(--color-text)";

  const [px, py] = at("pelvis");
  const [nx, ny] = at("neck");
  const [hx, hy] = at("head");
  // The back bows away from the box as the worker bends
  const bend = Math.atan2(px - nx, py - ny);
  const bow = 2 + 11 * Math.sin(Math.max(0, Math.min(1.5, bend)));
  const mid: P = [
    (px + nx) / 2 + bow * Math.cos(bend) * 1.6,
    (py + ny) / 2 - bow * Math.sin(bend) * 1.6,
  ];
  const trunk = `M${px} ${py}Q${mid.join(" ")} ${nx} ${ny}`;
  const tilt = (Math.atan2(nx - hx, ny - hy) * -180) / Math.PI;

  const boxX = X(distance / 100);
  const boxY = Y(height / 100);
  const deck = boxY + 11;
  const floor = Y(0);
  const dimX = X(LEFT - 0.1);
  const label = { fontSize: 8.5, fontFamily: "var(--font-display)", fontWeight: 600, fill: ink };

  return (
    <svg
      viewBox={`0 0 ${(LEFT + RIGHT) * SCALE} ${(top + 0.2) * SCALE}`}
      className={className}
      role="img"
      aria-label={`Worker ${statureCm} cm tall, hands ${Math.round(height)} cm above the floor and ${Math.round(distance)} cm from the ankles`}
    >
      <line x1="0" x2={(LEFT + RIGHT) * SCALE} y1={floor} y2={floor} stroke={line} strokeWidth="1" />

      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <g stroke={far}>
          <path d={path("hip_r", "knee_r", "ankle_r")} strokeWidth="8.5" />
          <path d={path("shoulder_r", "elbow_r", "hand_r")} strokeWidth="5.5" />
        </g>

        {/* Stand and box */}
        <g stroke={line} strokeWidth="1.6">
          {floor - deck > 6 && (
            <path d={`M${boxX - 20} ${deck + 2}L${boxX + 8} ${floor - 2}M${boxX + 8} ${deck + 2}L${boxX - 20} ${floor - 2}`} />
          )}
          <path d={`M${boxX - 26} ${deck + 1}H${boxX + 13}`} strokeWidth="2.6" />
        </g>
        <rect x={boxX - 13} y={boxY - 11} width="26" height="22" rx="1.5" fill="#c99a5f" stroke="none" />
        <path d={`M${boxX - 5} ${boxY - 4}h10`} stroke="#6d4f27" strokeWidth="2.2" />

        <g stroke={body}>
          <path d={path("hip_l", "knee_l", "ankle_l")} strokeWidth="9" />
          <path d={`M${at("ankle_l")[0] + 2} ${floor - 2.6}h-17`} strokeWidth="5" />
          <path d={trunk} strokeWidth="17" />
          <path d={path("neck", "head")} strokeWidth="7" />
        </g>
        <path d={trunk} stroke={accent} strokeWidth="3.4" strokeDasharray="0.1 5" transform={`translate(${5.5 * Math.cos(bend)} ${-5.5 * Math.sin(bend)})`} />
        <path d={path("shoulder_l", "elbow_l", "hand_l")} stroke={dark ? "#f2ecdf" : "#38352c"} strokeWidth="6" />
      </g>

      <g transform={`translate(${hx} ${hy}) rotate(${tilt})`}>
        <ellipse rx="8.6" ry="10.4" fill={body} />
        <path d="M-10 -2.4A10 10.6 0 0 1 10 -2.4Z" fill={accent} />
        <rect x="-13.4" y="-3.6" width="24" height="2.4" rx="1.2" fill={accent} />
      </g>

      {dimensions && (
        <g stroke={accent} strokeWidth="1">
          <path d={`M${dimX} ${boxY}V${floor}M${dimX - 4} ${boxY}h8M${dimX - 4} ${floor}h8`} fill="none" />
          <path d={`M${boxX} ${floor + 8}H${X(0)}M${boxX} ${floor + 4}v8M${X(0)} ${floor + 4}v8`} fill="none" />
          <g stroke="none">
            <text {...label} x={dimX - 5} y={boxY - 6}>
              {Math.round(height)} cm
            </text>
            <text {...label} x={X(0) + 5} y={floor + 11}>
              {Math.round(distance)} cm
            </text>
          </g>
        </g>
      )}
    </svg>
  );
}
