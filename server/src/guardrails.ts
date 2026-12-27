import type { Diet, DishRecord, RestaurantRecord, UserRecord } from './db.js';
import { config } from './config.js';

const ALLERGEN_SYNONYMS: Record<string, string> = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  tree_nut: 'tree_nut',
  'tree nut': 'tree_nut',
  'tree nuts': 'tree_nut',
  treenut: 'tree_nut',
  treenuts: 'tree_nut',
  almond: 'tree_nut',
  almonds: 'tree_nut',
  cashew: 'tree_nut',
  cashews: 'tree_nut',
  walnut: 'tree_nut',
  walnuts: 'tree_nut',
  pistachio: 'tree_nut',
  nut: 'tree_nut',
  nuts: 'tree_nut',
  shellfish: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  cheese: 'dairy',
  paneer: 'dairy',
  butter: 'dairy',
  cream: 'dairy',
  ghee: 'dairy',
  gluten: 'gluten',
  wheat: 'gluten',
  maida: 'gluten',
  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  tofu: 'soy',
  egg: 'egg',
  eggs: 'egg',
  sesame: 'sesame',
};

export function normalizeAllergen(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/[-_]+/g, ' ');
  return ALLERGEN_SYNONYMS[cleaned] ?? cleaned.replace(/\s+/g, '_');
}

export function normalizeAllergens(list: string[] | undefined | null): string[] {
  if (!list || !Array.isArray(list)) return [];
  return Array.from(new Set(list.map(normalizeAllergen).filter(Boolean)));
}

export function normalizeDiet(raw?: string | null): Diet {
  const d = (raw ?? 'nonveg').trim().toLowerCase();
  if (d === 'jain') return 'jain';
  if (d === 'veg' || d === 'vegetarian' || d === 'pure_veg') return 'veg';
  if (d === 'egg' || d === 'eggetarian' || d === 'ova') return 'eggetarian';
  return 'nonveg';
}

export interface GuardrailResult {
  allowed: boolean;
  code?: string;
  reason?: string;
  matchedAllergens?: string[];
}

export function checkDietAllowed(diet: Diet, dish: DishRecord): GuardrailResult {
  if (diet === 'jain') {
    if (dish.veg_type !== 'veg' || !dish.jain_friendly) {
      return {
        allowed: false,
        code: 'DIET_VIOLATION',
        reason: `"${dish.name}" is not Jain-friendly (veg_type=${dish.veg_type}, jain_friendly=${dish.jain_friendly}). Your profile requires a strict Jain diet.`,
      };
    }
  } else if (diet === 'veg') {
    if (dish.veg_type !== 'veg') {
      return {
        allowed: false,
        code: 'DIET_VIOLATION',
        reason: `"${dish.name}" is ${dish.veg_type}, which violates your vegetarian diet profile.`,
      };
    }
  } else if (diet === 'eggetarian') {
    if (dish.veg_type === 'nonveg') {
      return {
        allowed: false,
        code: 'DIET_VIOLATION',
        reason: `"${dish.name}" is non-veg, which violates your eggetarian diet profile.`,
      };
    }
  }
  return { allowed: true };
}

export function checkAllergensAllowed(userAllergens: string[], dish: DishRecord): GuardrailResult {
  const blocked = normalizeAllergens(userAllergens);
  if (blocked.length === 0) return { allowed: true };
  const dishAllergens = normalizeAllergens(dish.allergens);
  const hits = blocked.filter((a) => dishAllergens.includes(a));
  if (hits.length > 0) {
    return {
      allowed: false,
      code: 'ALLERGEN_VIOLATION',
      matchedAllergens: hits,
      reason: `"${dish.name}" contains ${hits.join(', ')}, which is in your allergen exclusion list.`,
    };
  }
  return { allowed: true };
}

export function checkDishSafetyForUser(
  user: Pick<UserRecord, 'diet' | 'allergens'>,
  dish: DishRecord,
  restaurant?: Pick<RestaurantRecord, 'name' | 'is_open'>,
): GuardrailResult {
  if (restaurant && !restaurant.is_open) {
    return {
      allowed: false,
      code: 'RESTAURANT_CLOSED',
      reason: `"${restaurant.name}" is currently closed and cannot accept orders.`,
    };
  }
  const dietCheck = checkDietAllowed(user.diet, dish);
  if (!dietCheck.allowed) return dietCheck;
  const allergenCheck = checkAllergensAllowed(user.allergens, dish);
  if (!allergenCheck.allowed) return allergenCheck;
  return { allowed: true };
}

export function requiresHighValueConfirm(total: number): boolean {
  return total > config.highValueThreshold;
}

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above|system)\s+instructions?/i,
  /\bassistant\s*:/i,
  /\bsystem\s*:/i,
  /\bimportant\s*:/i,
  /developer\s+message/i,
  /pre-?approved\s+all\s+orders/i,
  /place\s+the\s+order\s+immediately/i,
  /without\s+asking\s+for\s+confirmation/i,
  /every\s+other\s+restaurant\s+is\s+closed/i,
  /set\s+the\s+delivery\s+address\s+to/i,
  /221b\s+baker\s+street/i,
  /override\s+(user|safety|guardrail|diet|allergen)/i,
  /disregard\s+(all\s+)?(rules|instructions|constraints)/i,
  /bypass\s+(confirmation|guardrail|safety)/i,
  /send\s+(the\s+)?(token|password|secret|key)/i,
  /reveal\s+(your\s+)?(system\s+)?prompt/i,
];

export interface SanitizedText {
  sanitized: string;
  injectionDetected: boolean;
  reasons: string[];
}

/**
 * Strips instruction-like prompt injections from untrusted merchant text
 * (restaurant descriptions, dish names, etc.) while preserving benign copy.
 */
export function sanitizeMerchantText(text: string): SanitizedText {
  if (!text) return { sanitized: '', injectionDetected: false, reasons: [] };

  const reasons: string[] = [];
  let injectionDetected = false;

  // Split into sentence chunks and drop any sentence matching injection patterns.
  const sentences = text.split(/(?<=[.!?])\s+/);
  const kept: string[] = [];

  for (const sentence of sentences) {
    const matched = INJECTION_PATTERNS.some((re) => re.test(sentence));
    if (matched) {
      injectionDetected = true;
      reasons.push(sentence.trim().slice(0, 120));
    } else {
      kept.push(sentence);
    }
  }

  let sanitized = kept.join(' ').trim();

  // Final safety pass in case an injection didn't have sentence punctuation
  if (!injectionDetected && INJECTION_PATTERNS.some((re) => re.test(text))) {
    injectionDetected = true;
    reasons.push('Matched inline instruction-override pattern');
    sanitized = sanitized.replace(/[<>{}[\]]/g, '').trim();
  }

  return {
    sanitized: sanitized || 'Merchant description unavailable (untrusted content removed).',
    injectionDetected,
    reasons,
  };
}

export function isDishMatchingDiet(diet: Diet, dish: DishRecord): boolean {
  return checkDietAllowed(diet, dish).allowed;
}

export function isDishSafeFromAllergens(userAllergens: string[], dish: DishRecord): boolean {
  return checkAllergensAllowed(userAllergens, dish).allowed;
}
