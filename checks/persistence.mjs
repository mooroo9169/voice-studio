// Persistence: what members save survives a restart of the Workers.
import { startRuntime, expect } from "/home/user/oss-new/control/runtime/index.mjs";
import { fakeAi, sampleWav } from "./fake-ai.mjs";
import { generate, openGenerator, pick, usage } from "./helpers.mjs";

const runtime = await startRuntime(fakeAi);
try {
  let page = await (await runtime.context("owner")).newPage();
  const text = "Tonight's forecast: clear skies and a light breeze from the west.";
  await openGenerator(page);
  const genId = await generate(page, { text, voice: "Luna", speed: "0.8x" });
  await page.goto("/voices");
  const favouriteId = await page.getByTestId("voice-card").nth(2).getAttribute("data-voice-id");
  await page.getByTestId("voice-card").nth(2).getByTestId("favorite-toggle").click();
  await expect(page.locator(`[data-voice-id="${favouriteId}"] [data-testid="favorite-toggle"]`)).toHaveAttribute("aria-pressed", "true");
  await page.goto("/transcripts");
  await page.getByTestId("transcript-title").fill("Customer interview");
  await page.getByTestId("transcript-file").setInputFiles({ name: "interview.wav", mimeType: "audio/wav", buffer: sampleWav(1) });
  await page.getByTestId("transcript-upload").click();
  await expect(page.getByTestId("transcript-status")).toHaveText("Done", { timeout: 20000 });
  const transcriptId = /\/transcripts\/([^/?]+)/.exec(page.url())[1];
  await page.goto("/projects");
  await page.getByTestId("project-title").fill("Field guide to garden birds");
  await pick(page, "project-voice", "Helena");
  await page.getByTestId("project-create").click();
  await expect(page.getByRole("heading", { level: 1, name: "Field guide to garden birds" })).toBeVisible();
  const projectId = /\/projects\/([^/?]+)/.exec(page.url())[1];
  await page.getByTestId("new-paragraph").fill("The robin sings even in the depths of winter.");
  await page.getByTestId("add-paragraph").click();
  await page.getByTestId("project-generate").click();
  await expect(page.getByTestId("paragraph-state")).toHaveText("Rendered", { timeout: 20000 });
  await page.goto("/usage");
  await page.getByTestId("default-allowance").fill("75000");
  await page.getByTestId("default-save").click();
  await expect(page.getByTestId("usage-summary")).toContainText("75,000");
  const usedBefore = (await usage(runtime, "owner")).used;
  expect(usedBefore).toBeGreaterThan(0);

  await runtime.restart();

  page = await (await runtime.context("owner")).newPage();
  await page.goto("/history");
  await expect(page.getByTestId("history-row")).toHaveCount(1);
  await expect(page.getByTestId("history-row").first()).toContainText("Tonight's forecast");
  await expect(page.getByTestId("history-row").first()).toContainText("Luna");
  const audio = await runtime.fetch(`/api/audio/gen/${genId}`, { role: "owner" });
  expect(audio.status).toBe(200);
  expect((await audio.arrayBuffer()).byteLength).toBeGreaterThan(100);
  await page.goto("/voices");
  await expect(page.getByTestId("voice-card").first()).toHaveAttribute("data-voice-id", favouriteId);
  await page.goto(`/transcripts/${transcriptId}`);
  await expect(page.getByRole("heading", { level: 1, name: "Customer interview" })).toBeVisible();
  await expect(page.getByTestId("segment")).toHaveCount(3);
  await page.goto(`/projects/${projectId}`);
  await expect(page.getByTestId("paragraph-state")).toHaveText("Rendered");
  expect((await runtime.fetch(`/api/projects/${projectId}/audio`, { role: "owner" })).status).toBe(200);
  const after = await usage(runtime, "owner");
  expect(after.used).toBe(usedBefore);
  expect(after.allowance).toBe(75000);
  console.log("persistence: ok");
} finally {
  await runtime.close();
}
