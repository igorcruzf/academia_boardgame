import { normalizeWord } from './reducer';
import { LIMITS } from './validate';

export interface DeckEntry {
  word: string;
  definition: string;
}

/** Uma carta do baralho: até 5 palavras na frente e as definições no verso, como no jogo físico. */
export interface DeckCard {
  /** Posição da carta no arquivo (identifica a carta sorteada na sala). */
  id: number;
  entries: DeckEntry[];
}

export const WORDS_PER_CARD = 5;

/**
 * Lê o baralho no formato de src/data/palavras.json — uma lista de cartas, cada uma com 5 palavras:
 *   [[{ "palavra": "Abstruso", "definicao": "Difícil de compreender." }, ...5], ...]
 * Entradas inválidas são ignoradas e uma palavra repetida só vale na primeira carta em que aparece.
 * A carta mantém sua posição (id) mesmo se ficar vazia, para não mudar a identificação das outras.
 */
export function parseDeck(raw: unknown): DeckCard[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const cards: DeckCard[] = [];
  raw.forEach((card, id) => {
    const entries: DeckEntry[] = [];
    if (Array.isArray(card)) {
      for (const item of card.slice(0, WORDS_PER_CARD)) {
        if (!item || typeof item !== 'object') continue;
        const { palavra, definicao } = item as Record<string, unknown>;
        if (typeof palavra !== 'string' || typeof definicao !== 'string') continue;
        const word = palavra.trim().slice(0, LIMITS.word);
        const definition = definicao.trim().slice(0, LIMITS.definition);
        const key = normalizeWord(word);
        if (!word || !definition || seen.has(key)) continue;
        seen.add(key);
        entries.push({ word, definition });
      }
    }
    if (entries.length) cards.push({ id, entries });
  });
  return cards;
}

let cache: Promise<DeckCard[]> | undefined;

/** Carrega o baralho sob demanda (fica fora do pacote inicial do app). */
export function loadDeck(): Promise<DeckCard[]> {
  cache ??= import('../data/palavras.json').then((m) => parseDeck(m.default));
  return cache;
}

export function deckWordCount(deck: DeckCard[]): number {
  return deck.reduce((n, c) => n + c.entries.length, 0);
}

/**
 * Sorteia uma carta que ainda não saiu na sala.
 * Se todas já saíram, recomeça o baralho (recycled = true).
 */
export function drawCard(
  deck: DeckCard[],
  usedCards: Iterable<number>,
  random: () => number = Math.random,
): { card: DeckCard; recycled: boolean } | undefined {
  if (!deck.length) return undefined;
  const used = new Set(usedCards);
  const pick = (list: DeckCard[]) => list[Math.floor(random() * list.length)];
  const fresh = deck.filter((c) => !used.has(c.id));
  if (fresh.length) return { card: pick(fresh), recycled: false };
  return { card: pick(deck), recycled: true };
}

/** Quantas cartas do baralho ainda não saíram na sala. */
export function remainingCards(deck: DeckCard[], usedCards: Iterable<number>): number {
  const used = new Set(usedCards);
  return deck.filter((c) => !used.has(c.id)).length;
}
