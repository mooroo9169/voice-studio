export function formatNumber(value: number): string {
  return value.toLocaleString("en-US");
}

export function formatDate(ms: number): string {
  return new Date(ms).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatSpeed(speed: number): string {
  return `${speed.toFixed(1)}x`;
}

/** 63.2 as "01:03". */
export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const pad = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(total / 3600);
  const rest = `${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}`;
  return h > 0 ? `${h}:${rest}` : rest;
}

export const USE_CASE_LABELS: Record<string, string> = {
  narration: "Narration",
  conversational: "Conversational",
  characters: "Characters",
  social: "Social",
  advertising: "Advertising",
};
