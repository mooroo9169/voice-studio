import { Progress } from "@/client/components/ui/progress";
import { formatNumber } from "@/client/lib/format";

/** Characters used and left this month. */
export function UsageMeter({ used, allowance, remaining }: { used: number; allowance: number; remaining: number }) {
  const percent = allowance > 0 ? Math.min(100, (used / allowance) * 100) : 100;
  return (
    <div className="space-y-2" data-testid="usage-summary">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span>
          <span className="font-medium">{formatNumber(used)}</span>
          <span className="text-muted-foreground"> of {formatNumber(allowance)} characters used this month</span>
        </span>
        <span className="text-muted-foreground">{formatNumber(remaining)} left</span>
      </div>
      <Progress value={percent} aria-label="Monthly allowance used" />
    </div>
  );
}
