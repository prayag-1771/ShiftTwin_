"use client";

import { motion } from "framer-motion";
import { useId } from "react";
import { cn } from "@/lib/cn";

interface Option<T extends string> {
  value: T;
  label: string;
  /** A coloured dot, for options that match a colour used in the charts. */
  dot?: string;
}

/** One choice out of a few. The highlight slides to the chosen one. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  dark = false,
  className,
}: {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  dark?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        "inline-flex rounded-full border p-1",
        dark ? "border-ink-600 bg-ink-950/70 backdrop-blur" : "border-rule bg-paper",
        className,
      )}
    >
      {options.map((option) => {
        const on = option.value === value;
        return (
          <label
            key={option.value}
            className={cn(
              "relative flex h-9 cursor-pointer items-center justify-center gap-2 rounded-full px-4 text-sm font-medium transition-colors",
              "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-before-lit",
              dark
                ? on ? "text-ink-950" : "text-bone-dim hover:text-bone"
                : on ? "text-text" : "text-text-dim hover:text-text",
            )}
          >
            <input
              type="radio"
              name={id}
              checked={on}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            {on && (
              <motion.span
                layoutId={id}
                className={cn("absolute inset-0 rounded-full", dark ? "bg-bone" : "bg-card shadow-sm ring-1 ring-rule")}
                transition={{ type: "spring", stiffness: 380, damping: 34 }}
              />
            )}
            {option.dot && (
              <span className="relative size-2 rounded-full" style={{ background: option.dot }} />
            )}
            <span className="relative">{option.label}</span>
          </label>
        );
      })}
    </div>
  );
}
