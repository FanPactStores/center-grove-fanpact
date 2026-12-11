/**
 * Center Grove "Everyday Essentials" tiles: which everyday products belong to
 * each tile and which four photos it shows. Pure rules, no images or browser APIs.
 */
export type CGEssentialsTile = {
  label: string;
  /** The everyday category the tile links to. */
  category: string;
  /** The tile's products inside that category: by subcategory, and by a word in the name when given. */
  subcategories: string[];
  nameIncludes?: string;
};

export const CG_ESSENTIALS_TILES: CGEssentialsTile[] = [
  { label: "Laundry", category: "home-living", subcategories: ["laundry"] },
  { label: "Paper & Cleaning", category: "home-living", subcategories: ["paper-goods", "cleaning"] },
  { label: "Dishwashing", category: "kitchen-dining", subcategories: ["gadgets"], nameIncludes: "dish" },
  { label: "Pet Treats & Food", category: "pet-supplies", subcategories: ["dog-food", "cat-food", "treats-toys"] },
  { label: "Oral Care", category: "beauty-personal-care", subcategories: ["oral-care"] },
  { label: "Vitamins & Wellness", category: "health-wellness", subcategories: ["vitamins"] },
  { label: "Sports Drinks", category: "food-beverage", subcategories: ["sports-drinks"] },
  { label: "Snacks & Pantry", category: "food-beverage", subcategories: ["snacks", "pantry"] },
  { label: "Charging & Cables", category: "electronics", subcategories: ["accessories"] },
  { label: "Coffee & Tea", category: "food-beverage", subcategories: ["coffee-tea"] },
];

export const CG_ESSENTIALS_CELLS = 4;

type ProductLike = { slug: string; name: string; category: string; subcategory: string };

/**
 * The four cells of a tile: the first four of its products that have a photo,
 * in catalog order. Missing ones are null (shown as a neutral cell).
 */
export function essentialsTileCells<P extends ProductLike>(
  tile: CGEssentialsTile,
  products: P[],
  imageOf: (product: P) => string | undefined,
): Array<{ product: P; image: string } | null> {
  const word = tile.nameIncludes?.toLowerCase();
  const cells: Array<{ product: P; image: string } | null> = [];
  for (const product of products) {
    if (cells.length === CG_ESSENTIALS_CELLS) break;
    if (product.category !== tile.category || !tile.subcategories.includes(product.subcategory)) continue;
    if (word && !product.name.toLowerCase().includes(word)) continue;
    const image = imageOf(product);
    if (image) cells.push({ product, image });
  }
  while (cells.length < CG_ESSENTIALS_CELLS) cells.push(null);
  return cells;
}
