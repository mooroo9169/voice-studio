import { describe, expect, it } from "vitest";
import { clockTime, srtTime, toPlainText, toSrt } from "@/server/captions";

const segments = [
  { start: 0, end: 3.2, speaker: null, text: "Welcome." },
  { start: 3.2, end: 3725.05, speaker: "Ana", text: "Thanks for having me." },
];

describe("captions", () => {
  it("formats SRT and clock times", () => {
    expect(srtTime(3725.05)).toBe("01:02:05,050");
    expect(clockTime(63.9)).toBe("01:03");
    expect(clockTime(3725)).toBe("1:02:05");
  });
  it("writes numbered SRT cues and timestamped text", () => {
    expect(toSrt(segments)).toBe(
      "1\n00:00:00,000 --> 00:00:03,200\nWelcome.\n\n2\n00:00:03,200 --> 01:02:05,050\nAna: Thanks for having me.\n",
    );
    expect(toPlainText("Interview", segments)).toBe("Interview\n\n[00:00] Welcome.\n[00:03] Ana: Thanks for having me.\n");
  });
});
