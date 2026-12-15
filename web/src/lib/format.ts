export const percent = (share: number) => `${Math.round(share * 100)}%`;

/** A shift that starts at 08:00, because most people know what 15:30 feels like. */
export function clock(hours: number, start = 8): string {
  const minutes = Math.round((start + hours) * 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`;
}

export const number = (n: number) => n.toLocaleString("en-IN");

export const index = (li: number | null | undefined) => (li == null ? "n/a" : li.toFixed(2));
