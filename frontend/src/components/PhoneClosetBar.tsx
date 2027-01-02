import { useRef, useState, type ReactNode } from 'react';
import { Heart, Search, Shirt, SlidersHorizontal } from 'lucide-react';
import { useWears } from '../lib/auth';
import {
  CATEGORY_FILTERS,
  COLOR_FILTERS,
  DEFAULT_FILTERS,
  SEASON_FILTERS,
  SORT_ORDERS,
  STYLE_FILTERS,
  typeFilters,
  withCategory,
  type Filters,
} from '../lib/closetFilters';
import { categoryLabelFor, typeLabelFor } from '../lib/wears';
import { BottomSheet } from './BottomSheet';
import type { FilterBarProps } from './FilterBar';

interface PhoneClosetBarProps extends FilterBarProps {
  title: string;
  error: string | null;
  loading: boolean;
  total: number;
  shown: number;
  favoritesOnly: boolean;
  onFavoritesOnlyChange: (favoritesOnly: boolean) => void;
}

function Choices<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <ChoiceGroup label={label} className="flex flex-wrap gap-x-1.5 gap-y-2">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          aria-pressed={option.value === value}
          className={`h-10 rounded-full border px-3 ${
            option.value === value
              ? 'border-stone-800 bg-stone-800 text-white'
              : 'border-stone-300 text-stone-600'
          }`}
        >
          {option.label}
        </button>
      ))}
    </ChoiceGroup>
  );
}

function ChoiceGroup({
  label,
  className,
  children,
}: {
  label: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <div role="group" aria-label={label} className="mt-4 text-[13px]">
      <p className="mb-2.5 font-medium text-stone-800">{label}</p>
      <div className={className}>{children}</div>
    </div>
  );
}

