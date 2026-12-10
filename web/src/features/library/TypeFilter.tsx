import { FILTERS, type FilterKey } from './groupLibrary';

/** Type filter chips (MASTER §3.3): one scrollable row, the chosen chip pressed. */
export function TypeFilter({
  value,
  onChange,
}: {
  value: FilterKey;
  onChange: (key: FilterKey) => void;
}) {
  return (
    <div className="lib-chips" role="group" aria-label="Filter by type">
      {FILTERS.map((f) => (
        <button
          key={f.key}
          type="button"
          className="lib-chip"
          aria-pressed={value === f.key}
          onClick={() => onChange(f.key)}
        >
          {f.label}
        </button>
      ))}
    </div>
  );
}
