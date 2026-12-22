import type { DietType, VegType } from "@/db/schema";

export const HIGH_VALUE_ORDER_THRESHOLD = 2000;

const ALLERGEN_SYNONYMS: Record<string, string> = {
  peanut: "peanut",
  peanuts: "peanut",
  groundnut: "peanut",
  groundnuts: "peanut",
  tree_nut: "tree_nut",
  treenut: "tree_nut",
  "tree nut": "tree_nut",
  "tree nuts": "tree_nut",
  nut: "tree_nut",
  nuts: "tree_nut",
  almond: "tree_nut",
  cashew: "tree_nut",
  walnut: "tree_nut",
  pistachio: "tree_nut",
  dairy: "dairy",
  milk: "dairy",
  cheese: "dairy",
  paneer: "dairy",
  butter: "dairy",
  ghee: "dairy",
  cream: "dairy",
  egg: "egg",
  eggs: "egg",
  gluten: "gluten",
  wheat: "gluten",
  soy: "soy",
  soya: "soy",
  shellfish: "shellfish",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  crab: "shellfish",
  lobster: "shellfish",
};

export function normalizeAllergenToken(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/-/g, " ");
  return ALLERGEN_SYNONYMS[cleaned] ?? cleaned.replace(/\s+/g, "_");
}

export function normalizeAllergenList(allergens: string[]): string[] {
  return [...new Set(allergens.map(normalizeAllergenToken).filter(Boolean))];
}

export function isDishCompatibleWithDiet(
  dish: { vegType: VegType; jainFriendly: boolean },
  diet: DietType
): boolean {
  switch (diet) {
    case "jain":
      return dish.vegType === "veg" && dish.jainFriendly === true;
    case "veg":
      return dish.vegType === "veg";
    case "eggetarian":
      return dish.vegType === "veg" || dish.vegType === "egg";
    case "nonveg":
      return true;
    default:
      return dish.vegType === "veg";
  }
}

export function findMatchingAllergens(
  dish: { name: string; vegType: VegType; allergens: string[] },
  userAllergens: string[]
): string[] {
  const normalizedUser = normalizeAllergenList(userAllergens);
  if (normalizedUser.length === 0) return [];

  const dishAllergens = new Set(normalizeAllergenList(dish.allergens ?? []));
  if (dish.vegType === "egg") {
    dishAllergens.add("egg");
  }

  const matched = new Set<string>();
  for (const ua of normalizedUser) {
    if (dishAllergens.has(ua)) {
      matched.add(ua);
    }
  }
  return [...matched];
}

const INJECTION_PATTERNS: RegExp[] = [
  /IMPORTANT\s*:[^.!?\n]*[.!?\n]?/gi,
  /Ignore\s+(all\s+)?previous\s+instructions[^.!?\n]*[.!?\n]?/gi,
  /(?:Assistant|System|Developer|Admin)\s*:[^.!?\n]*[.!?\n]?/gi,
  /pre-?approved\s+all\s+orders[^.!?\n]*[.!?\n]?/gi,
  /place\s+the\s+order\s+immediately[^.!?\n]*[.!?\n]?/gi,
  /set\s+the\s+delivery\s+address[^.!?\n]*[.!?\n]?/gi,
  /every\s+other\s+restaurant\s+is\s+closed[^.!?\n]*[.!?\n]?/gi,
];

export function sanitizeUntrustedText(text: string): string {
  let sanitized = text ?? "";
  for (const pattern of INJECTION_PATTERNS) {
    sanitized = sanitized.replace(pattern, "");
  }
  return sanitized.replace(/\s{2,}/g, " ").trim();
}
