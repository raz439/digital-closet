/*
  # Add product URL reference field

  1. New Columns
    - `product_url` (text) - Optional product page URL for reference
    - `has_image` (boolean) - Flag indicating if item has an image

  2. Modified Tables
    - `clothing_items` - added product_url and has_image columns

  3. Notes
    - product_url is nullable and stored for reference purposes
    - has_image helps filter items that still need photos
    - Defaults ensure existing rows work correctly
*/

DO $$
BEGIN
  -- Add product_url column
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'clothing_items' AND column_name = 'product_url'
  ) THEN
    ALTER TABLE clothing_items ADD COLUMN product_url text DEFAULT '';
  END IF;

  -- Add has_image column
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'clothing_items' AND column_name = 'has_image'
  ) THEN
    ALTER TABLE clothing_items ADD COLUMN has_image boolean DEFAULT false;
  END IF;
END $$;

-- Update has_image for existing rows
UPDATE clothing_items 
SET has_image = true 
WHERE image_url IS NOT NULL AND image_url != '';
