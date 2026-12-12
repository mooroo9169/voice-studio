import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { Download, Play, RotateCcw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { AppNav } from "@/client/components/AppNav";
import { AppShell } from "@/client/components/AppShell";
import { ConfirmDialog } from "@/client/components/ConfirmDialog";
import { EmptyState } from "@/client/components/EmptyState";
import { PageHeader } from "@/client/components/PageHeader";
import { SimpleSelect } from "@/client/components/SimpleSelect";
import { TablePagination } from "@/client/components/table/TablePagination";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import {
  Table,
  TableBody,
  TableCard,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/client/components/ui/table";
import { formatDate, formatNumber, formatSpeed } from "@/client/lib/format";
import { deleteGeneration, listGenerations } from "@/serverFunctions/speech";
import { getVoices } from "@/serverFunctions/voices";

const PAGE_SIZE = 10;
const searchSchema = z.object({
  q: z.string().optional(),
  sort: z.enum(["newest", "oldest", "most", "fewest"]).optional(),
  page: z.number().int().min(1).optional(),
});

export const Route = createFileRoute("/history")({
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => search,
  loader: async ({ deps }) => {
    const [list, catalogue] = await Promise.all([
      listGenerations({ data: { search: deps.q ?? "", sort: deps.sort ?? "newest", page: deps.page ?? 1 } }),
      getVoices(),
    ]);
    return { list, voices: catalogue.voices };
  },
  head: () => ({ meta: [{ title: "History · Voice Studio" }] }),
  component: HistoryPage,
});

function HistoryPage() {
  const { list, voices } = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/history" });
  const router = useRouter();
  const [query, setQuery] = useState(search.q ?? "");
  const [playing, setPlaying] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (query === (search.q ?? "")) return;
    const timer = setTimeout(() => {
      void navigate({ search: (prev) => ({ ...prev, q: query || undefined, page: undefined }), replace: true });
    }, 250);
    return () => clearTimeout(timer);
  }, [query, search.q, navigate]);

  const onPageChange = useCallback(
    (page: number) => void navigate({ search: (prev) => ({ ...prev, page: page > 1 ? page : undefined }) }),
    [navigate],
  );

  const voiceName = (id: string) => voices.find((v) => v.id === id)?.name ?? id;

  async function onDelete(id: string) {
    setDeleting(true);
    try {
      await deleteGeneration({ data: { id } });
      if (playing === id) setPlaying(null);
      setConfirming(null);
      await router.invalidate();
    } catch {
      toast.error("Couldn't delete that generation.");
    } finally {
      setDeleting(false);
    }
  }

  const filtered = Boolean(search.q);

  return (
    <AppShell nav={<AppNav />}>
      <PageHeader title="History" />
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
        <Input
          data-testid="history-search"
          type="search"
          placeholder="Search text"
          aria-label="Search text"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <SimpleSelect
          label="Sort"
          testId="history-sort"
          value={search.sort ?? "newest"}
          onValueChange={(sort) =>
            void navigate({ search: (prev) => ({ ...prev, sort: sort === "newest" ? undefined : (sort as "oldest"), page: undefined }) })
          }
          options={[
            { value: "newest", label: "Newest first" },
            { value: "oldest", label: "Oldest first" },
            { value: "most", label: "Most characters" },
            { value: "fewest", label: "Fewest characters" },
          ]}
        />
      </div>
      {playing ? (
        <audio data-testid="history-player" src={`/api/audio/gen/${playing}`} controls autoPlay className="w-full" />
      ) : null}
      {list.total === 0 ? (
        filtered ? (
          <EmptyState kind="filtered" title="Nothing matches that search" />
        ) : (
          <EmptyState
            title="No generations yet"
            description="Speech you generate is saved here."
            action={
              <Button nativeButton={false} render={<Link to="/" />}>
                Generate speech
              </Button>
            }
          />
        )
      ) : (
        <TableCard>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Text</TableHead>
                <TableHead>Voice</TableHead>
                <TableHead className="text-right">Characters</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.items.map((item) => (
                <TableRow key={item.id} data-testid="history-row">
                  <TableCell className="max-w-56">
                    <div className="truncate" title={item.text}>
                      {item.text}
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {voiceName(item.voiceId)}
                    <span className="text-muted-foreground"> · {formatSpeed(item.speed)}</span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatNumber(item.chars)}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(item.createdAt)}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon-sm" data-testid="history-play" aria-label="Play" onClick={() => setPlaying(item.id)}>
                        <Play aria-hidden />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Download MP3"
                        nativeButton={false}
                        render={<a data-testid="history-download" href={`/api/audio/gen/${item.id}?download=1`} download />}
                      >
                        <Download aria-hidden />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Open in the generator"
                        nativeButton={false}
                        render={<Link data-testid="history-reuse" to="/" search={{ from: item.id }} />}
                      >
                        <RotateCcw aria-hidden />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        data-testid="history-delete"
                        aria-label="Delete"
                        onClick={() => setConfirming(item.id)}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <TablePagination page={list.page} pageSize={PAGE_SIZE} totalCount={list.total} onPageChange={onPageChange} />
        </TableCard>
      )}
      {confirming ? (
        <ConfirmDialog
          title="Delete generation?"
          confirmLabel="Delete"
          destructive
          pending={deleting}
          onConfirm={() => onDelete(confirming)}
          onClose={() => setConfirming(null)}
        >
          The audio is deleted too.
        </ConfirmDialog>
      ) : null}
    </AppShell>
  );
}
