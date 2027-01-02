import type { Style, Season } from '../lib/wardrobe';
import {
  CATEGORY_FILTERS,
  COLOR_FILTERS,
  SEASON_FILTERS,
  SORT_ORDERS,
  STYLE_FILTERS,
  typeFilters,
  withCategory,
  type Filters,
  type SortOrder,
} from '../lib/closetFilters';
import { SelectDropdown } from './SelectDropdown';
import { useWears } from '../lib/auth';
import { categoryLabelFor, typeLabelFor } from '../lib/wears';

export interface FilterBarProps {
  /** The types of the user's pieces, always offered in the filter. */
  ownedTypes: (string | undefined)[];
  filters: Filters;
  onChange: (filters: Filters) => void;
  sort: SortOrder;
  onSortChange: (sort: SortOrder) => void;
}

export function FilterBar({ ownedTypes, filters, onChange, sort, onSortChange }: FilterBarProps) {
  const wears = useWears();
  const typeOptions = typeFilters(wears, filters.category, ownedTypes);

  return (
    <div className="space-y-5">
      {/* Category pills */}
      <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
        {CATEGORY_FILTERS.map((cat) => (
          <button
            key={cat.value}
            onClick={() => onChange(withCategory(filters, cat.value, wears, ownedTypes))}
            className={`shrink-0 whitespace-nowrap px-3 py-1.5 text-[10px] uppercase tracking-[0.14em] transition-all duration-200 touch:py-2.5 ${
              filters.category === cat.value
                ? 'bg-stone-800 text-white'
                : 'text-stone-400 hover:bg-stone-50 hover:text-stone-700'
            }`}
          >
            {cat.value === 'all' ? cat.label : categoryLabelFor(wears, cat.value)}
          </button>
        ))}
      </div>

      {/* Secondary filters */}
      <div className="flex flex-wrap items-center gap-3 sm:gap-5">
        {/* Type */}
        {filters.category !== 'all' && (
          <SelectDropdown
            value={filters.type}
            onChange={(type) => onChange({ ...filters, type })}
            options={[
              { value: '', label: 'Any Type' },
              ...typeOptions.map((type) => ({ value: type, label: typeLabelFor(wears, type) })),
            ]}
            ariaLabel="Filter by type"
            className="text-[10px] uppercase tracking-[0.12em]"
          />
        )}

        {/* Color */}
        <SelectDropdown
          value={filters.color}
          onChange={(color) => onChange({ ...filters, color })}
          options={COLOR_FILTERS.map(({ value, label }) => ({ value, label }))}
          ariaLabel="Filter by color"
          className="text-[10px] uppercase tracking-[0.12em]"
          renderOption={(option) => {
            const color = COLOR_FILTERS.find((candidate) => candidate.value === option.value);
            return (
              <span className="flex items-center gap-2">
                <span
                  className={`h-3 w-3 shrink-0 rounded-full border border-stone-200 ${
                    color?.hex ? '' : 'bg-gradient-to-br from-stone-200 to-stone-400'
                  }`}
                  style={color?.hex ? { backgroundColor: color.hex } : {}}
                />
                {option.label}
              </span>
            );
          }}
        />

        <div className="hidden h-3 w-px bg-stone-200 sm:block" />

        {/* Style */}
        <SelectDropdown
          value={filters.style}
          onChange={(style) => onChange({ ...filters, style: style as Style | 'all' })}
          options={STYLE_FILTERS}
          ariaLabel="Filter by style"
          className="text-[10px] uppercase tracking-[0.12em]"
        />

        {/* Season */}
        <SelectDropdown
          value={filters.season}
          onChange={(season) => onChange({ ...filters, season: season as Season | 'all' })}
          options={SEASON_FILTERS}
          ariaLabel="Filter by season"
          className="text-[10px] uppercase tracking-[0.12em]"
        />

        <div className="hidden h-3 w-px bg-stone-200 sm:block" />

        {/* Sort */}
        <SelectDropdown
          value={sort}
          onChange={(value) => onSortChange(value as SortOrder)}
          options={SORT_ORDERS}
          ariaLabel="Sort pieces"
          className="text-[10px] uppercase tracking-[0.12em]"
        />

        {/* Search */}
        <div className="min-w-[8rem] flex-1 sm:ml-auto sm:flex-none">
          <input
            type="text"
            placeholder="Search..."
            value={filters.search}
            onChange={(e) => onChange({ ...filters, search: e.target.value })}
            className="w-full border-0 border-b border-stone-200 bg-transparent pb-0.5 text-[10px] tracking-wide text-stone-500 placeholder-stone-300 focus:border-stone-500 focus:outline-none sm:w-32"
          />
        </div>
      </div>
    </div>
  );
}
