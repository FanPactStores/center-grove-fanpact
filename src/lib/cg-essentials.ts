/** Center Grove home tiles use current drive main photos, but link to the everyday shop. */
export type CGEssentialsTile = {
  label: string;
  category: string;
  productIds: string[];
  section: string;
  subcategories?: string[];
  segments?: string[];
  recommendedSegment?: string;
};

export const CG_ESSENTIALS_TILES: CGEssentialsTile[] = [
  { label: "Laundry", category: "home-living", section: "Household", subcategories: ["Laundry"], productIds: ["CM-HH-0014", "CM-HH-0016", "CM-HH-0017", "CM-HH-0018"] },
  { label: "Cleaning & Paper", category: "home-living", section: "Household", subcategories: ["Cleaning Supplies", "Paper Products"], productIds: ["CM-HH-0001", "CM-HH-0003", "CM-HH-0006", "CM-HH-0007"] },
  { label: "Kitchen & Dish", category: "kitchen-dining", section: "Household", segments: ["Dish", "Dishwasher", "Food storage"], productIds: ["CM-HH-0009", "CM-HH-0011", "CM-HH-0010"], recommendedSegment: "Food storage" },
  { label: "Oral Care", category: "beauty-personal-care", section: "Body Care", subcategories: ["Toothpaste", "Oral Care (mouthwash, toothbrushes, floss)"], productIds: ["CM-HB-0036", "CM-HB-0040", "CM-HB-0043", "CM-HB-0046"] },
  { label: "Body Care", category: "beauty-personal-care", section: "Body Care", subcategories: ["Deodorants & Antiperspirants", "Body Wash", "Bar & Hand Soap"], productIds: ["CM-HB-0001", "CM-HB-0005", "CM-HB-0013", "CM-HB-0020"] },
  { label: "Hair Care", category: "beauty-personal-care", section: "Hair Care", productIds: ["CM-HB-0102", "CM-HB-0109", "CM-HB-0097", "CM-HB-0094"] },
  { label: "Skin Care", category: "beauty-personal-care", section: "Face & Skin", subcategories: ["Skin Care"], productIds: ["CM-HB-0123", "CM-HB-0134", "CM-HB-0135", "CM-HB-0133"] },
  { label: "Vitamins & Wellness", category: "health-wellness", section: "Health Care", subcategories: ["Vitamins & Supplements"], productIds: ["CM-HC-0012", "CM-HC-0014", "CM-HC-0017", "CM-HC-0019"] },
  { label: "First Aid & Medicine", category: "health-wellness", section: "Health Care", subcategories: ["First Aid & Medicine Cabinet"], productIds: ["CM-HC-0001", "CM-HC-0004", "CM-HC-0006", "CM-HC-0005"] },
  { label: "Baby", category: "baby-kids", section: "Baby", productIds: ["CM-HB-0170", "CM-HB-0175", "CM-HB-0176", "CM-HB-0178"] },
  { label: "Coffee & Tea", category: "food-beverage", section: "Coffee & Tea", productIds: ["CM-GR-0001", "CM-GR-0002", "CM-GR-0003", "CM-GR-0006"] },
];

export const CG_ESSENTIALS_CELLS = 4;

/** Public photo metadata only: no prices, suppliers, contributions or family data. */
export type CGEssentialsProduct = {
  product_id: string;
  brand: string;
  product_name: string;
  drive_section: string;
  drive_subcategory: string;
  drive_segment: string;
  is_recommended_pick: boolean;
  best_value_rank: number | null;
  image_url: string | null;
};

/** Listed products first; missing images use a different brand from the same tile group. */
export function essentialsTileCells<P extends CGEssentialsProduct>(
  tile: CGEssentialsTile,
  products: P[],
  imageOf: (product: P) => string | undefined = (product) => product.image_url ?? undefined,
): Array<{ product: P; image: string } | null> {
  const brandOf = (product: P) => product.brand.trim().toLocaleLowerCase();
  const cellOf = (product: P | undefined) => {
    if (!product || !brandOf(product)) return null;
    const image = imageOf(product);
    return image?.startsWith("/") ? { product, image } : null;
  };
  const ranked = [...products].sort((a, b) =>
    Number(b.is_recommended_pick) - Number(a.is_recommended_pick) ||
    (a.best_value_rank || 999) - (b.best_value_rank || 999) || a.product_id.localeCompare(b.product_id));
  const cells = tile.productIds.map((id) => cellOf(products.find((p) => p.product_id === id)));
  if (tile.recommendedSegment) {
    cells.push(cellOf(ranked.find((p) => p.drive_section === tile.section &&
      p.drive_segment === tile.recommendedSegment && p.is_recommended_pick && cellOf(p))));
  }
  while (cells.length < CG_ESSENTIALS_CELLS) cells.push(null);
  const brands = new Set<string>();
  const ids = new Set<string>();
  for (let i = 0; i < cells.length; i += 1) {
    const cell = cells[i];
    if (!cell) continue;
    const brand = brandOf(cell.product);
    if (brands.has(brand)) cells[i] = null;
    else { brands.add(brand); ids.add(cell.product.product_id); }
  }
  for (let i = 0; i < CG_ESSENTIALS_CELLS; i += 1) {
    if (cells[i]) continue;
    const product = ranked.find((p) => p.drive_section === tile.section &&
      (!tile.subcategories || tile.subcategories.includes(p.drive_subcategory) || p.drive_segment === tile.recommendedSegment) &&
      (!tile.segments || tile.segments.includes(p.drive_segment)) &&
      !brands.has(brandOf(p)) && !ids.has(p.product_id) && cellOf(p));
    const cell = cellOf(product);
    cells[i] = cell;
    if (cell) { brands.add(brandOf(cell.product)); ids.add(cell.product.product_id); }
  }
  return cells.slice(0, CG_ESSENTIALS_CELLS);
}
