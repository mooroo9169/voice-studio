import { expect } from "/home/user/oss-new/control/runtime/index.mjs";

/** Opens a select by its test id and picks the option whose name starts with `label`. */
export async function pick(page, testId, label) {
  await page.getByTestId(testId).click();
  const option = page.getByRole("option", { name: new RegExp(`^${escape(label)}`) }).first();
  await expect(option).toBeVisible();
  await option.click();
  await expect(page.getByRole("listbox")).toHaveCount(0);
}

export function escape(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Reads the member's usage through the app's own JSON route. */
export async function usage(runtime, role) {
  const response = await runtime.fetch("/api/usage", { role });
  expect(response.status).toBe(200);
  return response.json();
}

/** Waits for the speech generator page to be ready. */
export async function openGenerator(page, query = "") {
  await page.goto(`/${query}`);
  await expect(page.getByRole("heading", { level: 1, name: "Text to speech" })).toBeVisible();
  await expect(page.getByTestId("generate")).toBeEnabled();
}

/** Generates speech on the open generator page and returns the generation id. */
export async function generate(page, { text, voice, speed }) {
  await page.getByTestId("tts-text").fill(text);
  if (voice) await pick(page, "voice-select", voice);
  if (speed) await pick(page, "speed-select", speed);
  await page.getByTestId("generate").click();
  const download = page.getByTestId("result-download");
  await expect(download).toBeVisible({ timeout: 20000 });
  const href = await download.getAttribute("href");
  const id = /\/api\/audio\/gen\/([^/?]+)/.exec(href)?.[1];
  expect(id).toBeTruthy();
  return id;
}
