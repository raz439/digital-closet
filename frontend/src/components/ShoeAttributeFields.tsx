import {
  Category,
  getBootLengthOptions,
  getHeelHeightOptions,
  getPatternOptions,
} from '../lib/wardrobe';
import { SelectDropdown } from './SelectDropdown';

interface ShoeAttributeFieldsProps {
  category: Category | '';
  subCategory: string;
  heelHeight: string;
  bootLength: string;
  pattern: string;
  onHeelChange: (value: string) => void;
  onBootLengthChange: (value: string) => void;
  onPatternChange: (value: string) => void;
}

export function ShoeAttributeFields({
  category,
  subCategory,
  heelHeight,
  bootLength,
  pattern,
  onHeelChange,
  onBootLengthChange,
  onPatternChange,
}: ShoeAttributeFieldsProps) {
  if (category !== 'shoes') return null;
  const fields = [
    {
      label: 'Heel Height',
      ariaLabel: 'Heel height',
      placeholder: 'Select heel height',
      value: heelHeight,
      options: getHeelHeightOptions(category, subCategory),
      onChange: onHeelChange,
    },
    {
      label: 'Pattern',
      ariaLabel: 'Pattern',
      placeholder: 'Select pattern',
      value: pattern,
      options: getPatternOptions(category, subCategory),
      onChange: onPatternChange,
    },
    {
      label: 'Boot Length',
      ariaLabel: 'Boot length',
      placeholder: 'Select boot length',
      value: bootLength,
      options: getBootLengthOptions(category, subCategory),
      onChange: onBootLengthChange,
    },
  ];
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {fields
        .filter((field) => field.options.length > 0)
        .map((field) => (
          <div key={field.ariaLabel} className="min-w-0">
            <label className="mb-1 block text-[9px] uppercase tracking-[0.16em] text-stone-400">
              {field.label}
            </label>
            <SelectDropdown
              value={field.value}
              onChange={field.onChange}
              options={[
                { value: '', label: field.placeholder },
                ...field.options.map((value) => ({ value, label: value })),
              ]}
              ariaLabel={field.ariaLabel}
              capitalizeOptions
              className="w-full text-[11px]"
            />
          </div>
        ))}
    </div>
  );
}