/** The top of the closet on a phone. Its filters open in a window from below. */
export function PhoneClosetBar({
  title,
  error,
  loading,
  total,
  shown,
  favoritesOnly,
  onFavoritesOnlyChange,
  ownedTypes,
  filters,
  onChange,
  sort,
  onSortChange,
}: PhoneClosetBarProps) {
  const wears = useWears();
  const [open, setOpen] = useState(false);
  const categoriesTop = useRef<HTMLDivElement>(null);
  const set = (change: Partial<Filters>) => onChange({ ...filters, ...change });
  const types = typeFilters(wears, filters.category, ownedTypes);

  const inSheet = [
    !!filters.type,
    !!filters.color,
    filters.style !== 'all',
    filters.season !== 'all',
    sort !== 'newest',
  ].filter(Boolean).length;
  const filtered =
    !!filters.type ||
    !!filters.color ||
    !!filters.search ||
    [filters.category, filters.style, filters.season].some((value) => value !== 'all');

  return (
    <>
      <div className="-mx-2.5 grid h-[60px] grid-cols-[44px_1fr_44px] items-center text-center">
        <Shirt className="mx-auto h-5 w-5 text-stone-600" strokeWidth={1.5} />
        <div>
          <h1 className="text-[27px] font-normal leading-none text-stone-800">{title}</h1>
          <p className="mt-0.5 text-[12px] leading-[17px] text-stone-500">
            {loading
              ? 'Loading...'
              : shown === total
                ? `${total} piece${total === 1 ? '' : 's'}`
                : `${shown} of ${total}`}
            {filtered && (
              <button
                type="button"
                onClick={() => onChange(DEFAULT_FILTERS)}
                className="-my-3 px-2 py-3 text-stone-700 underline underline-offset-2"
              >
                Clear
              </button>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onFavoritesOnlyChange(!favoritesOnly)}
          aria-label="Show only favorites"
          aria-pressed={favoritesOnly}
          className="flex h-11 w-11 items-center justify-center"
        >
          <Heart
            className={`h-5 w-5 ${favoritesOnly ? 'fill-rose-400 text-rose-400' : 'text-stone-600'}`}
            strokeWidth={1.5}
          />
        </button>
      </div>
      {error && <p className="mb-2 text-center text-[13px] text-red-700">{error}</p>}

      <div className="flex gap-2">
        <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-md bg-stone-100 pl-3 text-stone-500 focus-within:ring-1 focus-within:ring-stone-500">
          <Search className="h-[17px] w-[17px] shrink-0" strokeWidth={1.5} />
          <input
            type="search"
            aria-label="Search"
            placeholder="Search your pieces"
            value={filters.search}
            onChange={(event) => set({ search: event.target.value })}
            className="h-full min-w-0 flex-1 bg-transparent text-[16px] text-stone-800 outline-none placeholder:text-[14px] placeholder:text-stone-500"
          />
        </label>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={inSheet ? `Filter and sort, ${inSheet} on` : 'Filter and sort'}
          className="relative flex h-11 w-11 items-center justify-center rounded-md border border-stone-300 text-stone-600"
        >
          <SlidersHorizontal className="h-5 w-5" strokeWidth={1.5} />
          {inSheet > 0 && (
            <span className="absolute -right-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-stone-800 text-[11px] font-medium text-white">
              {inSheet}
            </span>
          )}
        </button>
      </div>

      <div ref={categoriesTop} />
      <div className="sticky top-0 z-30 -mx-4 flex gap-5 overflow-x-auto border-b border-stone-100 bg-white px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {CATEGORY_FILTERS.map((category) => (
          <button
            key={category.value}
            type="button"
            onClick={(event) => {
              onChange(withCategory(filters, category.value, wears, ownedTypes));
              // Start the new list from its top.
              const top = categoriesTop.current?.getBoundingClientRect().top ?? 0;
              if (top < 0) window.scrollBy(0, top);
              event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center' });
            }}
            aria-pressed={filters.category === category.value}
            className={`h-[42px] shrink-0 whitespace-nowrap text-[13px] ${
              filters.category === category.value
                ? 'font-medium text-stone-900 shadow-[inset_0_-2px_#292524]'
                : 'text-stone-500'
            }`}
          >
            {category.value === 'all' ? category.label : categoryLabelFor(wears, category.value)}
          </button>
        ))}
      </div>

      {open && (
        <BottomSheet
          title="Filter and sort"
          onClose={() => setOpen(false)}
          footer={
            <div className="flex gap-2.5 border-t border-stone-100 px-4 pb-3.5 pt-2.5 text-[13px]">
              <button
                type="button"
                onClick={() => {
                  set({ type: '', color: '', style: 'all', season: 'all' });
                  onSortChange('newest');
                }}
                className="h-[46px] flex-1 rounded-md border border-stone-300 text-stone-600"
              >
                Clear all
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="h-[46px] flex-[2] rounded-md bg-stone-800 text-white"
              >
                Show {shown} piece{shown === 1 ? '' : 's'}
              </button>
            </div>
          }
        >
          <div className="px-4 pb-4">
            {filters.category !== 'all' && (
              <Choices
                label="Type"
                options={[
                  { value: '', label: 'Any Type' },
                  ...types.map((type) => ({ value: type, label: typeLabelFor(wears, type) })),
                ]}
                value={filters.type}
                onChange={(type) => set({ type })}
              />
            )}
            <ChoiceGroup label="Color" className="grid grid-cols-5 gap-x-0.5 gap-y-1">
              {COLOR_FILTERS.filter((color) => color.value).map((color) => {
                const chosen = filters.color === color.value;
                return (
                  <button
                    key={color.value}
                    type="button"
                    onClick={() => set({ color: chosen ? '' : color.value })}
                    aria-pressed={chosen}
                    className={`h-[58px] text-[12px] ${
                      chosen ? 'font-medium text-stone-900' : 'text-stone-600'
                    }`}
                  >
                    <span
                      className={`mx-auto mb-1 block h-7 w-7 rounded-full border border-stone-300 ${
                        chosen ? 'ring-2 ring-stone-800 ring-offset-2' : ''
                      }`}
                      style={{ backgroundColor: color.hex }}
                    />
                    {color.label}
                  </button>
                );
              })}
            </ChoiceGroup>
            <Choices
              label="Season"
              options={SEASON_FILTERS}
              value={filters.season}
              onChange={(season) => set({ season })}
            />
            <Choices
              label="Style"
              options={STYLE_FILTERS}
              value={filters.style}
              onChange={(style) => set({ style })}
            />
            <Choices label="Sort by" options={SORT_ORDERS} value={sort} onChange={onSortChange} />
          </div>
        </BottomSheet>
      )}
    </>
  );
}
