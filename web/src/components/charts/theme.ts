/** Text never takes a series colour. A mark beside it carries that instead. */
export const theme = {
  light: {
    before: "var(--color-before)",
    after: "var(--color-after)",
    text: "var(--color-text)",
    dim: "var(--color-text-dim)",
    grid: "#e6e2d7",
    axis: "#bdb7a8",
    surface: "var(--color-card)",
    mute: "#a39c8c",
  },
  dark: {
    before: "var(--color-before-lit)",
    after: "var(--color-after-lit)",
    text: "var(--color-bone)",
    dim: "var(--color-bone-dim)",
    grid: "#2b281f",
    axis: "#57513f",
    surface: "var(--color-ink-900)",
    mute: "#7d7666",
  },
};

export type Theme = (typeof theme)["light"];
