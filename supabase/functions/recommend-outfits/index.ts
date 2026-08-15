import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

// Types
interface ClothingItem {
  id: string;
  name: string;
  category: string;
  color: string;
  style: string;
  season: string;
  image_url: string;
  brand: string | null;
  sub_category: string | null;
  colors: string[] | null;
  pattern: string | null;
  fit: string | null;
  sleeve_length: string | null;
}

interface OutfitCombo {
  items: ClothingItem[];
  score: number;
  breakdown: {
    colorCompatibility: number;
    styleCompatibility: number;
    seasonMatch: number;
    patternBalance: number;
    categoryBalance: number;
  };
}

// Color harmony rules
const COLOR_HARMONY: Record<string, string[]> = {
  black: ["black", "white", "cream", "beige", "gray", "blue", "red", "gold", "pink", "green"],
  white: ["black", "white", "cream", "beige", "blue", "pink", "green", "red", "gold", "nude"],
  blue: ["white", "cream", "blue", "gray", "brown", "pink", "beige", "nude"],
  gray: ["black", "white", "gray", "blue", "pink", "red", "cream", "silver"],
  beige: ["black", "white", "cream", "beige", "brown", "green", "pink", "blue", "nude"],
  brown: ["white", "cream", "beige", "brown", "green", "blue", "pink", "gray", "nude"],
  cream: ["black", "white", "cream", "beige", "brown", "pink", "green", "gold", "nude"],
  pink: ["black", "white", "gray", "beige", "cream", "pink", "blue", "purple", "nude"],
  red: ["black", "white", "cream", "beige", "gray", "blue", "nude"],
  green: ["white", "cream", "beige", "brown", "green", "gray", "nude"],
  yellow: ["black", "white", "gray", "beige", "cream", "blue", "nude"],
  gold: ["black", "white", "cream", "beige", "brown", "pink", "red", "nude"],
  nude: ["black", "white", "cream", "beige", "brown", "blue", "pink", "gold", "silver"],
  silver: ["black", "white", "blue", "gray", "pink", "purple", "nude"],
  purple: ["white", "cream", "beige", "gray", "pink", "blue", "silver"],
};

// Style compatibility matrix
const STYLE_COMPATIBILITY: Record<string, string[]> = {
  casual: ["casual", "minimalist", "streetwear", "sporty"],
  minimalist: ["minimalist", "casual", "formal", "preppy"],
  formal: ["formal", "minimalist", "preppy"],
  streetwear: ["streetwear", "casual", "edgy", "sporty"],
  bohemian: ["bohemian", "casual", "romantic"],
  sporty: ["sporty", "casual", "streetwear"],
  preppy: ["preppy", "casual", "minimalist", "formal"],
  romantic: ["romantic", "bohemian", "casual", "feminine"],
  edgy: ["edgy", "streetwear", "casual"],
};

// Required outfit categories for a complete outfit
const COMPLETE_OUTFIT_CATEGORIES = {
  required: ["tops", "bottoms"],
  optional: ["outerwear", "shoes", "accessories", "bags", "dresses"],
};

// Season priority (higher = better match)
const SEASON_PRIORITY: Record<string, Record<string, number>> = {
  spring: { spring: 1.0, all: 0.7, fall: 0.3 },
  summer: { summer: 1.0, all: 0.7, spring: 0.3 },
  fall: { fall: 1.0, all: 0.7, winter: 0.5, spring: 0.3 },
  winter: { winter: 1.0, all: 0.7, fall: 0.5 },
  all: { all: 1.0, spring: 0.8, summer: 0.8, fall: 0.8, winter: 0.8 },
};

function scoreColorCompatibility(items: ClothingItem[]): number {
  const allColors = items.flatMap((item) => {
    const colors: string[] = [];
    if (item.colors && item.colors.length > 0) {
      colors.push(...item.colors);
    } else if (item.color) {
      colors.push(item.color);
    }
    return colors;
  });

  if (allColors.length === 0) return 0.5;
  if (allColors.length === 1) return 0.8;

  let harmonyScore = 0;
  let comparisons = 0;

  for (let i = 0; i < allColors.length; i++) {
    for (let j = i + 1; j < allColors.length; j++) {
      const c1 = allColors[i].toLowerCase();
      const c2 = allColors[j].toLowerCase();

      const harmonious = COLOR_HARMONY[c1] || [];
      if (harmonious.includes(c2)) harmonyScore += 1;
      else if (c1 === c2) harmonyScore += 0.7; // Same color is okay but not ideal
      else harmonyScore += 0.2; // Clashing colors get low score

      comparisons++;
    }
  }

  return comparisons > 0 ? harmonyScore / comparisons : 0.5;
}

