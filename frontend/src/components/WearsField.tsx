import type { Wears } from '../lib/api';

const options: { value: Wears; label: string }[] = [
  { value: 'womens', label: "Women's" },
  { value: 'mens', label: "Men's" },
  { value: 'both', label: 'Both' },
];

export function WearsField({
  value,
  onChange,
  error,
}: {
  value: Wears | null;
  onChange: (value: Wears) => void;
  error?: string;
}) {
  return (
    <fieldset>
      <legend className="mb-2 block text-[9px] uppercase tracking-[0.16em] text-stone-400">
        Which clothes do you wear?
      </legend>
      <div className="grid grid-cols-3 gap-2">
        {options.map((option) => (
          <label
            key={option.value}
            className={`cursor-pointer border py-2 text-center text-[11px] transition-colors focus-within:ring-1 focus-within:ring-stone-400 ${
              value === option.value
                ? 'border-stone-800 bg-stone-800 text-white'
                : 'border-stone-200 text-stone-600 hover:border-stone-400'
            }`}
          >
            <input
              type="radio"
              name="wears"
              className="sr-only"
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
      {error && <p className="mt-1 text-[10px] text-red-700">{error}</p>}
    </fieldset>
  );
}
