import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { Download, Pencil, Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AppNav } from "@/client/components/AppNav";
import { AppShell } from "@/client/components/AppShell";
import { ConfirmDialog } from "@/client/components/ConfirmDialog";
import { EmptyState } from "@/client/components/EmptyState";
import { BackLink, PageHeader } from "@/client/components/PageHeader";
import { StatusBadge } from "@/client/components/StatusBadge";
import { Alert, AlertDescription } from "@/client/components/ui/alert";
import { Button } from "@/client/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/client/components/ui/dialog";
import { Input } from "@/client/components/ui/input";
import { Spinner } from "@/client/components/ui/spinner";
import { Textarea } from "@/client/components/ui/textarea";
import { formatClock } from "@/client/lib/format";
import {
  deleteTranscript,
  getTranscript,
  renameTranscript,
  updateSegment,
} from "@/serverFunctions/transcripts";

export const Route = createFileRoute("/transcripts/$id")({
  loader: ({ params }) =>
    /^[0-9a-f-]{36}$/.test(params.id) ? getTranscript({ data: { id: params.id } }) : null,
  head: ({ loaderData }) => ({ meta: [{ title: `${loaderData?.title ?? "Transcript"} · Voice Studio` }] }),
  component: TranscriptPage,
});

const back = <BackLink to="/transcripts">Transcripts</BackLink>;

function TranscriptPage() {
  const transcript = Route.useLoaderData();
  const router = useRouter();
  const navigate = useNavigate();
  const [renaming, setRenaming] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const processing = transcript?.status === "processing";
  useEffect(() => {
    if (!processing) return;
    const timer = setInterval(() => void router.invalidate(), 2000);
    return () => clearInterval(timer);
  }, [processing, router]);

  if (!transcript) {
    return (
      <AppShell nav={<AppNav />}>
        <PageHeader title="Transcript not found" backLink={back} />
        <EmptyState kind="filtered" title="This transcript doesn't exist or isn't yours." />
      </AppShell>
    );
  }

  async function onDelete() {
    setDeleting(true);
    try {
      await deleteTranscript({ data: { id: transcript!.id } });
      await navigate({ to: "/transcripts" });
    } catch {
      toast.error("Couldn't delete the transcript.");
      setDeleting(false);
    }
  }

  const language = transcript.detectedLanguage ?? transcript.language;
  return (
    <AppShell nav={<AppNav />}>
      <PageHeader
        title={transcript.title}
        backLink={back}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status={transcript.status} testId="transcript-status" />
            <span>{transcript.fileName}</span>
            {transcript.durationSec != null ? <span>· {formatClock(transcript.durationSec)}</span> : null}
            {language ? <span>· {language.toUpperCase()}</span> : null}
          </span>
        }
        actions={
          <>
            <Button variant="outline" size="sm" data-testid="transcript-rename" onClick={() => setRenaming(true)}>
              <Pencil aria-hidden />
              Rename
            </Button>
            <Button variant="outline" size="sm" data-testid="transcript-delete" onClick={() => setConfirming(true)}>
              <Trash2 aria-hidden />
              Delete
            </Button>
          </>
        }
      />
      {transcript.status === "processing" ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner />
          Transcribing…
        </div>
      ) : null}
      {transcript.status === "failed" ? (
        <Alert variant="destructive">
          <AlertDescription>{transcript.error ?? "The recording couldn't be transcribed."}</AlertDescription>
        </Alert>
      ) : null}
      {transcript.status === "done" ? (
        <>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              nativeButton={false}
              render={<a data-testid="download-txt" href={`/api/transcripts/${transcript.id}/export?format=txt`} download />}
            >
              <Download aria-hidden />
              Text
            </Button>
            <Button
              variant="outline"
              size="sm"
              nativeButton={false}
              render={<a data-testid="download-srt" href={`/api/transcripts/${transcript.id}/export?format=srt`} download />}
            >
              <Download aria-hidden />
              SRT captions
            </Button>
          </div>
          {transcript.segments.length === 0 ? (
            <EmptyState title="No speech was found in this recording." />
          ) : (
            <ol className="space-y-3">
              {transcript.segments.map((segment) => (
                <SegmentRow key={segment.id} segment={segment} />
              ))}
            </ol>
          )}
        </>
      ) : null}
      {renaming ? (
        <RenameDialog
          id={transcript.id}
          title={transcript.title}
          onClose={() => setRenaming(false)}
          onSaved={async () => {
            setRenaming(false);
            await router.invalidate();
          }}
        />
      ) : null}
      {confirming ? (
        <ConfirmDialog
          title="Delete transcript?"
          confirmLabel="Delete"
          destructive
          pending={deleting}
          onConfirm={onDelete}
          onClose={() => setConfirming(false)}
        >
          The uploaded file is deleted too.
        </ConfirmDialog>
      ) : null}
    </AppShell>
  );
}

function SegmentRow({ segment }: { segment: { id: string; start: number; speaker: string | null; text: string } }) {
  const [saved, setSaved] = useState(segment.text);
  const [text, setText] = useState(segment.text);
  const [pending, setPending] = useState(false);
  const dirty = text.trim() !== saved;

  async function onSave() {
    if (!text.trim()) return toast.error("A segment can't be empty.");
    setPending(true);
    try {
      await updateSegment({ data: { id: segment.id, text: text.trim() } });
      setSaved(text.trim());
      setText(text.trim());
    } catch {
      toast.error("Couldn't save the segment.");
    } finally {
      setPending(false);
    }
  }

  return (
    <li data-testid="segment" className="grid gap-2 sm:grid-cols-[5rem_1fr]">
      <div className="pt-2 text-sm text-muted-foreground tabular-nums">
        {formatClock(segment.start)}
        {segment.speaker ? <div className="font-medium text-foreground">{segment.speaker}</div> : null}
      </div>
      <div className="space-y-2">
        <Textarea aria-label={`Segment at ${formatClock(segment.start)}`} value={text} rows={2} onChange={(event) => setText(event.target.value)} />
        {dirty ? (
          <div className="flex gap-2">
            <Button size="sm" data-testid="segment-save" pending={pending} onClick={onSave}>
              Save
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setText(saved)} disabled={pending}>
              Cancel
            </Button>
          </div>
        ) : null}
      </div>
    </li>
  );
}

function RenameDialog({ id, title, onClose, onSaved }: { id: string; title: string; onClose: () => void; onSaved: () => Promise<void> }) {
  const [value, setValue] = useState(title);
  const [pending, setPending] = useState(false);
  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!value.trim()) return;
    setPending(true);
    try {
      await renameTranscript({ data: { id, title: value.trim() } });
      await onSaved();
    } catch {
      toast.error("Couldn't rename the transcript.");
      setPending(false);
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent>
        <form onSubmit={onSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Rename transcript</DialogTitle>
          </DialogHeader>
          <Input data-testid="rename-input" aria-label="Title" value={value} maxLength={200} onChange={(event) => setValue(event.target.value)} autoFocus />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" pending={pending} disabled={!value.trim()}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
