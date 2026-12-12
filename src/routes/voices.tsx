import { createFileRoute, Link } from "@tanstack/react-router";
import { Play, Star } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AppNav } from "@/client/components/AppNav";
import { AppShell } from "@/client/components/AppShell";
import { EmptyState } from "@/client/components/EmptyState";
import { PageHeader } from "@/client/components/PageHeader";
import { SimpleSelect } from "@/client/components/SimpleSelect";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import { Card, CardContent } from "@/client/components/ui/card";
import { USE_CASE_LABELS } from "@/client/lib/format";
import { getVoices, setFavorite } from "@/serverFunctions/voices";

export const Route = createFileRoute("/voices")({
  loader: () => getVoices(),
  head: () => ({ meta: [{ title: "Voices · Voice Studio" }] }),
  component: VoicesPage,
});

function VoicesPage() {
  const catalogue = Route.useLoaderData();
  const [favorites, setFavorites] = useState<string[]>(catalogue.favorites);
  const [language, setLanguage] = useState("all");
  const [tag, setTag] = useState("all");
  const [playing, setPlaying] = useState<string | null>(null);

  const languages = [...new Set(catalogue.voices.map((v) => v.language))];
  const rank = (id: string) => {
    const index = favorites.indexOf(id);
    return index === -1 ? Number.MAX_SAFE_INTEGER : index;
  };
  const shown = catalogue.voices
    .map((voice, index) => ({ voice, index }))
    .filter(({ voice }) => language === "all" || voice.language === language)
    .filter(({ voice }) =>
      tag === "all" ? true : tag === "favorites" ? favorites.includes(voice.id) : voice.useCase === tag,
    )
    .sort((a, b) => rank(a.voice.id) - rank(b.voice.id) || a.index - b.index)
    .map(({ voice }) => voice);

  async function toggle(voiceId: string) {
    const favorite = !favorites.includes(voiceId);
    const previous = favorites;
    setFavorites(favorite ? [...favorites, voiceId] : favorites.filter((id) => id !== voiceId));
    try {
      await setFavorite({ data: { voiceId, favorite } });
    } catch {
      setFavorites(previous);
      toast.error("Couldn't update favourites.");
    }
  }

  return (
    <AppShell nav={<AppNav />}>
      <PageHeader title="Voices" />
      <div className="grid gap-3 sm:grid-cols-2">
        <SimpleSelect
          label="Language"
          testId="voice-language"
          value={language}
          onValueChange={setLanguage}
          options={[{ value: "all", label: "All languages" }, ...languages.map((l) => ({ value: l, label: l }))]}
        />
        <SimpleSelect
          label="Use"
          testId="voice-tag"
          value={tag}
          onValueChange={setTag}
          options={[
            { value: "all", label: "All uses" },
            { value: "favorites", label: "Favourites" },
            ...Object.entries(USE_CASE_LABELS).map(([value, label]) => ({ value, label })),
          ]}
        />
      </div>
      {shown.length === 0 ? (
        tag === "favorites" ? (
          <EmptyState
            icon={Star}
            title="No favourite voices yet"
            description="Star a voice and it will appear here and at the top of every voice list."
          />
        ) : (
          <EmptyState kind="filtered" title="No voices match these filters" />
        )
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {shown.map((voice) => {
            const isFavorite = favorites.includes(voice.id);
            return (
              <Card key={voice.id} data-testid="voice-card" data-voice-id={voice.id} size="sm">
                <CardContent className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium">{voice.name}</div>
                      <div className="text-sm text-muted-foreground">
                        {voice.gender} · {voice.style}
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      data-testid="favorite-toggle"
                      aria-pressed={isFavorite}
                      aria-label={isFavorite ? `Remove ${voice.name} from favourites` : `Add ${voice.name} to favourites`}
                      onClick={() => toggle(voice.id)}
                    >
                      <Star className={isFavorite ? "fill-current text-primary" : undefined} aria-hidden />
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="secondary">{voice.language}</Badge>
                    <Badge variant="outline">{USE_CASE_LABELS[voice.useCase]}</Badge>
                  </div>
                  {playing === voice.id ? (
                    <audio
                      data-testid="voice-sample"
                      src={`/api/audio/voice/${voice.id}`}
                      controls
                      autoPlay
                      className="h-8 w-full"
                    />
                  ) : null}
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" data-testid="voice-play" onClick={() => setPlaying(voice.id)}>
                      <Play aria-hidden />
                      Sample
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      nativeButton={false}
                      render={<Link to="/" search={{ voice: voice.id }} />}
                    >
                      Use voice
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
