// Authorization: private paths, per-member isolation, admin-only actions, no sign-in of the app's own.
import { startRuntime, expect } from "/home/user/oss-new/control/runtime/index.mjs";
import { fakeAi, sampleWav } from "./fake-ai.mjs";
import { generate, openGenerator, pick } from "./helpers.mjs";

/** Records the next server-function call the page makes while `action` runs. */
async function capture(page, action) {
  const [request] = await Promise.all([
    page.waitForRequest((r) => r.method() === "POST" && r.url().includes("/_serverFn/")),
    action(),
  ]);
  const headers = Object.fromEntries(Object.entries(request.headers()).filter(([k]) => !["cookie", "host", "content-length"].includes(k.toLowerCase())));
  return { url: request.url(), headers, body: request.postData() ?? "" };
}

/** Replays a captured call from another member's page and returns the status. */
async function replay(page, call, from, to) {
  return page.evaluate(async ({ url, headers, body }) => (await fetch(url, { method: "POST", headers, body })).status,
    { ...call, body: call.body.split(from).join(to) });
}

const runtime = await startRuntime(fakeAi);
try {
  expect(runtime.manifest.public ?? []).toEqual([]);
  await runtime.assertPrivateAccess(["/", "/voices", "/history", "/transcripts", "/projects", "/usage", "/api/usage"]);

  const owner = await (await runtime.context("owner")).newPage();
  const member = await (await runtime.context("member")).newPage();

  // The owner's private objects.
  await openGenerator(owner);
  const genId = await generate(owner, { text: "Quarterly results are in: revenue grew twelve percent.", voice: "Hera" });
  await owner.goto("/transcripts");
  await owner.getByTestId("transcript-title").fill("Board meeting");
  await owner.getByTestId("transcript-file").setInputFiles({ name: "board.wav", mimeType: "audio/wav", buffer: sampleWav(1) });
  await owner.getByTestId("transcript-upload").click();
  await expect(owner.getByRole("heading", { level: 1, name: "Board meeting" })).toBeVisible({ timeout: 15000 });
  await expect(owner.getByTestId("transcript-status")).toHaveText("Done", { timeout: 20000 });
  const transcriptId = /\/transcripts\/([^/?]+)/.exec(owner.url())[1];
  await owner.goto("/projects");
  await owner.getByTestId("project-title").fill("Annual report narration");
  await pick(owner, "project-voice", "Odysseus");
  await owner.getByTestId("project-create").click();
  await expect(owner.getByRole("heading", { level: 1, name: "Annual report narration" })).toBeVisible();
  const projectId = /\/projects\/([^/?]+)/.exec(owner.url())[1];
  await owner.getByTestId("new-paragraph").fill("This year the team shipped four major releases.");
  await owner.getByTestId("add-paragraph").click();
  await expect(owner.getByTestId("paragraph")).toHaveCount(1);
  await owner.getByTestId("project-generate").click();
  await expect(owner.getByTestId("paragraph-state")).toHaveText("Rendered", { timeout: 20000 });

  const privatePaths = [
    `/api/audio/gen/${genId}`,
    `/api/transcripts/${transcriptId}/export?format=txt`,
    `/api/projects/${projectId}/audio`,
    `/transcripts/${transcriptId}`,
    `/projects/${projectId}`,
    "/api/admin/usage",
  ];
  // Anonymous visitors and other organizations are refused.
  for (const path of privatePaths) {
    for (const role of [undefined, "outsider"]) {
      const response = await runtime.fetch(path, role ? { role } : {});
      expect([401, 403, 404]).toContain(response.status);
      expect(await response.text()).not.toContain("Quarterly results");
    }
  }
  const anonymousUpload = new FormData();
  anonymousUpload.set("title", "x");
  anonymousUpload.set("file", new Blob([sampleWav(1)], { type: "audio/wav" }), "x.wav");
  expect([401, 403]).toContain((await runtime.fetch("/api/transcripts", { method: "POST", body: anonymousUpload })).status);

  // Another member of the same organization can't read the owner's objects.
  expect((await runtime.fetch(`/api/audio/gen/${genId}`, { role: "owner" })).status).toBe(200);
  expect((await runtime.fetch(`/api/audio/gen/${genId}`, { role: "member" })).status).toBe(404);
  expect((await runtime.fetch(`/api/transcripts/${transcriptId}/export?format=srt`, { role: "member" })).status).toBe(404);
  expect((await runtime.fetch(`/api/projects/${projectId}/audio`, { role: "member" })).status).toBe(404);
  await member.goto("/history");
  await expect(member.getByRole("heading", { level: 1, name: "History" })).toBeVisible();
  await expect(member.getByText("Quarterly results")).toHaveCount(0);
  await member.goto("/transcripts");
  await expect(member.getByTestId("transcript-row")).toHaveCount(0);
  await member.goto(`/transcripts/${transcriptId}`);
  await expect(member.getByText("Transcript not found")).toBeVisible();
  await expect(member.getByText("Board meeting")).toHaveCount(0);
  await member.goto("/projects");
  await expect(member.getByTestId("project-row")).toHaveCount(0);
  await member.goto(`/projects/${projectId}`);
  await expect(member.getByText("Project not found")).toBeVisible();
  await expect(member.getByText("Annual report narration")).toHaveCount(0);

  // ...nor change them, even by replaying the owner's own calls.
  await owner.goto(`/transcripts/${transcriptId}`);
  await owner.getByTestId("transcript-rename").click();
  await owner.getByTestId("rename-input").fill("Board meeting, March");
  const rename = await capture(owner, () => owner.getByRole("dialog").getByRole("button", { name: "Save" }).click());
  await expect(owner.getByRole("heading", { level: 1, name: "Board meeting, March" })).toBeVisible();
  await member.goto("/history");
  await replay(member, rename, "Board meeting, March", "Taken over");
  await owner.reload();
  await expect(owner.getByRole("heading", { level: 1, name: "Board meeting, March" })).toBeVisible();

  await owner.goto(`/projects/${projectId}`);
  await owner.getByTestId("paragraph").first().getByRole("textbox").fill("This year the team shipped five major releases.");
  const save = await capture(owner, () => owner.getByTestId("paragraph-save").click());
  await expect(owner.getByTestId("paragraph-state")).toHaveText("Needs render");
  await replay(member, save, "five major releases", "nothing at all");
  await owner.reload();
  await expect(owner.getByTestId("paragraph").first().getByRole("textbox")).toHaveValue("This year the team shipped five major releases.");

  const del = await capture(owner, async () => {
    await owner.goto("/history");
    await owner.getByTestId("history-row").first().getByTestId("history-delete").click();
    await owner.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  });
  await expect(owner.getByTestId("history-row")).toHaveCount(0);
  // The same delete for a generation the member doesn't own leaves it alone.
  await openGenerator(owner);
  const keptId = await generate(owner, { text: "Doors open at seven; the talk starts at half past.", voice: "Luna" });
  const genIdFromDel = /[0-9a-f-]{36}/.exec(del.body)?.[0];
  expect(genIdFromDel).toBe(genId);
  await replay(member, del, genId, keptId);
  expect((await runtime.fetch(`/api/audio/gen/${keptId}`, { role: "owner" })).status).toBe(200);

  // Admin-only: the usage report and allowances.
  expect((await runtime.fetch("/api/admin/usage", { role: "member" })).status).toBe(403);
  expect((await runtime.fetch("/api/admin/usage", { role: "owner" })).status).toBe(200);
  const ownUsage = await (await runtime.fetch("/api/usage", { role: "member" })).json();
  expect(Object.keys(ownUsage).sort()).toEqual(["allowance", "month", "remaining", "used"]);
  await owner.goto("/usage");
  const memberRow = owner.getByTestId("usage-row").filter({ hasText: "member@example.test" });
  await memberRow.getByTestId("override-input").fill("5000");
  const override = await capture(owner, () => memberRow.getByTestId("override-save").click());
  await expect(memberRow).toContainText("5,000");
  await member.goto("/usage");
  await expect(member.getByTestId("usage-row")).toHaveCount(0);
  await expect(member.getByTestId("default-allowance")).toHaveCount(0);
  const replayed = await replay(member, override, "5000", "9999999");
  expect(replayed).not.toBe(200);
  expect((await (await runtime.fetch("/api/usage", { role: "member" })).json()).allowance).toBe(5000);

  // The app serves no sign-in of its own.
  for (const path of ["/login", "/signin", "/sign-in", "/signup", "/register", "/logout", "/auth/callback"]) {
    const response = await runtime.fetch(path, { role: "member" });
    expect(response.status).toBe(404);
    expect((await response.text()).toLowerCase()).not.toContain('type="password"');
  }
  console.log("authorization: ok");
} finally {
  await runtime.close();
}
