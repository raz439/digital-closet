import { KeyboardEvent, ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { createPortal } from 'react-dom';

export interface SelectDropdownOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface SharedSelectDropdownProps {
  options: readonly SelectDropdownOption[];
  className?: string;
  disabled?: boolean;
  ariaLabel?: string;
  capitalizeOptions?: boolean;
  renderOption?: (option: SelectDropdownOption) => ReactNode;
}

type SelectDropdownProps = SharedSelectDropdownProps &
  (
    | {
        value: string | undefined;
        onChange: (value: string) => void;
        values?: never;
        onValuesChange?: never;
        placeholder?: never;
      }
    | {
        value?: never;
        onChange?: never;
        values: readonly string[];
        onValuesChange: (values: string[]) => void;
        placeholder: string;
      }
  );

interface MenuPosition {
  left: number;
  top?: number;
  bottom?: number;
  minWidth: number;
}

export function SelectDropdown({
  value,
  options,
  onChange,
  values,
  onValuesChange,
  placeholder,
  className = '',
  disabled = false,
  ariaLabel,
  capitalizeOptions = false,
  renderOption,
}: SelectDropdownProps) {
  const currentValue = value ?? '';
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [menuPosition, setMenuPosition] = useState<MenuPosition | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();
  const selectedIndex = options.findIndex((option) =>
    values !== undefined ? values.includes(option.value) : option.value === currentValue,
  );
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : options[0];
  // Preserve historical stored values while displaying the approved short labels.
  const optionLabel = (option: SelectDropdownOption) => {
    const labels: Record<string, Record<string, string>> = {
      'Item length': {
        'knee length': 'knee',
        '3/4 length': '3/4',
        'ankle length': 'ankle',
        'full length': 'full',
      },
      'Sleeve length': { 'short sleeve': 'short', 'long sleeve': 'long' },
      Rise: { 'low rise': 'low', 'mid rise': 'mid', 'high rise': 'high' },
      'Heel height': { 'low heel': 'low', 'mid heel': 'mid', 'high heel': 'high' },
    };
    return labels[ariaLabel || '']?.[option.value] ?? option.label;
  };

  useEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const roomBelow = window.innerHeight - rect.bottom;
      const openAbove = roomBelow < 250 && rect.top > roomBelow;
      setMenuPosition({
        left: Math.min(rect.left, Math.max(8, window.innerWidth - rect.width - 8)),
        minWidth: rect.width,
        ...(openAbove ? { bottom: window.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 }),
      });
    };
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!triggerRef.current?.contains(target) && !menuRef.current?.contains(target))
        setOpen(false);
    };

    updatePosition();
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open || activeIndex < 0) return;
    menuRef.current
      ?.querySelector<HTMLButtonElement>(`[data-option-index="${activeIndex}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  const moveActive = (direction: 1 | -1) => {
    if (options.length === 0) return;
    let next = activeIndex >= 0 ? activeIndex : selectedIndex;
    for (let attempts = 0; attempts < options.length; attempts += 1) {
      next = (next + direction + options.length) % options.length;
      if (!options[next].disabled) {
        setActiveIndex(next);
        return;
      }
    }
  };

  const selectOption = (option: SelectDropdownOption) => {
    if (option.disabled) return;
    if (values !== undefined) {
      onValuesChange(
        values.includes(option.value)
          ? values.filter((value) => value !== option.value)
          : [...values, option.value],
      );
    } else {
      onChange(option.value);
      setOpen(false);
    }
    triggerRef.current?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
      } else {
        moveActive(event.key === 'ArrowDown' ? 1 : -1);
      }
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (open && activeIndex >= 0) selectOption(options[activeIndex]);
      else {
        setOpen(true);
        setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
      }
      return;
    }
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
    }
    if (event.key === 'Tab') setOpen(false);
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={() => {
          setOpen((current) => !current);
          setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
        }}
        onKeyDown={handleKeyDown}
        className={`flex min-h-9 items-center justify-between gap-3 rounded-[5px] border border-stone-200 bg-white px-3 py-2 text-left text-stone-600 outline-none transition-colors hover:border-stone-300 focus:border-stone-400 disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
      >
        <span className={`min-w-0 truncate ${capitalizeOptions ? 'capitalize' : ''}`}>
          {values !== undefined
            ? values.length > 0
              ? values
                  .map((value) => options.find((option) => option.value === value)?.label ?? value)
                  .join(', ')
              : placeholder
            : selectedOption
              ? renderOption
                ? renderOption(selectedOption)
                : optionLabel(selectedOption)
              : ''}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-stone-400 transition-transform ${open ? 'rotate-180' : ''}`}
          strokeWidth={1.5}
        />
      </button>

      {open &&
        menuPosition &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-multiselectable={values !== undefined ? true : undefined}
            aria-label={ariaLabel}
            className="fixed z-[500] max-h-60 w-max max-w-[calc(100vw-1rem)] overflow-y-auto rounded-[5px] border border-stone-200 bg-white py-1 shadow-[0_10px_30px_rgba(28,25,23,0.10)]"
            style={menuPosition}
          >
            {options.map((option, index) => {
              const selected =
                values !== undefined
                  ? values.includes(option.value)
                  : option.value === currentValue;
              const active = index === activeIndex;
              return (
                <button
                  key={`${option.value}-${index}`}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  disabled={option.disabled}
                  data-option-index={index}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => selectOption(option)}
                  className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-[11px] tracking-wide text-stone-600 outline-none transition-colors disabled:opacity-40 ${
                    active ? 'bg-stone-50' : 'bg-white'
                  } ${capitalizeOptions ? 'capitalize' : ''}`}
                >
                  <span className="flex-1 whitespace-nowrap">
                    {renderOption ? renderOption(option) : optionLabel(option)}
                  </span>
                  <Check
                    className={`h-3.5 w-3.5 shrink-0 text-stone-700 ${selected ? 'opacity-100' : 'opacity-0'}`}
                    strokeWidth={1.5}
                  />
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}
