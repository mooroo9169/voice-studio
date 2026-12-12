import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AppNav } from "@/client/components/AppNav";
import { AppShell } from "@/client/components/AppShell";
import { PageHeader } from "@/client/components/PageHeader";
import { SettingsSection } from "@/client/components/SettingsSection";
import { UsageMeter } from "@/client/components/UsageMeter";
import { Button } from "@/client/components/ui/button";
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
import { formatNumber } from "@/client/lib/format";
import {
  getMyUsage,
  getWorkspaceUsage,
  setAllowanceOverride,
  setDefaultAllowance,
} from "@/serverFunctions/usage";

export const Route = createFileRoute("/usage")({
  loader: async () => {
    const mine = await getMyUsage();
    const workspace = mine.isAdmin ? await getWorkspaceUsage() : null;
    return { mine, workspace };
  },
  head: () => ({ meta: [{ title: "Usage · Voice Studio" }] }),
  component: UsagePage,
});

function monthName(month: string): string {
  return new Date(`${month}-01T00:00:00Z`).toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

function UsagePage() {
  const { mine, workspace } = Route.useLoaderData();
  return (
    <AppShell nav={<AppNav />}>
      <PageHeader title="Usage" description={`${monthName(mine.month)} · resets on the 1st (UTC)`} />
      <UsageMeter used={mine.used} allowance={mine.allowance} remaining={mine.remaining} />
      {workspace ? <WorkspaceUsage workspace={workspace} /> : null}
    </AppShell>
  );
}

type Workspace = Awaited<ReturnType<typeof getWorkspaceUsage>>;

function WorkspaceUsage({ workspace }: { workspace: Workspace }) {
  const router = useRouter();
  const [value, setValue] = useState(String(workspace.defaultAllowance));
  const [pending, setPending] = useState(false);

  async function onSave(event: FormEvent) {
    event.preventDefault();
    const allowance = Number(value);
    if (!Number.isInteger(allowance) || allowance < 0) return toast.error("Enter a whole number of characters.");
    setPending(true);
    try {
      await setDefaultAllowance({ data: { allowance } });
      await router.invalidate();
      toast.success("Default allowance saved.");
    } catch {
      toast.error("Couldn't save the default allowance.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <SettingsSection title="Default allowance">
        <form className="flex flex-wrap items-end gap-2" onSubmit={onSave}>
          <div className="space-y-2">
            <Label htmlFor="default-allowance">Characters per member per month</Label>
            <Input
              id="default-allowance"
              data-testid="default-allowance"
              type="number"
              min={0}
              step={1000}
              className="w-48"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </div>
          <Button type="submit" data-testid="default-save" pending={pending}>
            Save
          </Button>
        </form>
      </SettingsSection>
      <SettingsSection title="Members this month">
        <TableCard>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Member</TableHead>
                <TableHead className="text-right">Used</TableHead>
                <TableHead className="text-right">Allowance</TableHead>
                <TableHead>Own allowance</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {workspace.members.map((member) => (
                <MemberRow key={member.userId} member={member} />
              ))}
            </TableBody>
          </Table>
        </TableCard>
      </SettingsSection>
    </>
  );
}

function MemberRow({ member }: { member: Workspace["members"][number] }) {
  const router = useRouter();
  const [value, setValue] = useState(member.override == null ? "" : String(member.override));
  const [pending, setPending] = useState(false);

  async function onSave() {
    const trimmed = value.trim();
    const allowance = trimmed === "" ? null : Number(trimmed);
    if (allowance !== null && (!Number.isInteger(allowance) || allowance < 0)) {
      return toast.error("Enter a whole number of characters, or leave it empty.");
    }
    setPending(true);
    try {
      await setAllowanceOverride({ data: { userId: member.userId, allowance } });
      await router.invalidate();
    } catch {
      toast.error("Couldn't save the allowance.");
    } finally {
      setPending(false);
    }
  }

  return (
    <TableRow data-testid="usage-row">
      <TableCell className="max-w-48 truncate">{member.email}</TableCell>
      <TableCell className="text-right tabular-nums">{formatNumber(member.used)}</TableCell>
      <TableCell className="text-right tabular-nums">{formatNumber(member.allowance)}</TableCell>
      <TableCell>
        <div className="flex items-center gap-2">
          <Input
            data-testid="override-input"
            aria-label={`Own allowance for ${member.email}`}
            type="number"
            min={0}
            placeholder="Default"
            className="h-8 w-28"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          <Button size="sm" variant="outline" data-testid="override-save" pending={pending} onClick={onSave}>
            Save
          </Button>
        </div>
      </TableCell>
    </TableRow>
  );
}
