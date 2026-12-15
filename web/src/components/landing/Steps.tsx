import type { ReactNode } from "react";
import { StationDrawing } from "@/components/StationDrawing";
import type { Joint } from "@/contracts/types";
import { samples } from "@/lib/api";
import { poseAtEnd } from "@/lib/station";

const result = samples[0].result!;
const before = result.before.layout;
const after = result.after.layout;
const HEIGHT = 164;
/** Metres of the drawing above the floor, enough for a bent worker. */
const TOP = 1.32;

const LINKS: [Joint, Joint][] = [
  ["head", "neck"],
  ["neck", "pelvis"],
  ["neck", "elbow_l"],
  ["elbow_l", "hand_l"],
  ["pelvis", "knee_l"],
  ["knee_l", "ankle_l"],
];
const DOTS: Joint[] = ["neck", "elbow_l", "wrist_l", "pelvis", "knee_l", "ankle_l"];

/** The joints the camera finds, posed like the worker in the other drawings. */
function Joints() {
  const pose = poseAtEnd(before, HEIGHT);
  const at = (j: Joint) => [(0.98 - pose[j][0]) * 100, (TOP - pose[j][1]) * 100];
  const [hx, hy] = at("head");
  return (
    <svg viewBox="0 0 158 152" className="h-full" role="img" aria-label="The joints found on the worker">
      <line x1="0" x2="158" y1={TOP * 100} y2={TOP * 100} stroke="#bdb7a8" />
      <g stroke="var(--color-text)" strokeWidth="2" strokeLinecap="round">
        {LINKS.map(([a, b]) => (
          <line key={a + b} x1={at(a)[0]} y1={at(a)[1]} x2={at(b)[0]} y2={at(b)[1]} />
        ))}
      </g>
      <g fill="var(--color-card)" stroke="var(--color-before)" strokeWidth="2.2">
        <circle cx={hx} cy={hy} r="9" />
        {DOTS.map((j) => (
          <circle key={j} cx={at(j)[0]} cy={at(j)[1]} r="3.8" />
        ))}
      </g>
    </svg>
  );
}

/** The same lift again and again, fading into the past. */
function Repeats() {
  return (
    <div className="relative h-full w-full">
      {[0.12, 0.24, 0.42, 1].map((opacity, i) => (
        <div
          key={opacity}
          className="absolute inset-y-0 left-1/2 w-max"
          style={{ opacity, transform: `translateX(calc(-50% + ${(1.5 - i) * 24}px))` }}
        >
          <StationDrawing
            layout={before}
            statureCm={HEIGHT}
            tone="before"
            dimensions={false}
            top={TOP}
            className="h-full"
          />
        </div>
      ))}
    </div>
  );
}

const STEPS: { title: string; text: string; art: ReactNode }[] = [
  {
    title: "Pick one lift",
    text: "Take a short clip from a CCTV camera that can see the station. No suit, no sensors, no new cameras.",
    art: (
      <div className="relative h-full rounded-xl border-[5px] border-text bg-paper px-1">
        <StationDrawing
          layout={before}
          statureCm={HEIGHT}
          tone="before"
          dimensions={false}
          top={TOP}
          className="h-full"
        />
        <span className="absolute top-2 left-2 size-2.5 rounded-full bg-before" />
      </div>
    ),
  },
  {
    title: "Measure it",
    text: "ShiftTwin finds the joints and works out heights, reach and twist. You type in the load and the rate, because a short clip doesn't show those.",
    art: <Joints />,
  },
  {
    title: "Repeat the shift",
    text: "The twin does that lift hundreds of times, for shorter and taller workers, and adds up what reaches the lower back.",
    art: <Repeats />,
  },
  {
    title: "Rearrange the station",
    text: "It tries thousands of layouts inside the limits you set and shows the smallest move that helps most.",
    art: <StationDrawing layout={after} statureCm={HEIGHT} tone="after" className="h-full" />,
  },
];

export function Steps() {
  return (
    <ol className="grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
      {STEPS.map((step, i) => (
        <li key={step.title}>
          <div className="flex h-60 justify-center overflow-hidden rounded-card border border-rule bg-card px-3 py-5">
            {step.art}
          </div>
          <h3 className="mt-5 text-xl font-semibold">
            <span className="text-text-dim">{i + 1}.</span> {step.title}
          </h3>
          <p className="mt-2 text-[15px] text-text-dim">{step.text}</p>
        </li>
      ))}
    </ol>
  );
}
