import { Category, Style, Season, getCategoryLabel } from '../lib/supabase';

export interface Filters {
  category: Category | 'all';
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
  { value: 'white', label: 'White', hex: '#F5F5F0' },
  { value: 'black', label: 'Black', hex: '#1C1C1C' },
  { value: 'cream', label: 'Cream', hex: '#F0EBE0' },
  { value: 'beige', label: 'Beige', hex: '#D4C5B0' },
  { value: 'brown', label: 'Brown', hex: '#8B6B47' },
  { value: 'blue', label: 'Blue', hex: '#5B8DB8' },
  { value: 'green', label: 'Green', hex: '#6B8F71' },
  { value: 'pink', label: 'Pink', hex: '#E8A5A5' },
  { value: 'red', label: 'Red', hex: '#C0453B' },
  { value: 'orange', label: 'Orange', hex: '#D9823B' },
  { value: 'yellow', label: 'Yellow', hex: '#E8CC6B' },
  { value: 'gold', label: 'Gold', hex: '#C9A84C' },
  { value: 'gray', label: 'Gray', hex: '#9B9B9B' },
  { value: 'nude', label: 'Nude', hex: '#D9B8A3' },
  { value: 'silver', label: 'Silver', hex: '#C0C0C0' },
  { value: 'purple', label: 'Purple', hex: '#9B7BA8' },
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
  return (
    <div className="space-y-5">
      {/* Category pills */}
      <div className="flex flex-wrap gap-1.5">
        {categories.map((cat) => (
          <button
            key={cat.value}
            onClick={() => onChange({ ...filters, category: cat.value })}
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
        {/* Color swatches */}
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] text-stone-400 tracking-[0.12em] uppercase mr-0.5">Color</span>
          {colors.map((c) => (
            <button
              key={c.value}
              onClick={() => onChange({ ...filters, color: c.value })}
              title={c.label}
              className={`w-4 h-4 rounded-full border transition-all duration-150 ${
                filters.color === c.value
                  ? 'border-stone-500 scale-125'
                  : 'border-stone-200 hover:border-stone-400'
              } ${!c.hex ? 'bg-gradient-to-br from-stone-200 to-stone-400' : ''}`}
              style={c.hex ? { backgroundColor: c.hex } : {}}
            />
          ))}
        </div>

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
