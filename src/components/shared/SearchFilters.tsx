import { Search } from "lucide-react";

import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";

export function SearchFilters({
  query,
  onQueryChange,
  placeholder = "Search",
  status,
  onStatusChange,
  statusOptions,
  statusLabel = "Status",
}: {
  query: string;
  onQueryChange: (value: string) => void;
  placeholder?: string;
  status?: string | undefined;
  onStatusChange?: ((value: string) => void) | undefined;
  statusOptions?: readonly string[] | undefined;
  statusLabel?: string;
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <div className="relative flex-1">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          type="search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          className="bg-card pl-9"
        />
      </div>
      {statusOptions && onStatusChange && (
        <Select value={status ?? "all"} onValueChange={onStatusChange}>
          <SelectTrigger className="bg-card sm:w-52" aria-label={statusLabel}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All {statusLabel.toLowerCase()}</SelectItem>
            {statusOptions.map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}
