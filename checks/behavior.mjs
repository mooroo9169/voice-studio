// Behavior: every retained feature's main path, through the packaged release.
import { startRuntime, expect } from "/home/user/oss-new/control/runtime/index.mjs";
import { fakeAi, sampleWav } from "./fake-ai.mjs";
import { generate, openGenerator, pick, usage } from "./helpers.mjs";

const runtime = await startRuntime(fakeAi);
try {
  await runtime.assertPrivateAccess(["/", "/voices", "/history", "/transcripts", "/projects", "/usage", "/api/usage"]);
  const owner = await (await runtime.context("owner")).newPage();
  const member = await (await runtime.context("member")).newPage();

  // F001 Voice catalogue: browse, filter, sample, favourite.
  await owner.goto("/voices");
  await expect(owner.getByRole("heading", { level: 1, name: "Voices" })).toBeVisible();
  await runtime.assertBackLink(owner);
  const cards = owner.getByTestId("voice-card");
  const total = await cards.count();
  expect(total).toBeGreaterThanOrEqual(12);
  await pick(owner, "voice-language", "Spanish");
  await expect(cards.first()).toContainText("Spanish");
  const spanish = await cards.count();
  expect(spanish).toBeLessThan(total);
  for (const text of await cards.allInnerTexts()) expect(text).toContain("Spanish");
  await pick(owner, "voice-language", "All languages");
  await pick(owner, "voice-tag", "Advertising");
  for (const text of await cards.allInnerTexts()) expect(text).toContain("Advertising");
  await pick(owner, "voice-tag", "All uses");
  await expect(cards).toHaveCount(total);
  // A sample plays from the app's own audio route.
  const sample = await runtime.fetch(`/api/audio/voice/${await cards.nth(3).getAttribute("data-voice-id")}`, { role: "member" });
  expect(sample.status).toBe(200);
  expect(sample.headers.get("content-type")).toContain("audio/mpeg");
  expect((await sample.arrayBuffer()).byteLength).toBeGreaterThan(200);
  expect((await runtime.fetch("/api/audio/voice/no-such-voice", { role: "member" })).status).toBe(404);
  await cards.nth(3).getByTestId("voice-play").click();
  await expect(cards.nth(3).getByTestId("voice-sample")).toHaveAttribute("src", /\/api\/audio\/voice\//);
  // Favourites come first and under their own filter, per member.
  const favouriteId = await cards.nth(5).getAttribute("data-voice-id");
  await cards.nth(5).getByTestId("favorite-toggle").click();
  await expect(owner.locator(`[data-voice-id="${favouriteId}"] [data-testid="favorite-toggle"]`)).toHaveAttribute("aria-pressed", "true");
  await owner.reload();
  await expect(cards.first()).toHaveAttribute("data-voice-id", favouriteId);
  await pick(owner, "voice-tag", "Favourites");
  await expect(cards).toHaveCount(1);
  await member.goto("/voices");
  await pick(member, "voice-tag", "Favourites");
  await expect(member.getByTestId("voice-card")).toHaveCount(0);
  await expect(member.getByText("No favourite voices yet")).toBeVisible();

  // F002 Text to speech: refusals first, none counted.
  await openGenerator(owner);
  const before = await usage(runtime, "owner");
  await owner.getByTestId("tts-text").fill("");
  await owner.getByTestId("generate").click();
  await expect(owner.getByTestId("tts-error")).toContainText("Enter some text");
  await owner.getByTestId("tts-text").fill("a".repeat(5001));
  await expect(owner.getByTestId("char-count")).toContainText("5,001 / 5,000");
  await owner.getByTestId("generate").click();
  await expect(owner.getByTestId("tts-error")).toContainText("5,000");
  await owner.getByTestId("tts-text").fill("Our servers are back. [[model-down]]");
  await owner.getByTestId("generate").click();
  await expect(owner.getByTestId("tts-error")).toContainText("couldn't generate");
  await expect(owner.getByTestId("result-audio")).toHaveCount(0);
  expect((await usage(runtime, "owner")).used).toBe(before.used);

  // A real generation plays, downloads as MP3 and counts.
  const greeting = "Welcome back to the studio. This week we are recording the opening scene.";
  const firstId = await generate(owner, { text: greeting, voice: "Orion", speed: "1.1x" });
  await expect(owner.getByTestId("result-audio")).toHaveAttribute("src", new RegExp(`/api/audio/gen/${firstId}`));
  const mp3 = await runtime.fetch(`/api/audio/gen/${firstId}?download=1`, { role: "owner" });
  expect(mp3.status).toBe(200);
  expect(mp3.headers.get("content-type")).toContain("audio/mpeg");
  expect(mp3.headers.get("content-disposition")).toContain(".mp3");
  const bytes = new Uint8Array(await mp3.arrayBuffer());
  expect(bytes[0] === 0xff || (bytes[0] === 0x49 && bytes[1] === 0x44)).toBe(true);
  expect((await usage(runtime, "owner")).used).toBe(before.used + greeting.length);
  await expect(owner.getByTestId("usage-summary")).toContainText(`${(before.used + greeting.length).toLocaleString("en-US")}`);

  // The monthly allowance refuses a request over it, visibly, without counting.
  await owner.goto("/usage");
  await expect(owner.getByRole("heading", { level: 1, name: "Usage" })).toBeVisible();
  await member.goto("/");
  await expect(member.getByTestId("generate")).toBeEnabled();
  await owner.reload();
  const memberRow = owner.getByTestId("usage-row").filter({ hasText: "member@example.test" });
  await expect(memberRow).toHaveCount(1);
  await memberRow.getByTestId("override-input").fill("60");
  await memberRow.getByTestId("override-save").click();
  await expect(memberRow).toContainText("60");
  await member.reload();
  await member.getByTestId("tts-text").fill("This announcement is far too long for the small allowance an admin gave this member.");
  await member.getByTestId("generate").click();
  await expect(member.getByTestId("tts-error")).toContainText("allowance");
  expect((await usage(runtime, "member")).used).toBe(0);
  expect((await usage(runtime, "member")).allowance).toBe(60);

  // F006 Usage: admin default and override, member sees own figures only.
  await owner.goto("/usage");
  await owner.getByTestId("default-allowance").fill("250000");
  await owner.getByTestId("default-save").click();
  await expect(owner.getByTestId("default-allowance")).toHaveValue("250000");
  await memberRow.getByTestId("override-input").fill("");
  await memberRow.getByTestId("override-save").click();
  expect((await usage(runtime, "member")).allowance).toBe(250000);
  const admin = await runtime.fetch("/api/admin/usage", { role: "owner" });
  expect(admin.status).toBe(200);
  const report = await admin.json();
  expect(report.members.some((m) => m.used === before.used + greeting.length)).toBe(true);
  await member.goto("/usage");
  await expect(member.getByTestId("usage-summary")).toContainText("250,000");
  await expect(member.getByTestId("usage-row")).toHaveCount(0);
  await expect(member.getByTestId("default-allowance")).toHaveCount(0);

  // F003 History: list, search, sort, page, reuse, delete.
  await openGenerator(owner);
  const lines = [
    "Chapter two opens on a quiet harbour at dawn.",
    "Thanks for calling the clinic. Press one to book an appointment.",
    "Fresh roasted coffee, delivered every Monday. Order before Sunday night.",
    "The dragon lowered its head and spoke in a voice like rolling thunder.",
    "Quick tip: hold the shutter halfway to lock focus before you shoot.",
    "Chapter three follows the fishing boats out past the lighthouse.",
    "Welcome to the onboarding course. Lesson one covers the dashboard.",
    "Our spring sale ends Friday. Every jacket is twenty percent off.",
    "She opened the letter slowly, afraid of what it might say.",
    "Reminder: the library closes early on public holidays.",
    "Chapter four ends with a storm rolling in over the bay.",
  ];
  for (const line of lines) await generate(owner, { text: line });
  await owner.goto("/history");
  await expect(owner.getByRole("heading", { level: 1, name: "History" })).toBeVisible();
  const rows = owner.getByTestId("history-row");
  await expect(rows).toHaveCount(10);
  await expect(rows.first()).toContainText("Chapter four ends");
  await owner.getByRole("button", { name: "Next page" }).click();
  await expect(rows).toHaveCount(2);
  await expect(rows.last()).toContainText("Welcome back to the studio");
  await owner.getByTestId("history-search").fill("chapter");
  await expect(rows).toHaveCount(3);
  await pick(owner, "history-sort", "Oldest");
  await expect(rows.first()).toContainText("Chapter two opens");
  await expect(rows.first()).toContainText(String(lines[0].length));
  await owner.getByTestId("history-search").fill("studio");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Orion");
  await expect(rows.first().getByTestId("history-download")).toHaveAttribute("href", `/api/audio/gen/${firstId}?download=1`);
  await rows.first().getByTestId("history-play").click();
  await expect(owner.getByTestId("history-player")).toHaveAttribute("src", new RegExp(firstId));
  await rows.first().getByTestId("history-reuse").click();
  await expect(owner.getByTestId("tts-text")).toHaveValue(greeting);
  await expect(owner.getByTestId("voice-select")).toContainText("Orion");
  await expect(owner.getByTestId("speed-select")).toContainText("1.1x");
  await owner.goto("/history");
  await owner.getByTestId("history-search").fill("library");
  await expect(rows).toHaveCount(1);
  const libraryHref = await rows.first().getByTestId("history-download").getAttribute("href");
  await rows.first().getByTestId("history-delete").click();
  await owner.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(rows).toHaveCount(0);
  expect((await runtime.fetch(libraryHref, { role: "owner" })).status).toBe(404);
  await member.goto("/history");
  await expect(member.getByTestId("history-row")).toHaveCount(0);

  // F004 Transcripts: upload, segments, edit, rename, export, delete.
  await owner.goto("/transcripts");
  await expect(owner.getByRole("heading", { level: 1, name: "Transcripts" })).toBeVisible();
  await owner.getByTestId("transcript-title").fill("Weekly product sync");
  await owner.getByTestId("transcript-file").setInputFiles({ name: "sync.wav", mimeType: "audio/wav", buffer: sampleWav(2) });
  await owner.getByTestId("transcript-upload").click();
  await expect(owner.getByRole("heading", { level: 1, name: "Weekly product sync" })).toBeVisible({ timeout: 15000 });
  await expect(owner.getByTestId("transcript-status")).toHaveText("Done", { timeout: 20000 });
  const segments = owner.getByTestId("segment");
  await expect(segments).toHaveCount(3);
  await expect(segments.nth(1)).toContainText("00:03");
  await expect(segments.nth(1).getByRole("textbox")).toHaveValue("Today we review the launch checklist.");
  await segments.nth(1).getByRole("textbox").fill("Today we review the launch checklist together.");
  await segments.nth(1).getByTestId("segment-save").click();
  await expect(segments.nth(1).getByTestId("segment-save")).toHaveCount(0);
  await owner.getByTestId("transcript-rename").click();
  await owner.getByTestId("rename-input").fill("Product sync, week 12");
  await owner.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(owner.getByRole("heading", { level: 1, name: "Product sync, week 12" })).toBeVisible();
  const transcriptId = /\/transcripts\/([^/?]+)/.exec(owner.url())[1];
  const txt = await runtime.fetch(`/api/transcripts/${transcriptId}/export?format=txt`, { role: "owner" });
  expect(txt.status).toBe(200);
  expect(await txt.text()).toContain("launch checklist together.");
  const srt = await (await runtime.fetch(`/api/transcripts/${transcriptId}/export?format=srt`, { role: "owner" })).text();
  expect(srt).toContain("00:00:03,200 --> 00:00:06,100");
  expect(srt).toMatch(/^1\r?\n00:00:00,000 --> 00:00:03,200/);
  await expect(owner.getByTestId("download-srt")).toHaveAttribute("href", `/api/transcripts/${transcriptId}/export?format=srt`);
  // Refused uploads.
  const tooBig = new FormData();
  tooBig.set("title", "Too big");
  tooBig.set("file", new Blob([new Uint8Array(25 * 1024 * 1024 + 1)], { type: "audio/mpeg" }), "big.mp3");
  expect((await runtime.fetch("/api/transcripts", { role: "owner", method: "POST", body: tooBig })).status).toBe(400);
  const wrongType = new FormData();
  wrongType.set("title", "Notes");
  wrongType.set("file", new Blob(["hello"], { type: "text/plain" }), "notes.txt");
  expect((await runtime.fetch("/api/transcripts", { role: "owner", method: "POST", body: wrongType })).status).toBe(400);
  await owner.goto("/transcripts");
  await expect(owner.getByTestId("transcript-row")).toHaveCount(1);
  await expect(owner.getByTestId("transcript-row").first()).toContainText("Done");
  // Delete a second one with its file.
  await owner.getByTestId("transcript-title").fill("Scratch take");
  await owner.getByTestId("transcript-file").setInputFiles({ name: "take.wav", mimeType: "audio/wav", buffer: sampleWav(1) });
  await owner.getByTestId("transcript-upload").click();
  await expect(owner.getByRole("heading", { level: 1, name: "Scratch take" })).toBeVisible({ timeout: 15000 });
  const scratchId = /\/transcripts\/([^/?]+)/.exec(owner.url())[1];
  await owner.getByTestId("transcript-delete").click();
  await owner.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(owner.getByRole("heading", { level: 1, name: "Transcripts" })).toBeVisible();
  await expect(owner.getByTestId("transcript-row")).toHaveCount(1);
  expect((await runtime.fetch(`/api/transcripts/${scratchId}/export?format=txt`, { role: "owner" })).status).toBe(404);

  // F005 Narration projects.
  await owner.goto("/projects");
  await expect(owner.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible();
  await owner.getByTestId("project-title").fill("The Lighthouse Keeper");
  await pick(owner, "project-voice", "Athena");
  await owner.getByTestId("project-create").click();
  await expect(owner.getByRole("heading", { level: 1, name: "The Lighthouse Keeper" })).toBeVisible();
  const paragraphs = owner.getByTestId("paragraph");
  const add = async (text) => {
    await owner.getByTestId("new-paragraph").fill(text);
    const count = await paragraphs.count();
    await owner.getByTestId("add-paragraph").click();
    await expect(paragraphs).toHaveCount(count + 1);
  };
  await add("The lamp had burned every night for forty years.");
  await add("Then, one winter evening, it went dark.");
  await add("Nobody in the village slept that night.");
  await expect(paragraphs.nth(0).getByTestId("paragraph-state")).toHaveText("Needs render");
  await paragraphs.nth(2).getByTestId("paragraph-up").click();
  await expect(paragraphs.nth(1).getByRole("textbox")).toHaveValue("Nobody in the village slept that night.");
  await pick(owner, "paragraph-voice-" + 1, "Zeus");
  const beforeProject = (await usage(runtime, "owner")).used;
  await owner.getByTestId("project-generate").click();
  for (let i = 0; i < 3; i++) await expect(paragraphs.nth(i).getByTestId("paragraph-state")).toHaveText("Rendered", { timeout: 20000 });
  const projectChars = ["The lamp had burned every night for forty years.", "Then, one winter evening, it went dark.", "Nobody in the village slept that night."].join("").length;
  expect((await usage(runtime, "owner")).used).toBe(beforeProject + projectChars);
  // Edit one: only it renders again.
  await paragraphs.nth(2).getByRole("textbox").fill("Then, one winter evening, the light went dark.");
  await paragraphs.nth(2).getByTestId("paragraph-save").click();
  await expect(paragraphs.nth(2).getByTestId("paragraph-state")).toHaveText("Needs render");
  await expect(paragraphs.nth(0).getByTestId("paragraph-state")).toHaveText("Rendered");
  await owner.getByTestId("project-generate").click();
  await expect(paragraphs.nth(2).getByTestId("paragraph-state")).toHaveText("Rendered", { timeout: 20000 });
  expect((await usage(runtime, "owner")).used).toBe(beforeProject + projectChars + "Then, one winter evening, the light went dark.".length);
  const projectId = /\/projects\/([^/?]+)/.exec(owner.url())[1];
  await expect(owner.getByTestId("project-audio")).toHaveAttribute("src", new RegExp(`/api/projects/${projectId}/audio`));
  const whole = await runtime.fetch(`/api/projects/${projectId}/audio?download=1`, { role: "owner" });
  expect(whole.status).toBe(200);
  expect(whole.headers.get("content-type")).toContain("audio/mpeg");
  expect(whole.headers.get("content-disposition")).toContain(".mp3");
  // Delete a paragraph.
  await add("Draft line to remove.");
  await paragraphs.nth(3).getByTestId("paragraph-delete").click();
  await owner.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(paragraphs).toHaveCount(3);
  await owner.goto("/projects");
  await expect(owner.getByTestId("project-row")).toHaveCount(1);
  await expect(owner.getByTestId("project-row").first()).toContainText("3 paragraphs");

  // Journey's end: a finished generation on screen.
  await openGenerator(owner);
  await generate(owner, {
    text: "Good evening, and welcome to Harbour Lights. Tonight: the keeper's last letter, read in full for the first time.",
    voice: "Asteria",
    speed: "0.9x",
  });
  await expect(owner.getByTestId("result-audio")).toBeVisible();
  await runtime.screenshot(owner);

  // Phone-sized smoke.
  const phone = await (await runtime.context("member", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  await phone.goto("/");
  await expect(phone.getByRole("heading", { level: 1, name: "Text to speech" })).toBeVisible();
  await expect(phone.getByTestId("generate")).toBeVisible();
  const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  console.log("behavior: ok");
} finally {
  await runtime.close();
}
