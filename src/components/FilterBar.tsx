import { Category, Style, Season, COLOR_OPTIONS, getCategoryLabel, getTypeOptions } from '../lib/supabase';

export interface Filters {
  category: Category | 'all';
  type: string;
  color: string;
  style: Style | 'all';
  season: Season | 'all';
  search: string;
}

interface FilterBarProps {
  filters: Filters;
  onChange: (filters: Filters) => void;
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

const colors = [
  { value: '', label: 'All', hex: '' },
  ...COLOR_OPTIONS,
];

const styles: { value: Style | 'all'; label: string }[] = [
  { value: 'all', label: 'Any Style' },
  { value: 'casual', label: 'Casual' },
  { value: 'basic', label: 'Basic' },
  { value: 'elegant', label: 'Elegant' },
  { value: 'classic', label: 'Classic' },
  { value: 'sporty', label: 'Sporty' },
  { value: 'streetwear', label: 'Streetwear' },
  { value: 'going out', label: 'Going Out' },
  { value: 'girly', label: 'Girly' },
  { value: 'romantic', label: 'Romantic' },
  { value: 'minimal', label: 'Minimal' },
  { value: 'business', label: 'Business' },
  { value: 'bohemian', label: 'Bohemian' },
  { value: 'edgy', label: 'Edgy' },
  { value: 'cozy', label: 'Cozy' },
];

const seasons: { value: Season | 'all'; label: string }[] = [
  { value: 'all', label: 'Any Season' },
  { value: 'spring', label: 'Spring' },
  { value: 'summer', label: 'Summer' },
  { value: 'fall', label: 'Fall' },
  { value: 'winter', label: 'Winter' },
  { value: 'all year', label: 'All Year' },
];

export function FilterBar({ filters, onChange }: FilterBarProps) {
  const typeOptions = filters.category === 'all' ? [] : getTypeOptions(filters.category);

  const handleCategoryChange = (category: Category | 'all') => {
    const nextTypeOptions = category === 'all' ? [] : getTypeOptions(category);
    const type = nextTypeOptions.includes(filters.type) ? filters.type : '';
    onChange({ ...filters, category, type });
  };

  return (
    <div className="space-y-5">
      {/* Category pills */}
      <div className="flex flex-wrap gap-1.5">
        {categories.map((cat) => (
          <button
            key={cat.value}
            onClick={() => handleCategoryChange(cat.value)}
            className={`text-[10px] tracking-[0.14em] uppercase px-3 py-1.5 transition-all duration-200 ${
              filters.category === cat.value
                ? 'bg-stone-800 text-white'
                : 'text-stone-400 hover:text-stone-700 hover:bg-stone-50'
            }`}
          >
            {cat.value === 'all' ? cat.label : getCategoryLabel(cat.value)}
          </button>
        ))}
      </div>

      {/* Secondary filters */}
      <div className="flex flex-wrap items-center gap-5">
        {/* Type */}
        {filters.category !== 'all' && (
          <select
            value={filters.type}
            onChange={(e) => onChange({ ...filters, type: e.target.value })}
            className="text-[10px] tracking-[0.12em] uppercase text-stone-500 border-0 border-b border-stone-200 bg-transparent pb-0.5 focus:outline-none focus:border-stone-500 cursor-pointer appearance-none"
          >
            <option value="">Any Type</option>
            {typeOptions.map((type) => (
              <option key={type} value={type}>{type}</option>
            ))}
          </select>
        )}

        {/* Color */}
        <details className="relative group">
          <summary className="flex items-center gap-1.5 text-[10px] tracking-[0.12em] uppercase text-stone-500 border-b border-stone-200 bg-transparent pb-0.5 cursor-pointer list-none focus:outline-none group-open:border-stone-500">
            <span
              className={`w-3 h-3 rounded-full border border-stone-200 ${
                colors.find((color) => color.value === filters.color)?.hex
                  ? ''
                  : 'bg-gradient-to-br from-stone-200 to-stone-400'
              }`}
              style={{ backgroundColor: colors.find((color) => color.value === filters.color)?.hex || undefined }}
            />
            {colors.find((color) => color.value === filters.color)?.label || 'All'}
          </summary>
          <div className="absolute left-0 top-full z-20 mt-2 min-w-32 bg-white border border-stone-100 shadow-sm py-1">
            {colors.map((c) => (
              <button
                key={c.value}
                type="button"
                onClick={(event) => {
                  onChange({ ...filters, color: c.value });
                  event.currentTarget.closest('details')?.removeAttribute('open');
                }}
                className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-[10px] tracking-[0.08em] uppercase transition-colors ${
                  filters.color === c.value
                    ? 'bg-stone-100 text-stone-700'
                    : 'text-stone-500 hover:bg-stone-50'
                }`}
              >
                <span
                  className={`w-3 h-3 shrink-0 rounded-full border border-stone-200 ${
                    c.hex ? '' : 'bg-gradient-to-br from-stone-200 to-stone-400'
                  }`}
                  style={c.hex ? { backgroundColor: c.hex } : {}}
                />
                {c.label}
              </button>
            ))}
          </div>
        </details>

        <div className="h-3 w-px bg-stone-200" />

        {/* Style */}
        <select
          value={filters.style}
          onChange={(e) => onChange({ ...filters, style: e.target.value as Style | 'all' })}
          className="text-[10px] tracking-[0.12em] uppercase text-stone-500 border-0 border-b border-stone-200 bg-transparent pb-0.5 focus:outline-none focus:border-stone-500 cursor-pointer appearance-none"
        >
          {styles.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>

        {/* Season */}
        <select
          value={filters.season}
          onChange={(e) => onChange({ ...filters, season: e.target.value as Season | 'all' })}
          className="text-[10px] tracking-[0.12em] uppercase text-stone-500 border-0 border-b border-stone-200 bg-transparent pb-0.5 focus:outline-none focus:border-stone-500 cursor-pointer appearance-none"
        >
          {seasons.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>

        {/* Search */}
        <div className="ml-auto">
          <input
            type="text"
            placeholder="Search..."
            value={filters.search}
            onChange={(e) => onChange({ ...filters, search: e.target.value })}
            className="text-[10px] text-stone-500 placeholder-stone-300 border-0 border-b border-stone-200 bg-transparent pb-0.5 w-32 focus:outline-none focus:border-stone-500 tracking-wide"
          />
        </div>
      </div>
    </div>
  );
}
