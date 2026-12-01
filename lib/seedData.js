// Legacy sample catalog. Loaded only by an explicit demo action. Existing
// stored products are never classified or migrated based on these IDs/names.
const diapers = [
  ["seed-1", "Care Baby", "Large Pack / Best", "NB", 84],
  ["seed-2", "Care Baby", "Large Pack / Best", "S", 70],
  ["seed-3", "Care Baby", "Large Pack / Best", "M", 56],
  ["seed-4", "Care Baby", "Large Pack / Best", "L", 50],
  ["seed-5", "Care Baby", "Large Pack / Best", "XL", 44],
  ["seed-6", "Care Baby", "Large Pack / Best", "XXL", 38],
  ["seed-7", "Care Baby", "Large Pack / Best", "XXXL", 35],

  ["seed-8", "Molfix", "Best", "NB", 84],
  ["seed-9", "Molfix", "Best", "S", 64],
  ["seed-10", "Molfix", "Best", "M", 56],
  ["seed-11", "Molfix", "Best", "L", 50],
  ["seed-12", "Molfix", "Best", "XL", 44],
  ["seed-13", "Molfix", "Best", "XXL", 38],

  ["seed-14", "Care Baby", "Large Pack / Standard", "S", 96],
  ["seed-15", "Care Baby", "Large Pack / Standard", "M", 88],
  ["seed-16", "Care Baby", "Large Pack / Standard", "L", 80],
  ["seed-17", "Care Baby", "Large Pack / Standard", "XL", 72],
  ["seed-18", "Care Baby", "Large Pack / Standard", "XXL", 60],

  ["seed-19", "Langot", "Good", "S", 92],
  ["seed-20", "Langot", "Good", "M", 84],
  ["seed-21", "Langot", "Good", "L", 70],
  ["seed-22", "Langot", "Good", "XXL", 70],

  ["seed-23", "Guddu", "Good", "S", 48],
  ["seed-24", "Guddu", "Good", "M", 44],
  ["seed-25", "Guddu", "Good", "L", 40],
  ["seed-26", "Guddu", "Good", "XL", 36],

  ["seed-27", "Rompers", "Good", "S", 48],
  ["seed-28", "Rompers", "Good", "M", 44],
  ["seed-29", "Rompers", "Good", "L", 40],
  ["seed-30", "Rompers", "Good", "XL", 36],

  ["seed-31", "Rocket", "Good", "S", 46],
  ["seed-32", "Rocket", "Good", "M", 88],
  ["seed-33", "Rocket", "Good", "L", 80],
  ["seed-34", "Rocket", "Good", "XL", 72],
  ["seed-35", "Rocket", "Good", "XXL", 52],

  ["seed-36", "Tifel", "Good", "S", 48],
  ["seed-37", "Tifel", "Good", "M", 44],
  ["seed-38", "Tifel", "Good", "L", 40],
  ["seed-39", "Tifel", "Good", "XL", 36],
  ["seed-40", "Tifel", "Good", "XXL", 30],

  ["seed-41", "Nana", "Medium", "NB", 50],
  ["seed-42", "Nana", "Medium", "S", 44],
  ["seed-43", "Nana", "Medium", "M", 44],
  ["seed-44", "Nana", "Medium", "L", 40],
  ["seed-45", "Nana", "Medium", "XL", 36],
  ["seed-46", "Nana", "Medium", "XXL", 30],

  ["seed-47", "Nana", "Large Pack / Medium", "XL", 72],
  ["seed-48", "Nana", "Large Pack / Medium", "XXL", 60],

  ["seed-49", "Good Care", "Medium", "M", 84],
  ["seed-50", "Good Care", "Medium", "L", 72],
  ["seed-51", "Good Care", "Medium", "XL", 60],
  ["seed-52", "Good Care", "Medium", "XXL", 56],

  ["seed-53", "Bona Papa", "Medium", "S", 46],
  ["seed-54", "Bona Papa", "Medium", "M", 88],
  ["seed-55", "Bona Papa", "Medium", "L", 80],
  ["seed-56", "Bona Papa", "Medium", "XL", 72],

  ["seed-57", "Dry Pex", "Medium", "XXXL", 40],

  ["seed-58", "Adult Pamper - Rahat", "Adult", "", 90],

  ["seed-59", "Adult Pamper - SmartCare", "Adult", "", 95],
];

