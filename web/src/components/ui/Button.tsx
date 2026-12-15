import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

const base =
  "inline-flex items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap " +
  "transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.98] " +
  "disabled:opacity-50 disabled:pointer-events-none";

const looks = {
  solid: "bg-text text-bone hover:bg-ink-700",
  accent: "bg-before-lit text-ink-950 hover:bg-[#f07b4d]",
  outline: "border border-rule bg-card text-text hover:border-text-dim",
  ghost: "border border-ink-600 text-bone hover:border-bone-dim hover:bg-white/5",
};
const sizes = { md: "h-11 px-5 text-[15px]", sm: "h-9 px-4 text-sm" };

interface Look {
  look?: keyof typeof looks;
  size?: keyof typeof sizes;
  children: ReactNode;
}

export function Button({
  look = "solid",
  size = "md",
  className,
  ...rest
}: Look & ComponentProps<"button">) {
  return <button type="button" className={cn(base, looks[look], sizes[size], className)} {...rest} />;
}

export function ButtonLink({
  look = "solid",
  size = "md",
  className,
  ...rest
}: Look & ComponentProps<typeof Link>) {
  return <Link className={cn(base, looks[look], sizes[size], className)} {...rest} />;
}
