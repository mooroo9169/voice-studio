import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, Download, Trash2, Wand2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AppNav } from "@/client/components/AppNav";
import { AppShell } from "@/client/components/AppShell";
import { ConfirmDialog } from "@/client/components/ConfirmDialog";
import { EmptyState } from "@/client/components/EmptyState";
import { BackLink, PageHeader } from "@/client/components/PageHeader";
import { SimpleSelect, type SelectOption } from "@/client/components/SimpleSelect";
import { UsageMeter } from "@/client/components/UsageMeter";
import { Alert, AlertDescription } from "@/client/components/ui/alert";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import { Card, CardContent } from "@/client/components/ui/card";
import { Label } from "@/client/components/ui/label";
import { Textarea } from "@/client/components/ui/textarea";
import { formatNumber, USE_CASE_LABELS } from "@/client/lib/format";
import {
  addParagraph,
  deleteParagraph,
  deleteProject,
  generateProject,
  getProject,
  moveParagraph,
  updateParagraph,
  updateProject,
} from "@/serverFunctions/projects";
import { getMyUsage } from "@/serverFunctions/usage";
import { getVoices } from "@/serverFunctions/voices";

export const Route = createFileRoute("/projects/$id")({
  loader: async ({ params }) => {
    const valid = /^[0-9a-f-]{36}$/.test(params.id);
    const [project, catalogue, usage] = await Promise.all([
      valid ? getProject({ data: { id: params.id } }) : Promise.resolve(null),
      getVoices(),
      getMyUsage(),
    ]);
    return { project, catalogue, usage };
  },
  head: ({ loaderData }) => ({ meta: [{ title: `${loaderData?.project?.title ?? "Project"} · Voice Studio` }] }),
  component: ProjectPage,
});

const back = <BackLink to="/projects">Projects</BackLink>;
const DEFAULT = "default";

function ProjectPage() {
  const { project, catalogue, usage } = Route.useLoaderData();
  const router = useRouter();
  const navigate = useNavigate();
  const [newText, setNewText] = useState("");
  const [adding, setAdding] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmProject, setConfirmProject] = useState(false);
  const [confirmParagraph, setConfirmParagraph] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  if (!project) {
    return (
      <AppShell nav={<AppNav />}>
        <PageHeader title="Project not found" backLink={back} />
        <EmptyState kind="filtered" title="This project doesn't exist or isn't yours." />
      </AppShell>
    );
  }

  const favorites = new Set(catalogue.favorites);
  const voices = [...catalogue.voices].sort((a, b) => Number(favorites.has(b.id)) - Number(favorites.has(a.id)));
  const voiceOptions: SelectOption[] = voices.map((v) => ({
    value: v.id,
    label: v.name,
    hint: `${v.language} · ${USE_CASE_LABELS[v.useCase]}`,
  }));
  const defaultName = catalogue.voices.find((v) => v.id === project.defaultVoiceId)?.name ?? "";
  const paragraphOptions: SelectOption[] = [{ value: DEFAULT, label: `Project voice (${defaultName})` }, ...voiceOptions];
  const pending = project.paragraphs.filter((p) => !p.rendered);
  const pendingChars = pending.reduce((sum, p) => sum + p.text.length, 0);
  const complete = project.paragraphs.length > 0 && pending.length === 0;
  const version = fingerprint(project.paragraphs.map((p) => `${p.id}|${p.voiceId}|${p.text}`).join("\n") + project.defaultVoiceId);

  const refresh = () => router.invalidate();
  async function run<T>(action: () => Promise<T>, failure: string) {
    try {
      await action();
      await refresh();
    } catch {
      toast.error(failure);
    }
  }

  async function onAdd() {
    if (!newText.trim()) return;
    setAdding(true);
    await run(() => addParagraph({ data: { projectId: project!.id, text: newText.trim() } }), "Couldn't add the paragraph.");
    setNewText("");
    setAdding(false);
  }

  async function onGenerate() {
    setError(null);
    setGenerating(true);
    try {
      const result = await generateProject({ data: { id: project!.id } });
      if (!result.ok) setError(result.error);
      await refresh();
    } catch {
      setError("We couldn't render the paragraphs. Try again in a moment.");
    } finally {
      setGenerating(false);
    }
  }

  async function onDeleteProject() {
    setDeleting(true);
    try {
      await deleteProject({ data: { id: project!.id } });
      await navigate({ to: "/projects" });
    } catch {
      toast.error("Couldn't delete the project.");
      setDeleting(false);
    }
  }

  async function onDeleteParagraph(id: string) {
    setDeleting(true);
    await run(() => deleteParagraph({ data: { id } }), "Couldn't delete the paragraph.");
    setConfirmParagraph(null);
    setDeleting(false);
  }

  return (
    <AppShell nav={<AppNav />}>
      <PageHeader
        title={project.title}
        backLink={back}
        description={`${project.paragraphs.length} ${project.paragraphs.length === 1 ? "paragraph" : "paragraphs"}`}
        actions={
          <>
            <Button data-testid="project-generate" onClick={onGenerate} pending={generating} disabled={pending.length === 0}>
              <Wand2 aria-hidden />
              Generate
            </Button>
            <Button variant="outline" aria-label="Delete project" onClick={() => setConfirmProject(true)}>
              <Trash2 aria-hidden />
            </Button>
          </>
        }
      />
      <UsageMeter used={usage.used} allowance={usage.allowance} remaining={usage.remaining} />
      <div className="grid gap-2 sm:max-w-sm">
        <Label htmlFor="project-default-voice">Project voice</Label>
        <SimpleSelect
          id="project-default-voice"
          label="Project voice"
          testId="project-default-voice"
          value={project.defaultVoiceId}
          options={voiceOptions}
          onValueChange={(defaultVoiceId) =>
            void run(() => updateProject({ data: { id: project.id, defaultVoiceId } }), "Couldn't change the voice.")
          }
        />
      </div>
      {error ? (
        <Alert variant="destructive" data-testid="project-error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      {pending.length > 0 && project.paragraphs.length > 0 ? (
        <p className="text-sm text-muted-foreground">
          {pending.length} to render · {formatNumber(pendingChars)} characters
        </p>
      ) : null}
      {complete ? (
        <Card>
          <CardContent className="space-y-3">
            <audio data-testid="project-audio" controls src={`/api/projects/${project.id}/audio?v=${version}`} className="w-full" />
            <Button
              variant="outline"
              size="sm"
              nativeButton={false}
              render={<a data-testid="project-download" href={`/api/projects/${project.id}/audio?download=1`} download />}
            >
              <Download aria-hidden />
              Download MP3
            </Button>
          </CardContent>
        </Card>
      ) : null}
      {project.paragraphs.length === 0 ? (
        <EmptyState title="No paragraphs yet" description="Add the first paragraph below." variant="plain" size="sm" />
      ) : (
        <ol className="space-y-3">
          {project.paragraphs.map((paragraph, index) => (
            <ParagraphRow
              key={`${paragraph.id}:${paragraph.text}`}
              paragraph={paragraph}
              index={index}
              last={index === project.paragraphs.length - 1}
              options={paragraphOptions}
              run={run}
              onDelete={() => setConfirmParagraph(paragraph.id)}
            />
          ))}
        </ol>
      )}
      <div className="space-y-2">
        <Label htmlFor="new-paragraph">New paragraph</Label>
        <Textarea id="new-paragraph" data-testid="new-paragraph" rows={3} value={newText} maxLength={5000} onChange={(e) => setNewText(e.target.value)} />
        <Button variant="outline" data-testid="add-paragraph" onClick={onAdd} pending={adding} disabled={!newText.trim()}>
          Add paragraph
        </Button>
      </div>
      {confirmProject ? (
        <ConfirmDialog
          title="Delete project?"
          confirmLabel="Delete"
          destructive
          pending={deleting}
          onConfirm={onDeleteProject}
          onClose={() => setConfirmProject(false)}
        >
          Its paragraphs and audio are deleted too.
        </ConfirmDialog>
      ) : null}
      {confirmParagraph ? (
        <ConfirmDialog
          title="Delete paragraph?"
          confirmLabel="Delete"
          destructive
          pending={deleting}
          onConfirm={() => onDeleteParagraph(confirmParagraph)}
          onClose={() => setConfirmParagraph(null)}
        />
      ) : null}
    </AppShell>
  );
}

