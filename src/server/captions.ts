export interface TimedText {
  start: number;
  end: number;
  speaker: string | null;
  text: string;
}

/** 63.2 as "00:01:03,200". */
export function srtTime(seconds: number): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const pad = (n: number, width = 2) => String(n).padStart(width, "0");
  return `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor(ms / 60_000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
}

/** 63.2 as "01:03", or "1:01:03" past an hour. */
export function clockTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const pad = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(total / 3600);
  const rest = `${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}`;
  return h > 0 ? `${h}:${rest}` : rest;
}

export function toSrt(segments: TimedText[]): string {
  return segments
    .map((s, i) => {
      const text = s.speaker ? `${s.speaker}: ${s.text}` : s.text;
      return `${i + 1}\n${srtTime(s.start)} --> ${srtTime(s.end)}\n${text}\n`;
    })
    .join("\n");
}

export function toPlainText(title: string, segments: TimedText[]): string {
  const lines = segments.map((s) => {
    const who = s.speaker ? ` ${s.speaker}:` : "";
    return `[${clockTime(s.start)}]${who} ${s.text}`;
  });
  return `${title}\n\n${lines.join("\n")}\n`;
}
