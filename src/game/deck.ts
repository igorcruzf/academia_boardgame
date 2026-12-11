import { normalizeWord } from './reducer';
import { LIMITS } from './validate';

export interface DeckEntry {
  word: string;
  definition: string;
}

/**
 * Lê o baralho no formato de src/data/palavras.json:
 *   [{ "palavra": "Abstruso", "definicao": "Difícil de compreender." }, ...]
 * Entradas inválidas são ignoradas e palavras repetidas aparecem uma vez só.
 */
export function parseDeck(raw: unknown): DeckEntry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const deck: DeckEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const { palavra, definicao } = item as Record<string, unknown>;
    if (typeof palavra !== 'string' || typeof definicao !== 'string') continue;
    const word = palavra.trim().slice(0, LIMITS.word);
    const definition = definicao.trim().slice(0, LIMITS.definition);
    const key = normalizeWord(word);
    if (!word || !definition || seen.has(key)) continue;
    seen.add(key);
    deck.push({ word, definition });
  }
  return deck;
}

let cache: Promise<DeckEntry[]> | undefined;

/** Carrega o baralho sob demanda (fica fora do pacote inicial do app). */
export function loadDeck(): Promise<DeckEntry[]> {
  cache ??= import('../data/palavras.json').then((m) => parseDeck(m.default));
  return cache;
}

/**
 * Sorteia uma palavra que ainda não saiu na sala (nem foi pulada agora).
 * Se todas já saíram, recomeça o baralho (recycled = true).
 */
export function drawWord(
  deck: DeckEntry[],
  used: Iterable<string>,
  skipped: Iterable<string> = [],
  random: () => number = Math.random,
): { entry: DeckEntry; recycled: boolean } | undefined {
  if (!deck.length) return undefined;
  const usedSet = new Set([...used].map(normalizeWord));
  const skippedSet = new Set([...skipped].map(normalizeWord));
  const pick = (list: DeckEntry[]) => list[Math.floor(random() * list.length)];

  const fresh = deck.filter((e) => !usedSet.has(normalizeWord(e.word)) && !skippedSet.has(normalizeWord(e.word)));
  if (fresh.length) return { entry: pick(fresh), recycled: false };
  const notSkipped = deck.filter((e) => !skippedSet.has(normalizeWord(e.word)));
  return { entry: pick(notSkipped.length ? notSkipped : deck), recycled: true };
}

/** Quantas palavras do baralho ainda não saíram na sala. */
export function remainingCount(deck: DeckEntry[], used: Iterable<string>): number {
  const usedSet = new Set([...used].map(normalizeWord));
  return deck.filter((e) => !usedSet.has(normalizeWord(e.word))).length;
}
