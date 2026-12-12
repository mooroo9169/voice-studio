import { defineEveryApp } from "@every-app/sdk";

export default defineEveryApp({
  id: "voice-studio",
  name: "Voice Studio",
  description:
    "Turn text into natural speech, narrate long scripts and transcribe recordings.",
  icon: "/icon.svg",
  resources: {
    d1: ["DB"],
    r2: ["audio"],
    ai: ["AI"],
  },
});
