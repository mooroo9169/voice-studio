import { Badge } from "@/client/components/ui/badge";

const LABELS = { processing: "Processing", done: "Done", failed: "Failed" } as const;

export function StatusBadge({ status, testId }: { status: keyof typeof LABELS; testId?: string }) {
  const variant = status === "failed" ? "destructive" : status === "done" ? "secondary" : "outline";
  return (
    <Badge variant={variant} data-testid={testId}>
      {LABELS[status]}
    </Badge>
  );
}
