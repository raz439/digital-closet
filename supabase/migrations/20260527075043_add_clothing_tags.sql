/*
  # Add AI tagging fields to clothing_items

  1. New Columns
    - `sub_category` (text) - specific type within category (e.g., "t-shirt", "jeans")
    - `colors` (text[]) - array of dominant colors
    - `pattern` (text) - pattern type (solid, striped, plaid, etc.)
    - `fit` (text) - fit type (slim, regular, loose, etc.)
    - `sleeve_length` (text) - sleeve length (sleeveless, short, long, etc.)
    - `neckline` (text) - neckline type (crew, v-neck, etc.)

  2. Modified Tables
    - `clothing_items` - added 6 new columns for detailed tagging

  3. Notes
    - All columns are nullable with sensible defaults
    - Existing rows will have default values
    - `color` column is kept for backward compatibility; `colors` is the new array field
*/

DO $$
BEGIN
  -- Add sub_category column
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'clothing_items' AND column_name = 'sub_category'
  ) THEN
    ALTER TABLE clothing_items ADD COLUMN sub_category text DEFAULT '';
  END IF;

  -- Add colors column (array type)
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'clothing_items' AND column_name = 'colors'
  ) THEN
    ALTER TABLE clothing_items ADD COLUMN colors text[] DEFAULT ARRAY['neutral']::text[];
  END IF;

  -- Add pattern column
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'clothing_items' AND column_name = 'pattern'
  ) THEN
    ALTER TABLE clothing_items ADD COLUMN pattern text DEFAULT 'solid';
  END IF;

  -- Add fit column
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'clothing_items' AND column_name = 'fit'
  ) THEN
    ALTER TABLE clothing_items ADD COLUMN fit text DEFAULT 'regular';
  END IF;

  -- Add sleeve_length column
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'clothing_items' AND column_name = 'sleeve_length'
  ) THEN
    ALTER TABLE clothing_items ADD COLUMN sleeve_length text DEFAULT 'long';
  END IF;

  -- Add neckline column
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'clothing_items' AND column_name = 'neckline'
  ) THEN
    ALTER TABLE clothing_items ADD COLUMN neckline text DEFAULT 'crew';
  END IF;
END $$;
