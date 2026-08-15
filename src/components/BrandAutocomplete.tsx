import { useState } from 'react';

const BRANDS = [
  'Zara', 'H&M', 'Mango', 'Bershka', 'Pull&Bear', 'Stradivarius', 'Urbanica', 'Castro', 'Renuar',
  'Reserved', 'American Eagle', 'Aerie', 'FOX', 'Hoodies', 'Golf', 'Yanga', 'Terminal X', 'SHEIN',
  'ASOS', 'Tamnoon', 'Crazy Line', 'Golbary', 'H&O', 'Twentyfourseven', 'Twenty Six', 'Blueberry',
  'Miss Nori', 'Fashion Club', 'Adika', 'Addict', 'Edikted', 'Dé Rococo', "SACK'S", 'Dorin Frankfurt',
  'Roni Bar', 'Alef Alef', 'MOTHER OF ALL', 'Tres', 'ATA', 'Sample', 'Sugar & Spice', 'NOX',
  'Itay Brands', 'Nuni', 'Maya Geler', 'Sister M', 'Avivit', 'Outsiders', 'Story', 'One Project',
  'Factory 54', 'Factory 54 Outlet', 'Terminal X Brands House', 'FIX', 'Delta', 'Intima', 'Femina',
  'Jack Kuba', 'Bonita de Mas', "Levi's", 'Calvin Klein', 'Tommy Hilfiger', 'Diesel', 'Replay',
  'AllSaints', 'Scotch & Soda', 'G-Star RAW', 'Guess', 'Superdry', 'Lacoste', 'Nautica', 'Champion',
  'Converse', 'Vans', 'Dickies', 'Carhartt WIP', 'The North Face', 'Columbia', 'Timberland', 'Nike',
  'Adidas', 'Puma', 'New Balance', 'Reebok', 'Under Armour', 'Fabletics', 'Alo Yoga', 'ASICS',
  'On Running', 'Salomon', 'Adidas Originals', 'Nike Sportswear', 'New Era', 'Intimissimi',
  "Victoria's Secret", 'Triumph', 'Oysho', 'Massimo Dutti', 'Armani Exchange', 'Michael Kors',
  'Ralph Lauren', 'Tommy Jeans', 'Calvin Klein Jeans', 'Karl Lagerfeld', 'Zadig & Voltaire', 'ba&sh',
  'Ted Baker',
] as const;

interface BrandAutocompleteProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  className: string;
}

export function BrandAutocomplete({ value, onChange, placeholder, className }: BrandAutocompleteProps) {
  const [focused, setFocused] = useState(false);
  const query = value.trim().toLocaleLowerCase();
  const suggestions = query
    ? BRANDS.filter((brand) => brand.toLocaleLowerCase().startsWith(query))
    : [];

  return (
    <div className="relative">
      <input
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder={placeholder}
        className={className}
        autoComplete="off"
      />
      {focused && suggestions.length > 0 && (
        <div className="absolute left-0 right-0 top-full z-30 max-h-40 overflow-y-auto border border-stone-100 bg-white shadow-lg">
          {suggestions.map((brand) => (
            <button
              key={brand}
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                onChange(brand);
                setFocused(false);
              }}
              className="block w-full px-3 py-2 text-left text-[10px] text-stone-600 hover:bg-stone-50"
            >
              {brand}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
