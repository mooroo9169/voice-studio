import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Download } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { AppNav } from "@/client/components/AppNav";
import { AppShell } from "@/client/components/AppShell";
import { PageHeader } from "@/client/components/PageHeader";
import { SimpleSelect } from "@/client/components/SimpleSelect";
import { UsageMeter } from "@/client/components/UsageMeter";
import { Alert, AlertDescription } from "@/client/components/ui/alert";
import { Button } from "@/client/components/ui/button";
import { Card, CardContent } from "@/client/components/ui/card";
import { Label } from "@/client/components/ui/label";
import { Textarea } from "@/client/components/ui/textarea";
import { formatDate, formatNumber, formatSpeed, USE_CASE_LABELS } from "@/client/lib/format";
import { createSpeech, getGeneration } from "@/serverFunctions/speech";
import { getMyUsage } from "@/serverFunctions/usage";
import { getVoices } from "@/serverFunctions/voices";

const MAX_CHARS = 5000;
const SPEEDS = [0.7, 0.8, 0.9, 1, 1.1, 1.2];
const DEFAULT_VOICE = "en-asteria";

export const Route = createFileRoute("/")({
  validateSearch: z.object({
    voice: z.string().optional(),
    from: z.string().uuid().optional(),
  }),
  loaderDeps: ({ search }) => search,
  loader: async ({ deps }) => {
    const [catalogue, usage, from] = await Promise.all([
      getVoices(),
      getMyUsage(),
      deps.from ? getGeneration({ data: { id: deps.from } }) : Promise.resolve(null),
    ]);
    return { catalogue, usage, from, voice: deps.voice ?? null };
  },
  head: () => ({ meta: [{ title: "Text to speech · Voice Studio" }] }),
  component: SpeechPage,
});

interface Result {
  id: string;
  voiceId: string;
  chars: number;
  speed: number;
  createdAt: number;
}

function SpeechPage() {
  const { catalogue, usage, from, voice } = Route.useLoaderData();
  // Remount the form when a different generation or voice is loaded into it.
  return <Generator key={`${from?.id ?? ""}:${voice ?? ""}`} catalogue={catalogue} usage={usage} from={from} voice={voice} />;
}

function Generator({
  catalogue,
  usage,
  from,
  voice,
}: {
  catalogue: Awaited<ReturnType<typeof getVoices>>;
  usage: Awaited<ReturnType<typeof getMyUsage>>;
  from: Awaited<ReturnType<typeof getGeneration>>;
  voice: string | null;
}) {
  const router = useRouter();
  const known = (id: string | null | undefined) => catalogue.voices.some((v) => v.id === id);
  const [text, setText] = useState(from?.text ?? "");
  const [voiceId, setVoiceId] = useState(
    known(from?.voiceId) ? from!.voiceId : known(voice) ? voice! : (catalogue.favorites.find(known) ?? DEFAULT_VOICE),
  );
  const [speed, setSpeed] = useState(String(from?.speed ?? 1));
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [pending, setPending] = useState(false);

  const favorites = new Set(catalogue.favorites);
  const voiceOptions = [...catalogue.voices]
    .sort((a, b) => Number(favorites.has(b.id)) - Number(favorites.has(a.id)))
    .map((v) => ({
      value: v.id,
      label: v.name,
      hint: `${v.language} · ${v.gender} · ${USE_CASE_LABELS[v.useCase]}`,
    }));
  const over = text.length > MAX_CHARS;

  async function onGenerate() {
    setError(null);
    if (text.trim().length === 0) return setError("Enter some text first.");
    if (over) {
      return setError(`Text is ${formatNumber(text.length)} characters; the limit is ${formatNumber(MAX_CHARS)}.`);
    }
    setPending(true);
    try {
      const response = await createSpeech({ data: { text, voiceId, speed: Number(speed) } });
      if (!response.ok) {
        setError(response.error);
        return;
      }
      setResult(response.generation);
      await router.invalidate();
    } catch {
      setError("We couldn't generate speech. Try again in a moment.");
    } finally {
      setPending(false);
    }
  }

  const resultVoice = result ? catalogue.voices.find((v) => v.id === result.voiceId) : null;

  return (
    <AppShell nav={<AppNav />}>
      <PageHeader title="Text to speech" />
      <UsageMeter used={usage.used} allowance={usage.allowance} remaining={usage.remaining} />
      <div className="space-y-4">
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <Label htmlFor="tts-text">Text</Label>
            <span
              data-testid="char-count"
              className={over ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
            >
              {formatNumber(text.length)} / {formatNumber(MAX_CHARS)}
            </span>
          </div>
          <Textarea
            id="tts-text"
            data-testid="tts-text"
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={8}
            placeholder="Type or paste what you want to hear."
            aria-invalid={over || undefined}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
          <div className="space-y-2">
            <Label htmlFor="voice-select">Voice</Label>
            <SimpleSelect id="voice-select" label="Voice" testId="voice-select" value={voiceId} onValueChange={setVoiceId} options={voiceOptions} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="speed-select">Speed</Label>
            <SimpleSelect
              id="speed-select"
              label="Speed"
              testId="speed-select"
              value={speed}
              onValueChange={setSpeed}
              options={SPEEDS.map((s) => ({ value: String(s), label: formatSpeed(s) }))}
            />
          </div>
        </div>
        {error ? (
          <Alert variant="destructive" data-testid="tts-error">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <Button data-testid="generate" onClick={onGenerate} pending={pending}>
          Generate speech
        </Button>
      </div>
      {result ? (
        <Card>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-medium">
                {resultVoice?.name} · {formatSpeed(result.speed)} · {formatNumber(result.chars)} characters
              </span>
              <span className="text-muted-foreground">{formatDate(result.createdAt)}</span>
            </div>
            <audio
              data-testid="result-audio"
              controls
              autoPlay
              src={`/api/audio/gen/${result.id}`}
              className="w-full"
            />
            <Button
              variant="outline"
              size="sm"
              nativeButton={false}
              render={<a data-testid="result-download" href={`/api/audio/gen/${result.id}?download=1`} download />}
            >
              <Download aria-hidden />
              Download MP3
            </Button>
          </CardContent>
        </Card>
      ) : null}
    </AppShell>
  );
}
