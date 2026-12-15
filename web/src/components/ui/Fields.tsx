"use client";

import { useId, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/cn";

const box =
  "h-11 w-full rounded-lg border border-rule bg-card px-3 text-[15px] outline-none transition-colors " +
  "placeholder:text-text-dim/70 focus:border-text-dim focus-visible:outline-2 focus-visible:outline-before";

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  maxLength = 80,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  maxLength?: number;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        className={box}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

export function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  unit,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  unit: string;
}) {
  const id = useId();
  const bad = !Number.isFinite(value) || value < min || value > max;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          className={cn(box, "pr-20 tabular-nums", bad && "border-before")}
          value={Number.isFinite(value) ? value : ""}
          min={min}
          max={max}
          step={step}
          aria-invalid={bad}
          aria-describedby={bad ? `${id}-bad` : undefined}
          onChange={(e) => onChange(e.target.value === "" ? NaN : Number(e.target.value))}
        />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-text-dim">
          {unit}
        </span>
      </div>
      {bad && (
        <p id={`${id}-bad`} className="mt-1 text-sm text-before">
          Between {min} and {max}
        </p>
      )}
    </div>
  );
}

export function SliderField({
  label,
  help,
  value,
  onChange,
  min,
  max,
  shown,
  color = "var(--color-text)",
  children,
}: {
  label: string;
  help?: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  shown: string;
  color?: string;
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
          {help && <span className="ml-2 font-normal text-text-dim">{help}</span>}
        </label>
        <output htmlFor={id} className="font-display text-lg font-medium tabular-nums">
          {shown}
        </output>
      </div>
      <input
        id={id}
        type="range"
        className="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={
          {
            "--fill": `${((value - min) / (max - min)) * 100}%`,
            "--range-fill": color,
            "--range-track": "var(--color-rule)",
            "--range-ring": "var(--color-card)",
            "--range-thumb": color,
          } as CSSProperties
        }
      />
      {children}
    </div>
  );
}
