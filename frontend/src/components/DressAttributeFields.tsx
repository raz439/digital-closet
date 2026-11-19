import {
  Category,
  getFitOptions,
  getItemLengthOptions,
  getPatternOptions,
  getShoulderNeckOptions,
  getSleeveOptions,
  getTextureMaterialOptions,
} from '../lib/supabase';
import { SelectDropdown } from './SelectDropdown';

interface DressAttributeFieldsProps {
  category: Category | '';
  subCategory: string;
  fit: string | undefined;
  itemLength: string;
  sleeveLength: string;
  shoulderNeckStyle: string;
  pattern: string;
  textureMaterial: string[];
  onFitChange: (value: string) => void;
  onLengthChange: (value: string) => void;
  onSleeveChange: (value: string) => void;
  onShoulderChange: (value: string) => void;
  onPatternChange: (value: string) => void;
  onTextureChange: (values: string[]) => void;
}

export function DressAttributeFields({
  category,
  subCategory,
  fit,
  itemLength,
  sleeveLength,
  shoulderNeckStyle,
  pattern,
  textureMaterial,
  onFitChange,
  onLengthChange,
  onSleeveChange,
  onShoulderChange,
  onPatternChange,
  onTextureChange,
}: DressAttributeFieldsProps) {
  if (category !== 'dresses') return null;
  const fields = [
    {
      label: 'Fit',
      ariaLabel: 'Fit',
      placeholder: 'Select fit',
      value: fit,
      options: getFitOptions(category, subCategory),
      onChange: onFitChange,
    },
    {
      label: 'Length',
      ariaLabel: 'Item length',
      placeholder: 'Select length',
      value: itemLength,
      options: getItemLengthOptions(category, subCategory),
      onChange: onLengthChange,
    },
    {
      label: 'Sleeve Length',
      ariaLabel: 'Sleeve length',
      placeholder: 'Select sleeve length',
      value: sleeveLength,
      options: getSleeveOptions(category, subCategory),
      onChange: onSleeveChange,
    },
    {
      label: 'Shoulder / Neck Style',
      ariaLabel: 'Shoulder / neck style',
      placeholder: 'Select shoulder / neck style',
      value: shoulderNeckStyle,
      options: getShoulderNeckOptions(category, subCategory),
      onChange: onShoulderChange,
    },
    {
      label: 'Pattern',
      ariaLabel: 'Pattern',
      placeholder: 'Select pattern',
      value: pattern,
      options: getPatternOptions(category, subCategory),
      onChange: onPatternChange,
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
      <div className="min-w-0">
        <label className="mb-1 block text-[9px] uppercase tracking-[0.16em] text-stone-400">
          Texture / Material
        </label>
        <SelectDropdown
          values={textureMaterial}
          onValuesChange={onTextureChange}
          placeholder="Select Texture / Material"
          options={getTextureMaterialOptions(category, subCategory).map((value) => ({
            value,
            label: value,
          }))}
          ariaLabel="Texture / material"
          capitalizeOptions
          className="w-full text-[11px]"
        />
      </div>
    </div>
  );
}
