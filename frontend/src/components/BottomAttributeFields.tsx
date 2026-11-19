import {
  Category,
  getFitOptions,
  getItemLengthOptions,
  getPatternOptions,
  getRiseOptions,
  getTextureMaterialOptions,
} from '../lib/supabase';
import { SelectDropdown } from './SelectDropdown';

interface BottomAttributeFieldsProps {
  category: Category | '';
  subCategory: string;
  fit: string | undefined;
  itemLength: string;
  rise: string;
  pattern: string;
  textureMaterial: string[];
  onFitChange: (value: string) => void;
  onLengthChange: (value: string) => void;
  onRiseChange: (value: string) => void;
  onPatternChange: (value: string) => void;
  onTextureChange: (values: string[]) => void;
}

export function BottomAttributeFields({
  category,
  subCategory,
  fit,
  itemLength,
  rise,
  pattern,
  textureMaterial,
  onFitChange,
  onLengthChange,
  onRiseChange,
  onPatternChange,
  onTextureChange,
}: BottomAttributeFieldsProps) {
  if (category !== 'bottoms') return null;
  const fields = [
    {
      label: subCategory === 'Jeans' ? 'Fit / Cut' : 'Fit',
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
      label: 'Rise',
      ariaLabel: 'Rise',
      placeholder: 'Select rise',
      value: rise,
      options: getRiseOptions(category, subCategory),
      onChange: onRiseChange,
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
  const textures = getTextureMaterialOptions(category, subCategory);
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
      {textures.length > 0 && (
        <div className="min-w-0">
          <label className="mb-1 block text-[9px] uppercase tracking-[0.16em] text-stone-400">
            Texture / Material
          </label>
          <SelectDropdown
            values={textureMaterial}
            onValuesChange={onTextureChange}
            placeholder="Select Texture / Material"
            options={textures.map((value) => ({ value, label: value }))}
            ariaLabel="Texture / material"
            capitalizeOptions
            className="w-full text-[11px]"
          />
        </div>
      )}
    </div>
  );
}
