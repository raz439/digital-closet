/*
  # Create Wardrobe App Tables

  1. New Tables
    - `clothing_items`
      - `id` (uuid, primary key)
      - `user_id` (uuid, references auth.users)
      - `name` (text) - item display name
      - `category` (text) - tops, bottoms, dresses, outerwear, shoes, accessories, bags
      - `color` (text) - primary color
      - `style` (text) - casual, formal, streetwear, bohemian, minimalist, sporty
      - `season` (text) - spring, summer, fall, winter, all
      - `image_url` (text) - URL to clothing image
      - `brand` (text) - optional brand name
      - `notes` (text) - optional notes
      - `favorite` (boolean) - mark as favorite
      - `created_at` (timestamptz)
    - `outfits`
      - `id` (uuid, primary key)
      - `user_id` (uuid, references auth.users)
      - `name` (text) - outfit name
      - `occasion` (text) - casual, work, party, date, travel
      - `season` (text)
      - `created_at` (timestamptz)
    - `outfit_items`
      - `id` (uuid, primary key)
      - `outfit_id` (uuid, references outfits)
      - `clothing_item_id` (uuid, references clothing_items)
      - `position` (int) - display order

  2. Security
    - Enable RLS on all tables
    - Policies for authenticated users to manage their own data
    - Public read access for demo (unauthenticated can read all items)
*/

CREATE TABLE IF NOT EXISTS clothing_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'tops',
  color text NOT NULL DEFAULT 'neutral',
  style text NOT NULL DEFAULT 'casual',
  season text NOT NULL DEFAULT 'all',
  image_url text NOT NULL DEFAULT '',
  brand text DEFAULT '',
  notes text DEFAULT '',
  favorite boolean DEFAULT false,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE clothing_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view clothing items"
  ON clothing_items FOR SELECT
  USING (true);

CREATE POLICY "Authenticated users can insert own clothing items"
  ON clothing_items FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Authenticated users can update own clothing items"
  ON clothing_items FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Authenticated users can delete own clothing items"
  ON clothing_items FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS outfits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT '',
  occasion text DEFAULT 'casual',
  season text DEFAULT 'all',
  created_at timestamptz DEFAULT now()
);

ALTER TABLE outfits ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view outfits"
  ON outfits FOR SELECT
  USING (true);

CREATE POLICY "Authenticated users can insert own outfits"
  ON outfits FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Authenticated users can update own outfits"
  ON outfits FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Authenticated users can delete own outfits"
  ON outfits FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS outfit_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  outfit_id uuid NOT NULL REFERENCES outfits(id) ON DELETE CASCADE,
  clothing_item_id uuid NOT NULL REFERENCES clothing_items(id) ON DELETE CASCADE,
  position int DEFAULT 0
);

ALTER TABLE outfit_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view outfit items"
  ON outfit_items FOR SELECT
  USING (true);

CREATE POLICY "Authenticated users can insert outfit items"
  ON outfit_items FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM outfits
      WHERE outfits.id = outfit_id
      AND outfits.user_id = auth.uid()
    )
  );

CREATE POLICY "Authenticated users can update outfit items"
  ON outfit_items FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM outfits
      WHERE outfits.id = outfit_id
      AND outfits.user_id = auth.uid()
    )
  );

CREATE POLICY "Authenticated users can delete outfit items"
  ON outfit_items FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM outfits
      WHERE outfits.id = outfit_id
      AND outfits.user_id = auth.uid()
    )
  );

-- Closet starts empty. Users add their own items via the upload modal.
