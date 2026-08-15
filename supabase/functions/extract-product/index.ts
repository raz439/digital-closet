import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

interface ProductData {
  title: string;
  brand: string;
  image_url: string;
  source: string;
}

const BRAND_PATTERNS: Record<string, string> = {
  "zara.com": "Zara",
  "hm.com": "H&M",
  "asos.com": "ASOS",
  "mango.com": "Mango",
  "cos.com": "COS",
  "massimodutti.com": "Massimo Dutti",
  "pullandbear.com": "Pull&Bear",
  "bershka.com": "Bershka",
  "stradivarius.com": "Stradivarius",
  "forever21.com": "Forever 21",
  "uniqlo.com": "Uniqlo",
  "nordstrom.com": "Nordstrom",
  "net-a-porter.com": "NET-A-PORTER",
  "farfetch.com": "Farfetch",
  "saksfifthavenue.com": "Saks",
  "revolve.com": "Revolve",
  "shopbop.com": "Shopbop",
  "aritzia.com": "Aritzia",
  "everlane.com": "Everlane",
  "reformation.com": "Reformation",
  "anthropologie.com": "Anthropologie",
  "urbanoutfitters.com": "Urban Outfitters",
  "freepeople.com": "Free People",
  "madewell.com": "Madewell",
  "jcrew.com": "J.Crew",
  "gap.com": "Gap",
  "oldnavy.com": "Old Navy",
  "bananarepublic.com": "Banana Republic",
  "abercrombie.com": "Abercrombie",
  "victoriassecret.com": "Victoria's Secret",
  "zappos.com": "Zappos",
  "lulus.com": "Lulus",
  "cottonon.com": "Cotton On",
};

function extractBrandFromUrl(url: string): string {
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    for (const [domain, brand] of Object.entries(BRAND_PATTERNS)) {
      if (hostname.includes(domain)) return brand;
    }
    const parts = hostname.replace("www.", "").split(".");
    if (parts.length > 0 && parts[0] !== "shop" && parts[0] !== "store") {
      return parts[0].charAt(0).toUpperCase() + parts[0].slice(1);
    }
    return "";
  } catch {
    return "";
  }
}

function extractFromHtml(html: string, url: string): ProductData {
  const brand = extractBrandFromUrl(url);

  // Extract title from og:title, then <title>, then <h1>
  let title = "";
  const ogTitleMatch = html.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i)
    || html.match(/<meta[^>]*content=["']([^"']+)["'][^>]*property=["']og:title["']/i);
  if (ogTitleMatch) title = ogTitleMatch[1];

  if (!title) {
    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    if (titleMatch) title = titleMatch[1];
  }

  // Clean up title: remove brand suffixes, separators, site names
  title = title
    .replace(/\s*[|\-–—]\s*(Zara|H&M|ASOS|Mango|COS|Official Site|Online Store|.*?\.com).*$/i, "")
    .replace(/\s*\|\s*.*$/g, "")
    .replace(/\s+-\s+.*$/g, "")
    .trim();

  if (!title) {
    const h1Match = html.match(/<h1[^>]*>([^<]+)<\/h1>/i);
    if (h1Match) title = h1Match[1].trim();
  }

  // Extract image from og:image, then twitter:image, then product image patterns
  let imageUrl = "";
  const ogImageMatch = html.match(/<meta[^>]*property=["']og:image["'][^>]*content=["']([^"']+)["']/i)
    || html.match(/<meta[^>]*content=["']([^"']+)["'][^>]*property=["']og:image["']/i);
  if (ogImageMatch) imageUrl = ogImageMatch[1];

  if (!imageUrl) {
    const twitterImageMatch = html.match(/<meta[^>]*name=["']twitter:image["'][^>]*content=["']([^"']+)["']/i)
      || html.match(/<meta[^>]*content=["']([^"']+)["'][^>]*name=["']twitter:image["']/i);
    if (twitterImageMatch) imageUrl = twitterImageMatch[1];
  }

  // Try JSON-LD structured data for product image
  if (!imageUrl) {
    const jsonLdMatches = html.match(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
    if (jsonLdMatches) {
      for (const match of jsonLdMatches) {
        try {
          const jsonStr = match.replace(/<script[^>]*>/i, "").replace(/<\/script>/i, "");
          const json = JSON.parse(jsonStr);
          const productData = Array.isArray(json) ? json.find((j: any) => j["@type"] === "Product") : json;
          if (productData?.image) {
            imageUrl = Array.isArray(productData.image) ? productData.image[0] : productData.image;
            break;
          }
        } catch { /* skip invalid JSON-LD */ }
      }
    }
  }

  // Try product image class patterns
  if (!imageUrl) {
    const productImgPatterns = [
      /<img[^>]*class=["'][^"']*product[^"']*image[^"']*["'][^>]*src=["']([^"']+)["']/i,
      /<img[^>]*class=["'][^"']*product-image[^"']*["'][^>]*src=["']([^"']+)["']/i,
      /<img[^>]*id=["'][^"']*product[^"']*image[^"']*["'][^>]*src=["']([^"']+)["']/i,
      /<img[^>]*data-testid=["'][^"']*product[^"']*image[^"']*["'][^>]*src=["']([^"']+)["']/i,
      /<img[^>]*class=["'][^"']*media-gallery__image[^"']*["'][^>]*src=["']([^"']+)["']/i,
    ];
    for (const pattern of productImgPatterns) {
      const match = html.match(pattern);
      if (match) { imageUrl = match[1]; break; }
    }
  }

  // Make relative URLs absolute
  if (imageUrl && !imageUrl.startsWith("http")) {
    try {
      const base = new URL(url);
      imageUrl = new URL(imageUrl, base.origin).href;
    } catch { /* leave as-is */ }
  }

  // Try to get a cleaner product image URL by modifying known CDN patterns
  // Many fashion sites use CDN URLs with size params — try to get larger/cleaner versions
  if (imageUrl) {
    // Zara: replace thumbnail path with full image
    imageUrl = imageUrl.replace(/\/w\/\d+\//, "/w/1024/");
    // H&M: try to get larger version
    imageUrl = imageUrl.replace(/size=\d+/, "size=1024");
    // ASOS: try to get larger version
    imageUrl = imageUrl.replace(/\$S\$|\$M\$|\$L\$/g, "$XL$");
    // General: remove small size hints
    imageUrl = imageUrl.replace(/[?&](w|h|width|height)=\d+/g, "");
    imageUrl = imageUrl.replace(/_s\.jpg/i, "_xl.jpg");
    imageUrl = imageUrl.replace(/_m\.jpg/i, "_xl.jpg");
    imageUrl = imageUrl.replace(/_thumb/i, "");
  }

  const source = new URL(url).hostname.replace("www.", "");

  return {
    title: title || "Untitled Piece",
    brand,
    image_url: imageUrl,
    source,
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const { url } = await req.json();

    if (!url || typeof url !== "string") {
      return new Response(
        JSON.stringify({ error: "URL is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Validate URL
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      return new Response(
        JSON.stringify({ error: "Invalid URL format" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Fetch the page
    const response = await fetch(parsedUrl.href, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
      redirect: "follow",
    });

    if (!response.ok) {
      return new Response(
        JSON.stringify({ error: `Failed to fetch page (${response.status})` }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const html = await response.text();
    const product = extractFromHtml(html, parsedUrl.href);

    return new Response(
      JSON.stringify(product),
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
