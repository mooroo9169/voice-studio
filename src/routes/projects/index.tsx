import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { BookOpen, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AppNav } from "@/client/components/AppNav";
import { AppShell } from "@/client/components/AppShell";
import { ConfirmDialog } from "@/client/components/ConfirmDialog";
import { EmptyState } from "@/client/components/EmptyState";
import { PageHeader } from "@/client/components/PageHeader";
import { SimpleSelect } from "@/client/components/SimpleSelect";
import { Alert, AlertDescription } from "@/client/components/ui/alert";
import { Button } from "@/client/components/ui/button";
import { Card, CardContent } from "@/client/components/ui/card";
import { Input } from "@/client/components/ui/input";
import { Label } from "@/client/components/ui/label";
import { formatDate, USE_CASE_LABELS } from "@/client/lib/format";
import { createProject, deleteProject, listProjects } from "@/serverFunctions/projects";
import { getVoices } from "@/serverFunctions/voices";

export const Route = createFileRoute("/projects/")({
  loader: async () => {
    const [projects, catalogue] = await Promise.all([listProjects(), getVoices()]);
    return { projects, catalogue };
  },
  head: () => ({ meta: [{ title: "Projects · Voice Studio" }] }),
  component: ProjectsPage,
});

function ProjectsPage() {
  const { projects, catalogue } = Route.useLoaderData();
  const navigate = useNavigate();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [voiceId, setVoiceId] = useState(catalogue.favorites[0] ?? "en-asteria");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState<{ id: string; title: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const favorites = new Set(catalogue.favorites);
  const voiceOptions = [...catalogue.voices]
    .sort((a, b) => Number(favorites.has(b.id)) - Number(favorites.has(a.id)))
    .map((v) => ({ value: v.id, label: v.name, hint: `${v.language} · ${USE_CASE_LABELS[v.useCase]}` }));
  const voiceName = (id: string) => catalogue.voices.find((v) => v.id === id)?.name ?? id;

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!title.trim()) return setError("Give the project a title.");
    setPending(true);
    try {
      const result = await createProject({ data: { title: title.trim(), defaultVoiceId: voiceId } });
      if (!result.ok) return setError(result.error);
      await navigate({ to: "/projects/$id", params: { id: result.id } });
    } catch {
      setError("Couldn't create the project.");
    } finally {
      setPending(false);
    }
  }

  async function onDelete() {
    if (!confirming) return;
    setDeleting(true);
    try {
      await deleteProject({ data: { id: confirming.id } });
      setConfirming(null);
      await router.invalidate();
    } catch {
      toast.error("Couldn't delete the project.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <AppShell nav={<AppNav />}>
      <PageHeader title="Projects" description={`${projects.length} of 20`} />
      <Card>
        <CardContent>
          <form className="space-y-4" onSubmit={onCreate}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="project-title">Title</Label>
                <Input id="project-title" data-testid="project-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="project-voice">Default voice</Label>
                <SimpleSelect id="project-voice" label="Default voice" testId="project-voice" value={voiceId} onValueChange={setVoiceId} options={voiceOptions} />
              </div>
            </div>
            {error ? (
              <Alert variant="destructive" data-testid="project-create-error">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            <Button type="submit" data-testid="project-create" pending={pending}>
              Create project
            </Button>
          </form>
        </CardContent>
      </Card>
      {projects.length === 0 ? (
        <EmptyState icon={BookOpen} title="No projects yet" description="Create one to narrate a script paragraph by paragraph." />
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {projects.map((project) => (
            <li key={project.id} data-testid="project-row" className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <Link to="/projects/$id" params={{ id: project.id }} className="block truncate font-medium hover:underline">
                  {project.title}
                </Link>
                <div className="text-sm text-muted-foreground">
                  {project.paragraphs} {project.paragraphs === 1 ? "paragraph" : "paragraphs"} · {voiceName(project.defaultVoiceId)} ·{" "}
                  {formatDate(project.createdAt)}
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Delete ${project.title}`}
                onClick={() => setConfirming({ id: project.id, title: project.title })}
              >
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {confirming ? (
        <ConfirmDialog
          title={`Delete “${confirming.title}”?`}
          confirmLabel="Delete"
          destructive
          pending={deleting}
          onConfirm={onDelete}
          onClose={() => setConfirming(null)}
        >
          Its paragraphs and audio are deleted too.
        </ConfirmDialog>
      ) : null}
    </AppShell>
  );
}
