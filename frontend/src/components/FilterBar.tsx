import { Category, Style, Season, COLOR_OPTIONS, STYLE_OPTIONS } from '../lib/wardrobe';
import { SelectDropdown } from './SelectDropdown';
import { useWears } from '../lib/auth';
import { categoryLabelFor, typeLabelFor, typesFor } from '../lib/wears';

export interface Filters {
  category: Category | 'all';
  type: string;
  color: string;
  style: Style | 'all';
  season: Season | 'all';
  search: string;
}

export type SortOrder = 'newest' | 'oldest' | 'name';

interface FilterBarProps {
  /** The types of the user's pieces, always offered in the filter. */
  ownedTypes: (string | undefined)[];
  filters: Filters;
  onChange: (filters: Filters) => void;
  sort: SortOrder;
  onSortChange: (sort: SortOrder) => void;
}

const categories: { value: Category | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'tops', label: 'Tops' },
  { value: 'bottoms', label: 'Bottoms' },
  { value: 'dresses', label: 'Dresses & Jumpsuits' },
  { value: 'knitwear', label: 'Knitwear & Sweatshirts' },
  { value: 'jackets-coats', label: 'Jackets & Coats' },
  { value: 'shoes', label: 'Shoes' },
  { value: 'bags', label: 'Bags' },
  { value: 'accessories', label: 'Accessories' },
];

const colors = [{ value: '', label: 'All', hex: '' }, ...COLOR_OPTIONS];

const styles: { value: Style | 'all'; label: string }[] = [
  { value: 'all', label: 'Any Style' },
  ...STYLE_OPTIONS.map((style) => ({
    value: style,
    label: style.replace(/\b\w/g, (letter) => letter.toUpperCase()),
  })),
];

const seasons: { value: Season | 'all'; label: string }[] = [
  { value: 'all', label: 'Any Season' },
  { value: 'spring', label: 'Spring' },
  { value: 'summer', label: 'Summer' },
  { value: 'fall', label: 'Fall' },
  { value: 'winter', label: 'Winter' },
  { value: 'all year', label: 'All Year' },
];

const sortOrders: { value: SortOrder; label: string }[] = [
  { value: 'newest', label: 'Newest First' },
  { value: 'oldest', label: 'Oldest First' },
  { value: 'name', label: 'Name A–Z' },
];

export function FilterBar({ ownedTypes, filters, onChange, sort, onSortChange }: FilterBarProps) {
  const wears = useWears();
  const typeOptions =
    filters.category === 'all' ? [] : typesFor(wears, filters.category, ownedTypes);

  const handleCategoryChange = (category: Category | 'all') => {
    const nextTypeOptions = category === 'all' ? [] : typesFor(wears, category, ownedTypes);
    const type = nextTypeOptions.includes(filters.type) ? filters.type : '';
    onChange({ ...filters, category, type });
  };

  return (
    <div className="space-y-5">
      {/* Category pills */}
      <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
        {categories.map((cat) => (
          <button
            key={cat.value}
            onClick={() => handleCategoryChange(cat.value)}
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
          options={colors.map(({ value, label }) => ({ value, label }))}
          ariaLabel="Filter by color"
          className="text-[10px] uppercase tracking-[0.12em]"
          renderOption={(option) => {
            const color = colors.find((candidate) => candidate.value === option.value);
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
          options={styles}
          ariaLabel="Filter by style"
          className="text-[10px] uppercase tracking-[0.12em]"
        />

        {/* Season */}
        <SelectDropdown
          value={filters.season}
          onChange={(season) => onChange({ ...filters, season: season as Season | 'all' })}
          options={seasons}
          ariaLabel="Filter by season"
          className="text-[10px] uppercase tracking-[0.12em]"
        />

        <div className="hidden h-3 w-px bg-stone-200 sm:block" />

        {/* Sort */}
        <SelectDropdown
          value={sort}
          onChange={(value) => onSortChange(value as SortOrder)}
          options={sortOrders}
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
