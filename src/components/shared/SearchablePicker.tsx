import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronsUpDown, Search } from "lucide-react";
import { normalizeName } from "@/lib/portal-registration";

export type PickerOption = {
  id: string;
  name: string;
  detail: string;
  searchFields?: string[];
};

export function SearchablePicker({
  label,
  placeholder,
  options,
  value,
  onChange,
  disabled,
}: {
  label: string;
  placeholder: string;
  options: PickerOption[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1);
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const highlighted = useRef<HTMLButtonElement>(null);
  const selected = options.find((option) => option.id === value);
  const terms = normalizeName(query).split(" ").filter(Boolean);
  const matches = options.filter((option) => {
    const text = normalizeName(
      [option.name, option.detail, ...(option.searchFields ?? [])].join(" "),
    );
    return terms.every((term) => text.includes(term));
  });
  function close() {
    setOpen(false);
    setQuery("");
    setActive(-1);
  }
  function select(option: PickerOption) {
    onChange(option.id);
    close();
    trigger.current?.focus();
  }
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  useEffect(() => {
    highlighted.current?.scrollIntoView?.({ block: "nearest" });
  }, [active]);
  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((index) =>
        matches.length
          ? index < 0
            ? step === 1
              ? 0
              : matches.length - 1
            : (index + step + matches.length) % matches.length
          : -1,
      );
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (matches[active]) select(matches[active]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
      trigger.current?.focus();
    }
  }
  const visible = open && !disabled;
  return (
    <div
      className="space-y-1"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) close();
      }}
    >
      <label htmlFor={id + "-trigger"} className="block text-sm font-medium">
        {label}
      </label>
      <button
        id={id + "-trigger"}
        ref={trigger}
        type="button"
        aria-label={label}
        aria-describedby={id + "-selection"}
        aria-expanded={visible}
        aria-controls={visible ? id + "-panel" : undefined}
        disabled={disabled}
        onClick={() => {
          if (open) close();
          else setOpen(true);
        }}
        className="flex w-full items-center justify-between gap-2 rounded-md border bg-background p-2.5 text-left text-sm focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
      >
        <span
          id={id + "-selection"}
          className={selected ? "min-w-0 break-words" : "text-muted-foreground"}
        >
          {selected ? selected.name + " · " + selected.detail : placeholder}
        </span>
        <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>
      {visible && (
        <div id={id + "-panel"} className="rounded-md border bg-popover p-2 shadow-sm">
          <div className="relative">
            <Search
              className="absolute left-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              ref={input}
              role="combobox"
              aria-label={"Search " + label.toLowerCase()}
              aria-autocomplete="list"
              aria-expanded="true"
              aria-controls={id + "-list"}
              aria-activedescendant={matches[active] ? id + "-option-" + active : undefined}
              className="w-full rounded-md border bg-background py-2 pl-8 pr-2 text-sm"
              placeholder={placeholder}
              autoComplete="off"
              value={query}
              onChange={(event) => {
                setActive(-1);
                setQuery(event.target.value);
              }}
              onKeyDown={keyDown}
            />
          </div>
          <div
            role="listbox"
            id={id + "-list"}
            aria-label={label + " results"}
            className="mt-1 max-h-44 overflow-y-auto"
          >
            {matches.map((option, index) => (
              <button
                type="button"
                role="option"
                tabIndex={-1}
                id={id + "-option-" + index}
                key={option.id}
                ref={index === active ? highlighted : undefined}
                aria-selected={option.id === value}
                className={
                  "flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-accent " +
                  (index === active ? "bg-accent" : "")
                }
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => select(option)}
              >
                <span className="min-w-0 break-words">
                  <span className="block font-medium">{option.name}</span>
                  <span className="block text-xs text-muted-foreground">{option.detail}</span>
                </span>
                {option.id === value && (
                  <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />
                )}
              </button>
            ))}
          </div>
          {matches.length === 0 && (
            <p role="status" className="p-2 text-sm text-muted-foreground">
              No matching records.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