function scoreStyleCompatibility(items: ClothingItem[]): number {
  const styles = items.map((i) => i.style?.toLowerCase()).filter(Boolean);
  if (styles.length === 0) return 0.5;

  let compatibilityScore = 0;
  let comparisons = 0;

  for (let i = 0; i < styles.length; i++) {
    for (let j = i + 1; j < styles.length; j++) {
      const s1 = styles[i];
      const s2 = styles[j];

      const compatible = STYLE_COMPATIBILITY[s1] || [];
      if (compatible.includes(s2) || s1 === s2) compatibilityScore += 1;
      else compatibilityScore += 0.2;

      comparisons++;
    }
  }

  return comparisons > 0 ? compatibilityScore / comparisons : 0.5;
}

function scoreSeasonMatch(items: ClothingItem[], targetSeason: string): number {
  const seasons = items.map((i) => i.season?.toLowerCase()).filter(Boolean);
  if (seasons.length === 0) return 0.5;

  const seasonScores = seasons.map((s) => {
    const priority = SEASON_PRIORITY[targetSeason.toLowerCase()] || SEASON_PRIORITY.all;
    return priority[s] || 0.3;
  });

  return seasonScores.reduce((a, b) => a + b, 0) / seasonScores.length;
}

function scorePatternBalance(items: ClothingItem[]): number {
  const patterns = items.map((i) => i.pattern?.toLowerCase()).filter(Boolean);
  if (patterns.length === 0) return 0.8; // No patterns is fine

  const statementPatterns = ["floral", "plaid", "striped", "geometric", "animal print", "tie-dye", "dots"];
  const solidCount = patterns.filter((p) => p === "solid").length;
  const statementCount = patterns.filter((p) => statementPatterns.includes(p)).length;

  // Best balance: 1 statement piece + rest solid
  if (statementCount === 1 && solidCount >= 1) return 1.0;
  if (statementCount === 0 && patterns.every((p) => p === "solid")) return 0.9;
  if (statementCount === 1) return 0.85;
  if (statementCount === 2) return 0.6; // Two patterns can clash
  if (statementCount > 2) return 0.3; // Too many patterns

  return 0.7;
}

function scoreCategoryBalance(items: ClothingItem[]): number {
  const categories = items.map((i) => i.category?.toLowerCase());

  // Check if dress-based outfit
  const hasDress = categories.includes("dresses");

  if (hasDress) {
    // Dress-based: dress + shoes is complete, + outerwear/accessories is better
    const hasShoes = categories.includes("shoes");
    const hasOuterwear = categories.includes("outerwear");
    const hasAccessories = categories.includes("accessories") || categories.includes("bags");

    let score = 0;
    const otherCategories = categories.filter((c) => c !== "dresses");

    // No tops/bottoms with dress is correct
    if (!categories.includes("tops") && !categories.includes("bottoms")) score += 0.3;
    if (hasShoes) score += 0.3;
    if (hasOuterwear) score += 0.2;
    if (hasAccessories) score += 0.1;
    if (otherCategories.length <= 4) score += 0.1; // Not too cluttered

    return Math.min(score, 1);
  }

  // Non-dress outfit: needs tops + bottoms
  const hasTop = categories.includes("tops");
  const hasBottom = categories.includes("bottoms");
  const hasShoes = categories.includes("shoes");
  const hasOuterwear = categories.includes("outerwear");
  const hasAccessories = categories.includes("accessories") || categories.includes("bags");

  if (!hasTop || !hasBottom) return 0; // Incomplete outfit

  let score = 0.4; // Base for having top + bottom
  if (hasShoes) score += 0.25;
  if (hasOuterwear) score += 0.15;
  if (hasAccessories) score += 0.1;
  if (categories.length <= 5) score += 0.1; // Not too cluttered

  return Math.min(score, 1);
}

