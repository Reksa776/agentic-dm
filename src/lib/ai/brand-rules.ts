/**
 * Deterministic brand rules. These run before/alongside the LLM critic so
 * banned words can never slip through because of a model mistake.
 */
import type { Product } from "./schemas";

export type BannedWordMatch = {
  word: string;
  excerpt: string;
};

function excerptAround(text: string, index: number, length: number): string {
  const start = Math.max(0, index - 40);
  const end = Math.min(text.length, index + length + 40);
  return text.slice(start, end).replace(/\s+/g, " ").trim();
}

export function findBannedWords(
  text: string,
  bannedWords: string[],
): BannedWordMatch[] {
  const haystack = text.toLocaleLowerCase("id-ID");
  const seen = new Set<string>();
  const matches: BannedWordMatch[] = [];

  for (const raw of bannedWords) {
    const word = raw.trim();
    if (!word) continue;
    const index = haystack.indexOf(word.toLocaleLowerCase("id-ID"));
    if (index === -1) continue;

    const key = word.toLocaleLowerCase("id-ID");
    if (seen.has(key)) continue;
    seen.add(key);
    matches.push({ word, excerpt: excerptAround(text, index, word.length) });
  }

  return matches;
}

/**
 * Prefer the product the brief actually names. Falls back to the hero product
 * so the deterministic copy still has a concrete subject.
 */
export function pickProduct(products: Product[], hint?: string): Product {
  const fallback =
    products.find((product) => product.isHero) ??
    products[0] ?? {
      name: "produk utama",
      description: "nilai utama yang ditawarkan brand",
      isHero: true,
    };

  if (!hint || products.length === 0) return fallback;

  const haystack = hint.toLocaleLowerCase("id-ID");
  const scored = products
    .map((product) => {
      const tokens = product.name
        .toLocaleLowerCase("id-ID")
        .split(/\s+/)
        .filter((token) => token.length >= 4 && /\p{L}/u.test(token));
      const score = tokens.reduce(
        (total, token) => total + (haystack.includes(token) ? 1 : 0),
        0,
      );
      return { product, score };
    })
    .sort((a, b) => b.score - a.score);

  return scored[0]?.score > 0 ? scored[0].product : fallback;
}

/**
 * Replace forbidden phrases with a neutral phrase rather than deleting them,
 * so the sentence stays grammatical. Used by the deterministic revision path.
 */
export function sanitizeBannedWords(
  text: string,
  bannedWords: string[],
): string {
  let result = text;

  for (const raw of bannedWords) {
    const word = raw.trim();
    if (!word) continue;
    const pattern = new RegExp(
      word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      "gi",
    );
    result = result.replace(pattern, "pilihan yang tepat");
  }

  return result
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([,.!?;:])/g, "$1")
    .replace(/([,.!?;:])\1+/g, "$1")
    .replace(/\(\s*\)/g, "")
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .trim();
}