function ParagraphRow({
  paragraph,
  index,
  last,
  options,
  run,
  onDelete,
}: {
  paragraph: { id: string; text: string; voiceId: string | null; rendered: boolean };
  index: number;
  last: boolean;
  options: SelectOption[];
  run: <T>(action: () => Promise<T>, failure: string) => Promise<void>;
  onDelete: () => void;
}) {
  const [text, setText] = useState(paragraph.text);
  const [saving, setSaving] = useState(false);
  const dirty = text.trim() !== paragraph.text;

  async function onSave() {
    if (!text.trim()) return toast.error("A paragraph can't be empty.");
    setSaving(true);
    await run(() => updateParagraph({ data: { id: paragraph.id, text: text.trim() } }), "Couldn't save the paragraph.");
    setSaving(false);
  }

  return (
    <li data-testid="paragraph" className="space-y-2 rounded-xl border border-border bg-card p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground tabular-nums">{index + 1}</span>
          <Badge variant={paragraph.rendered ? "secondary" : "outline"} data-testid="paragraph-state">
            {paragraph.rendered ? "Rendered" : "Needs render"}
          </Badge>
        </div>
        <div className="flex items-center gap-1">
          <SimpleSelect
            label={`Voice for paragraph ${index + 1}`}
            testId={`paragraph-voice-${index}`}
            className="w-52"
            value={paragraph.voiceId ?? DEFAULT}
            options={options}
            onValueChange={(value) =>
              void run(
                () => updateParagraph({ data: { id: paragraph.id, voiceId: value === DEFAULT ? null : value } }),
                "Couldn't change the voice.",
              )
            }
          />
          <Button
            variant="ghost"
            size="icon-sm"
            data-testid="paragraph-up"
            aria-label="Move up"
            disabled={index === 0}
            onClick={() => void run(() => moveParagraph({ data: { id: paragraph.id, direction: "up" } }), "Couldn't move the paragraph.")}
          >
            <ArrowUp aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            data-testid="paragraph-down"
            aria-label="Move down"
            disabled={last}
            onClick={() => void run(() => moveParagraph({ data: { id: paragraph.id, direction: "down" } }), "Couldn't move the paragraph.")}
          >
            <ArrowDown aria-hidden />
          </Button>
          <Button variant="ghost" size="icon-sm" data-testid="paragraph-delete" aria-label="Delete paragraph" onClick={onDelete}>
            <Trash2 aria-hidden />
          </Button>
        </div>
      </div>
      <Textarea aria-label={`Paragraph ${index + 1}`} value={text} rows={3} maxLength={5000} onChange={(e) => setText(e.target.value)} />
      {dirty ? (
        <div className="flex gap-2">
          <Button size="sm" data-testid="paragraph-save" pending={saving} onClick={onSave}>
            Save
          </Button>
          <Button size="sm" variant="ghost" disabled={saving} onClick={() => setText(paragraph.text)}>
            Cancel
          </Button>
        </div>
      ) : null}
    </li>
  );
}

/** A short tag that changes whenever the rendered audio would, so the player reloads. */
function fingerprint(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
  return (hash >>> 0).toString(36);
}
