import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Method",
  description: "The equations behind ShiftTwin, what they cover and where they stop.",
};

const SOURCES = [
  {
    text: "Waters TR, Putz-Anderson V, Garg A. Applications Manual for the Revised NIOSH Lifting Equation. NIOSH publication 94-110, 1994.",
    href: "https://www.cdc.gov/niosh/docs/94-110/",
  },
  {
    text: "Hignett S, McAtamney L. Rapid Entire Body Assessment (REBA). Applied Ergonomics 31, 2000.",
    href: "https://doi.org/10.1016/S0003-6870(99)00039-3",
  },
  {
    text: "Gallagher S, Sesek RF, Schall MC, Huangfu R. Development and validation of an easy-to-use risk assessment tool for cumulative low back loading: The Lifting Fatigue Failure Tool (LiFFT). Applied Ergonomics 63, 2017.",
    href: "https://doi.org/10.1016/j.apergo.2017.04.016",
  },
  {
    text: "Zelik KE, Nurse CA, Schall MC, Sesek RF, Marino MC, Gallagher S. An ergonomic assessment tool for evaluating the effect of back exoskeletons on injury risk. Applied Ergonomics 99, 2022.",
    href: "https://doi.org/10.1016/j.apergo.2021.103619",
  },
  {
    text: "Drillis R, Contini R. Body Segment Parameters. New York University, 1966.",
  },
];

function Equation({ children }: { children: ReactNode }) {
  return (
    <p className="my-5 overflow-x-auto rounded-lg border border-rule bg-card px-5 py-4 font-display text-lg whitespace-nowrap">
      {children}
    </p>
  );
}

function Block({ title, tag, children }: { title: string; tag?: string; children: ReactNode }) {
  return (
    <section className="grid gap-3 border-t border-rule py-10 lg:grid-cols-[17rem_1fr] lg:gap-12">
      <div>
        <h2 className="text-2xl font-semibold">{title}</h2>
        {tag && <p className="mt-1 text-text-dim">{tag}</p>}
      </div>
      <div className="max-w-2xl min-w-0 space-y-4 text-[17px] leading-relaxed">{children}</div>
    </section>
  );
}

export default function Method() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
      <h1 className="max-w-3xl text-4xl leading-[1.05] font-semibold sm:text-6xl">
        How the scores work, and where they stop
      </h1>
      <p className="mt-6 mb-12 max-w-2xl text-lg text-text-dim">
        ShiftTwin uses three published scoring methods. We didn&apos;t invent any of them. What is
        new is running them over a whole shift, for several body sizes, on thousands of layouts.
      </p>

      <Block title="One lift" tag="NIOSH lifting equation">
        <p>
          Start with 23 kg, the most the equation ever allows. Multiply it by six numbers between 0
          and 1, one for each thing that makes the lift harder. The result is the recommended weight.
        </p>
        <Equation>RWL = 23 × HM × VM × DM × AM × FM × CM</Equation>
        <p>
          They stand for reach, height, travel, twist, rate and grip. The lifting index is the real
          load divided by this weight, and above 1.0 the risk goes up.
        </p>
        <p className="text-text-dim">
          It covers two-handed lifts by someone standing up. It doesn&apos;t cover one-handed lifts,
          lifts while seated or kneeling, or loads that shift about. If a lift is outside what it
          covers, we say so and treat it as unsafe.
        </p>
      </Block>

      <Block title="One posture" tag="REBA">
        <p>
          REBA scores the position of the neck, trunk, legs and arms, then adds points for load, grip
          and repetition. It runs from 1 to 15. From 8 it means high risk, and from 11 very high.
        </p>
        <p className="text-text-dim">
          It looks at a single moment. Two jobs with the same worst posture get the same score, even
          if one happens ten times as often.
        </p>
      </Block>

      <Block title="One shift" tag="LiFFT">
        <p>
          This is the one that keeps count. It treats the lower back like any material that is loaded
          again and again: each lift uses up a little, and heavier lifts use up far more.
        </p>
        <Equation>
          Damage = lifts ÷ 902,416 × e<sup>0.038 × M + 0.32</sup>
        </Equation>
        <p>
          M is the turning force at the base of the spine, in newton metres. It comes from the load
          and how far it is from the back. A second equation turns the damage into a chance that the
          job would be classed as high-risk.
        </p>
        <Equation>
          Risk = e<sup>Y</sup> ÷ (1 + e<sup>Y</sup>), where Y = 1.72 + 1.03 × log₁₀(Damage)
        </Equation>
        <p>
          The <b>shift limit</b> on this site is the damage where that chance reaches 50%. We chose
          that line because it&apos;s where the odds tip. It is not a medical threshold or a legal one.
        </p>
      </Block>

      <Block title="The search">
        <p>
          A layout is five numbers: how high and how far away you pick, how high and how far away you
          place, and how much you twist. The search tries thousands of sets inside the limits you
          give it. It keeps the ones where nothing else is both easier on the back and less work to
          build.
        </p>
        <p>
          Each layout is scored for every body size you enter and judged by whoever has it worst.
          Otherwise a bench could look good on average and still hurt the shortest person on the line.
        </p>
      </Block>

      <Block title="Where it stops">
        <ul className="list-disc space-y-3 pl-5">
          <li>
            The risk is about the job. It came from studies of groups of workers, and it is not
            anyone&apos;s chance of getting hurt.
          </li>
          <li>It covers the lower back. It says little about shoulders, wrists or knees.</li>
          <li>
            The body in the twin has average proportions for its height. Pregnancy, injury and
            disability all change what is safe, and it doesn&apos;t know about them.
          </li>
          <li>
            CCTV looks down from high up. That makes every measurement less certain, and twist most of
            all, so check the numbers with a tape measure.
          </li>
          <li>The change between two layouts means more than either score alone.</li>
        </ul>
      </Block>

      <Block title="Sources">
        <ol className="list-decimal space-y-3 pl-5 text-base">
          {SOURCES.map(({ text, href }) => (
            <li key={text}>
              {href ? (
                <a href={href} className="underline decoration-rule underline-offset-4 hover:decoration-text">
                  {text}
                </a>
              ) : (
                text
              )}
            </li>
          ))}
        </ol>
      </Block>
    </div>
  );
}