function generateOutfits(
  items: ClothingItem[],
  targetSeason: string,
  maxOutfits: number = 5
): OutfitCombo[] {
  const tops = items.filter((i) => i.category === "tops");
  const bottoms = items.filter((i) => i.category === "bottoms");
  const dresses = items.filter((i) => i.category === "dresses");
  const outerwear = items.filter((i) => i.category === "outerwear");
  const shoes = items.filter((i) => i.category === "shoes");
  const accessories = items.filter((i) => i.category === "accessories");
  const bags = items.filter((i) => i.category === "bags");

  const candidates: OutfitCombo[] = [];

  // Generate dress-based outfits
  for (const dress of dresses) {
    for (const shoe of shoes.length > 0 ? shoes : [null]) {
      for (const outer of outerwear.length > 0 ? [...outerwear, null] : [null]) {
        const outfitItems = [dress, shoe, outer].filter(Boolean) as ClothingItem[];

        if (outfitItems.length < 2) continue;

        const breakdown = {
          colorCompatibility: scoreColorCompatibility(outfitItems),
          styleCompatibility: scoreStyleCompatibility(outfitItems),
          seasonMatch: scoreSeasonMatch(outfitItems, targetSeason),
          patternBalance: scorePatternBalance(outfitItems),
          categoryBalance: scoreCategoryBalance(outfitItems),
        };

        const score =
          breakdown.colorCompatibility * 0.25 +
          breakdown.styleCompatibility * 0.2 +
          breakdown.seasonMatch * 0.2 +
          breakdown.patternBalance * 0.15 +
          breakdown.categoryBalance * 0.2;

        candidates.push({ items: outfitItems, score, breakdown });
      }
    }
  }

  // Generate top + bottom based outfits
  for (const top of tops) {
    for (const bottom of bottoms) {
      for (const shoe of shoes.length > 0 ? shoes : [null]) {
        for (const outer of outerwear.length > 0 ? [...outerwear, null] : [null]) {
          const outfitItems = [top, bottom, shoe, outer].filter(Boolean) as ClothingItem[];

          const breakdown = {
            colorCompatibility: scoreColorCompatibility(outfitItems),
            styleCompatibility: scoreStyleCompatibility(outfitItems),
            seasonMatch: scoreSeasonMatch(outfitItems, targetSeason),
            patternBalance: scorePatternBalance(outfitItems),
            categoryBalance: scoreCategoryBalance(outfitItems),
          };

          const score =
            breakdown.colorCompatibility * 0.25 +
            breakdown.styleCompatibility * 0.2 +
            breakdown.seasonMatch * 0.2 +
            breakdown.patternBalance * 0.15 +
            breakdown.categoryBalance * 0.2;

          candidates.push({ items: outfitItems, score, breakdown });
        }
      }
    }
  }

  // Sort by score and return top N
  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, maxOutfits);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const supabase = createClient(supabaseUrl, supabaseKey);

    const { user_id, season = "all", limit = 5 } = await req.json();

    if (!user_id) {
      return new Response(
        JSON.stringify({ error: "User ID is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Fetch user's clothing items
    const { data: items, error: fetchError } = await supabase
      .from("clothing_items")
      .select("*")
      .eq("user_id", user_id);

    if (fetchError) {
      throw new Error(`Failed to fetch items: ${fetchError.message}`);
    }

    if (!items || items.length < 2) {
      return new Response(
        JSON.stringify({
          outfits: [],
          message: "Need at least 2 items to generate outfits",
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Filter items by season if specified
    const seasonItems =
      season === "all"
        ? items
        : items.filter(
            (i) =>
              i.season?.toLowerCase() === season.toLowerCase() ||
              i.season?.toLowerCase() === "all"
          );

    if (seasonItems.length < 2) {
      return new Response(
        JSON.stringify({
          outfits: [],
          message: `Not enough items for ${season} season`,
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const outfits = generateOutfits(seasonItems, season, limit);

    return new Response(
      JSON.stringify({ outfits, total_items: items.length }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