// [id, name, category, price, note]
const other = [
  ["seed-60", "Pond Face Wash", "Skincare", 550, ""],
  ["seed-61", "Blenca", "Skincare", 550, ""],
  ["seed-62", "Johnson Soap", "Skincare", 250, ""],
  ["seed-63", "Baby Fruit Feeding", "Feeding", 250, ""],
  ["seed-64", "Vaseline Song", "Skincare", 300, ""],
  ["seed-65", "Hair Shay - Small", "Skincare", 350, ""],
  ["seed-66", "Hair Shay - Big", "Skincare", 450, ""],
  ["seed-67", "Camera Pad", "Pads", 150, "range seen 120-150, verify"],
  ["seed-68", "Cleopatra Pad", "Pads", 190, "range seen 180-200, verify"],
  ["seed-69", "Molped", "Pads", 350, ""],
  ["seed-70", "Sensitive - Small", "Pads", 100, ""],
  ["seed-71", "Sensitive - Big", "Pads", 120, ""],
  ["seed-72", "Soft Creme", "Skincare", 145, "range seen 140-150, verify"],
  ["seed-73", "Johnsons / Dettol", "Skincare", 250, ""],
  ["seed-74", "China Tissue KIZS (600 sheet)", "Tissue", 450, ""],
  ["seed-75", "Nipple - Small (2 pc)", "Feeding", 100, ""],
  ["seed-76", "Nipple - Large (2 pc)", "Feeding", 150, ""],
  ["seed-77", "Nipple Double Lock - Large (2 pc)", "Feeding", 190, "range seen 180-200, verify"],
  ["seed-78", "Limex Sheet", "Tissue", 100, ""],
  ["seed-79", "Rocket Tissue", "Tissue", 45, "range seen 40-50, verify"],
  ["seed-80", "Rahat Tissue (300 sheet)", "Tissue", 165, "range seen 160-170, verify"],
  ["seed-81", "Nallya Tissue (500 sheet)", "Tissue", 445, "range seen 440-450, verify"],
  ["seed-82", "Kitchen Roll", "Tissue", 240, "range seen 230-250, verify"],
  ["seed-83", "Tissue Roll (Wales Silk)", "Tissue", 75, "range seen 70-80, verify"],
  ["seed-84", "Roll (Montob)", "Tissue", 145, "range seen 140-150, verify"],
  ["seed-85", "Rahat", "Tissue", 57, "range seen 55-60, verify"],
  ["seed-86", "Rider", "Misc", 60, "range seen 50-70, verify"],
  ["seed-87", "Touch-Sathi / Tosh", "Misc", 150, ""],
  ["seed-88", "Treat Hygiene", "Misc", 70, ""],
];

// The seed definitions as plain product fields (no timestamps). Used to
// build the first catalog, and to recognise products that are still exactly
// as seeded so they are never uploaded over the shared cloud catalog.
export const SEED_PRODUCTS = [
  ...diapers.map(([id, brand, line, size, price]) => ({
    id,
    name: brand,
    brand,
    category: "Diapers",
    size,
    price,
    note: line,
  })),
  ...other.map(([id, name, category, price, note]) => ({
    id,
    name,
    brand: "",
    category,
    size: "",
    price,
    note,
  })),
];

export function buildSeedItems() {
  const now = new Date().toISOString();
  return SEED_PRODUCTS.map((p) => ({ ...p, updatedAt: now }));
}
