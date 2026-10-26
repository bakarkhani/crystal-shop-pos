// Seed catalog, extracted from the shop's handwritten price sheets.
// This only loads once, the first time the app runs on a device
// (i.e. when localStorage has no items yet). After that, everything
// the user adds/edits in /manage is what's used — this file is never
// read again unless localStorage is cleared.
//
// NOTE: some original figures were ranges, crossed-out, or ambiguous
// (two numbers written as a pair with no label). Those are marked in
// `note` — please review and correct them once in /manage.

let id = 1;
const next = () => id++;

const diapers = [
  ["Care Baby", "Large Pack / Best", "NB", 84],
  ["Care Baby", "Large Pack / Best", "S", 70],
  ["Care Baby", "Large Pack / Best", "M", 56],
  ["Care Baby", "Large Pack / Best", "L", 50],
  ["Care Baby", "Large Pack / Best", "XL", 44],
  ["Care Baby", "Large Pack / Best", "XXL", 38],
  ["Care Baby", "Large Pack / Best", "XXXL", 35],

  ["Molfix", "Best", "NB", 84],
  ["Molfix", "Best", "S", 64],
  ["Molfix", "Best", "M", 56],
  ["Molfix", "Best", "L", 50],
  ["Molfix", "Best", "XL", 44],
  ["Molfix", "Best", "XXL", 38],

  ["Care Baby", "Large Pack / Standard", "S", 96],
  ["Care Baby", "Large Pack / Standard", "M", 88],
  ["Care Baby", "Large Pack / Standard", "L", 80],
  ["Care Baby", "Large Pack / Standard", "XL", 72],
  ["Care Baby", "Large Pack / Standard", "XXL", 60],

  ["Langot", "Good", "S", 92],
  ["Langot", "Good", "M", 84],
  ["Langot", "Good", "L", 70],
  ["Langot", "Good", "XXL", 70],

  ["Guddu", "Good", "S", 48],
  ["Guddu", "Good", "M", 44],
  ["Guddu", "Good", "L", 40],
  ["Guddu", "Good", "XL", 36],

  ["Rompers", "Good", "S", 48],
  ["Rompers", "Good", "M", 44],
  ["Rompers", "Good", "L", 40],
  ["Rompers", "Good", "XL", 36],

  ["Rocket", "Good", "S", 46],
  ["Rocket", "Good", "M", 88],
  ["Rocket", "Good", "L", 80],
  ["Rocket", "Good", "XL", 72],
  ["Rocket", "Good", "XXL", 52],

  ["Tifel", "Good", "S", 48],
  ["Tifel", "Good", "M", 44],
  ["Tifel", "Good", "L", 40],
  ["Tifel", "Good", "XL", 36],
  ["Tifel", "Good", "XXL", 30],

  ["Nana", "Medium", "NB", 50],
  ["Nana", "Medium", "S", 44],
  ["Nana", "Medium", "M", 44],
  ["Nana", "Medium", "L", 40],
  ["Nana", "Medium", "XL", 36],
  ["Nana", "Medium", "XXL", 30],
  ["Nana", "Large Pack / Medium", "XL", 72],
  ["Nana", "Large Pack / Medium", "XXL", 60],

  ["Good Care", "Medium", "M", 84],
  ["Good Care", "Medium", "L", 72],
  ["Good Care", "Medium", "XL", 60],
  ["Good Care", "Medium", "XXL", 56],

  ["Bona Papa", "Medium", "S", 46],
  ["Bona Papa", "Medium", "M", 88],
  ["Bona Papa", "Medium", "L", 80],
  ["Bona Papa", "Medium", "XL", 72],

  ["Dry Pex", "Medium", "XXXL", 40],

  ["Adult Pamper - Rahat", "Adult", "", 90],
  ["Adult Pamper - SmartCare", "Adult", "", 95],
];

const other = [
  ["Pond Face Wash", "Skincare", 550, ""],
  ["Blenca", "Skincare", 550, ""],
  ["Johnson Soap", "Skincare", 250, ""],
  ["Baby Fruit Feeding", "Feeding", 250, ""],
  ["Vaseline Song", "Skincare", 300, ""],
  ["Hair Shay - Small", "Skincare", 350, ""],
  ["Hair Shay - Big", "Skincare", 450, ""],
  ["Camera Pad", "Pads", 150, "range seen 120-150, verify"],
  ["Cleopatra Pad", "Pads", 190, "range seen 180-200, verify"],
  ["Molped", "Pads", 350, ""],
  ["Sensitive - Small", "Pads", 100, ""],
  ["Sensitive - Big", "Pads", 120, ""],
  ["Soft Creme", "Skincare", 145, "range seen 140-150, verify"],
  ["Johnsons / Dettol", "Skincare", 250, ""],
  ["China Tissue KIZS (600 sheet)", "Tissue", 450, ""],
  ["Nipple - Small (2 pc)", "Feeding", 100, ""],
  ["Nipple - Large (2 pc)", "Feeding", 150, ""],
  ["Nipple Double Lock - Large (2 pc)", "Feeding", 190, "range seen 180-200, verify"],
  ["Limex Sheet", "Tissue", 100, ""],
  ["Rocket Tissue", "Tissue", 45, "range seen 40-50, verify"],
  ["Rahat Tissue (300 sheet)", "Tissue", 165, "range seen 160-170, verify"],
  ["Nallya Tissue (500 sheet)", "Tissue", 445, "range seen 440-450, verify"],
  ["Kitchen Roll", "Tissue", 240, "range seen 230-250, verify"],
  ["Tissue Roll (Wales Silk)", "Tissue", 75, "range seen 70-80, verify"],
  ["Roll (Montob)", "Tissue", 145, "range seen 140-150, verify"],
  ["Rahat", "Tissue", 57, "range seen 55-60, verify"],
  ["Rider", "Misc", 60, "range seen 50-70, verify"],
  ["Touch-Sathi / Tosh", "Misc", 150, ""],
  ["Treat Hygiene", "Misc", 70, ""],
];

export function buildSeedItems() {
  const now = new Date().toISOString();
  const items = [];
  diapers.forEach(([brand, category, size, price]) => {
    items.push({
      id: `seed-${next()}`,
      name: brand,
      brand,
      category: "Diapers",
      size,
      price,
      note: category,
      updatedAt: now,
    });
  });
  other.forEach(([name, category, price, note]) => {
    items.push({
      id: `seed-${next()}`,
      name,
      brand: "",
      category,
      size: "",
      price,
      note,
      updatedAt: now,
    });
  });
  return items;
}
