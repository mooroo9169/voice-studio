import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/client/components/ui/select";

export interface SelectOption {
  value: string;
  label: string;
  hint?: string;
}

/** A labelled select over plain string options. */
export function SimpleSelect({
  value,
  onValueChange,
  options,
  label,
  testId,
  className,
  disabled,
  id,
}: {
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  label: string;
  testId?: string;
  className?: string;
  disabled?: boolean;
  id?: string;
}) {
  return (
    <Select
      items={options.map((o) => ({ value: o.value, label: o.label }))}
      value={value}
      onValueChange={(next) => {
        if (next !== null) onValueChange(String(next));
      }}
      disabled={disabled}
    >
      <SelectTrigger id={id} aria-label={label} data-testid={testId} className={className ?? "w-full"}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
            {option.hint ? <span className="text-muted-foreground"> · {option.hint}</span> : null}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
