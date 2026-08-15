import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

interface ClothingTags {
  category: string;
  subCategory: string;
  colors: string[];
  pattern: string;
  fit: string;
  sleeveLength: string;
  style: string;
  season: string;
}

interface ImageAnalysisResponse {
  tags: ClothingTags;
}

// Mock AI analysis function - provides realistic placeholder results
// This simulates what the AI would return without requiring external API calls
function mockAnalyzeImage(imageUrl: string): ClothingTags {
  // Generate deterministic but varied results based on image URL
  // This makes testing feel more realistic
  const hash = imageUrl.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
  const seed = hash % 100;

  const categories: string[] = ['tops', 'bottoms', 'dresses', 'outerwear', 'shoes', 'accessories'];
  const categoryIndex = seed % categories.length;
  const category = categories[categoryIndex];

  // Category-specific subCategories
  const subCategories: Record<string, string[]> = {
    tops: ['t-shirt', 'blouse', 'sweater', 'tank top', 'cardigan', 'button-up'],
    bottoms: ['jeans', 'trousers', 'skirt', 'shorts', 'leggings', 'culottes'],
    dresses: ['maxi dress', 'midi dress', 'mini dress', 'shirt dress', 'wrap dress'],
    outerwear: ['blazer', 'jacket', 'coat', 'vest', 'trench coat'],
    shoes: ['sneakers', 'boots', 'heels', 'flats', 'sandals', 'loafers'],
    accessories: ['bag', 'scarf', 'belt', 'hat', 'watch', 'jewelry'],
  };

  const subCategoryOptions = subCategories[category] || ['item'];
  const subCategory = subCategoryOptions[(seed * 7) % subCategoryOptions.length];

  // Realistic color combinations
  const colorSets: string[][] = [
    ['black'],
    ['white'],
    ['blue'],
    ['black', 'white'],
    ['beige', 'cream'],
    ['blue', 'white'],
    ['gray', 'black'],
    ['pink', 'cream'],
    ['blue', 'white'],
    ['brown', 'beige'],
    ['green', 'cream'],
    ['red', 'black'],
    ['nude'],
    ['silver'],
    ['purple'],
  ];

  const colors = colorSets[(seed * 3) % colorSets.length];

  // Patterns
  const patterns: string[] = ['solid', 'striped', 'plaid', 'floral', 'geometric', 'dots', 'solid', 'solid'];
  const pattern = patterns[(seed * 5) % patterns.length];

  // Fit options
  const fits: string[] = ['slim', 'regular', 'loose', 'oversized', 'fitted', 'relaxed'];
  const fit = fits[(seed * 11) % fits.length];

  // Sleeve length based on category
  const sleeveOptions: Record<string, string[]> = {
    tops: ['sleeveless', 'short', '3/4', 'long'],
    dresses: ['sleeveless', 'short', 'long'],
    outerwear: ['long', '3/4'],
    accessories: ['none'],
    shoes: ['none'],
    bottoms: ['none'],
  };
  const sleeveLength = (sleeveOptions[category] || ['long'])[seed % (sleeveOptions[category]?.length || 1)];

  // Style
  const styles: string[] = ['minimalist', 'casual', 'formal', 'streetwear', 'bohemian', 'sporty'];
  const style = styles[(seed * 13) % styles.length];

  // Season
  const seasons: string[] = ['spring', 'summer', 'fall', 'winter', 'all'];
  const season = seasons[(seed * 17) % seasons.length];

  return {
    category,
    subCategory,
    colors,
    pattern,
    fit,
    sleeveLength,
    style,
    season,
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const { image_url } = await req.json();

    if (!image_url || typeof image_url !== "string") {
      return new Response(
        JSON.stringify({ error: "Image URL is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Use mock AI analysis instead of OpenAI
    const tags = mockAnalyzeImage(image_url);

    const result: ImageAnalysisResponse = { tags };

    return new Response(
      JSON.stringify(result),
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
