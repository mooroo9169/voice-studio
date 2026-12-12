import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { FileAudio } from "lucide-react";
import { useState, type FormEvent } from "react";
import { AppNav } from "@/client/components/AppNav";
import { AppShell } from "@/client/components/AppShell";
import { EmptyState } from "@/client/components/EmptyState";
import { PageHeader } from "@/client/components/PageHeader";
import { SimpleSelect } from "@/client/components/SimpleSelect";
import { StatusBadge } from "@/client/components/StatusBadge";
import { Alert, AlertDescription } from "@/client/components/ui/alert";
import { Button } from "@/client/components/ui/button";
import { Card, CardContent } from "@/client/components/ui/card";
import { Input } from "@/client/components/ui/input";
import { Label } from "@/client/components/ui/label";
import {
  Table,
  TableBody,
  TableCard,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/client/components/ui/table";
import { formatClock, formatDate } from "@/client/lib/format";
import { listTranscripts } from "@/serverFunctions/transcripts";

const MAX_BYTES = 25 * 1024 * 1024;
const EXTENSIONS = ["mp3", "wav", "m4a", "mp4", "mov", "webm"];
const LANGUAGES = [
  ["en", "English"], ["es", "Spanish"], ["fr", "French"], ["de", "German"], ["it", "Italian"],
  ["pt", "Portuguese"], ["nl", "Dutch"], ["pl", "Polish"], ["ja", "Japanese"], ["zh", "Chinese"],
  ["ko", "Korean"], ["hi", "Hindi"], ["ar", "Arabic"], ["ru", "Russian"], ["tr", "Turkish"],
] as const;

export const Route = createFileRoute("/transcripts/")({
  loader: () => listTranscripts(),
  head: () => ({ meta: [{ title: "Transcripts · Voice Studio" }] }),
  component: TranscriptsPage,
});

function TranscriptsPage() {
  const transcripts = Route.useLoaderData();
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [language, setLanguage] = useState("auto");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!title.trim()) return setError("Give the transcript a title.");
    if (!file) return setError("Choose a file to upload.");
    const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (!EXTENSIONS.includes(extension)) return setError("Upload an MP3, WAV, M4A, MP4, MOV or WEBM file.");
    if (file.size > MAX_BYTES) return setError("Files can be up to 25 MB.");
    const form = new FormData();
    form.set("title", title.trim());
    if (language !== "auto") form.set("language", language);
    form.set("file", file);
    setPending(true);
    try {
      const response = await fetch("/api/transcripts", { method: "POST", body: form });
      const body = (await response.json().catch(() => ({}))) as { id?: string; error?: string };
      if (!response.ok || !body.id) {
        setError(body.error ?? "The upload didn't go through. Try again.");
        return;
      }
      await navigate({ to: "/transcripts/$id", params: { id: body.id } });
    } catch {
      setError("The upload didn't go through. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <AppShell nav={<AppNav />}>
      <PageHeader title="Transcripts" />
      <Card>
        <CardContent>
          <form className="space-y-4" onSubmit={onSubmit}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="transcript-title">Title</Label>
                <Input
                  id="transcript-title"
                  data-testid="transcript-title"
                  value={title}
                  maxLength={200}
                  onChange={(event) => setTitle(event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="transcript-language">Language</Label>
                <SimpleSelect
                  id="transcript-language"
                  label="Language"
                  testId="transcript-language"
                  value={language}
                  onValueChange={setLanguage}
                  options={[{ value: "auto", label: "Detect automatically" }, ...LANGUAGES.map(([value, label]) => ({ value, label }))]}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="transcript-file">Audio or video file</Label>
              <Input
                id="transcript-file"
                data-testid="transcript-file"
                type="file"
                accept=".mp3,.wav,.m4a,.mp4,.mov,.webm,audio/*,video/*"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              />
              <p className="text-sm text-muted-foreground">MP3, WAV, M4A, MP4, MOV or WEBM, up to 25 MB.</p>
            </div>
            {error ? (
              <Alert variant="destructive" data-testid="upload-error">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            <Button type="submit" data-testid="transcript-upload" pending={pending}>
              Transcribe
            </Button>
          </form>
        </CardContent>
      </Card>
      {transcripts.length === 0 ? (
        <EmptyState icon={FileAudio} title="No transcripts yet" description="Upload a recording and its transcript will appear here." />
      ) : (
        <TableCard>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Title</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Length</TableHead>
                <TableHead>Uploaded</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {transcripts.map((t) => (
                <TableRow key={t.id} data-testid="transcript-row">
                  <TableCell className="max-w-56">
                    <Link to="/transcripts/$id" params={{ id: t.id }} className="block truncate font-medium hover:underline">
                      {t.title}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={t.status} />
                  </TableCell>
                  <TableCell className="tabular-nums text-muted-foreground">
                    {t.durationSec != null ? formatClock(t.durationSec) : "–"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(t.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableCard>
      )}
    </AppShell>
  );
}
