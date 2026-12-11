import { describe, expect, it } from 'vitest';
import raw from '../data/palavras.json';
import { deckWordCount, drawCard, parseDeck, remainingCards, WORDS_PER_CARD } from './deck';
import { normalizeWord } from './reducer';
import { LIMITS } from './validate';

describe('baralho (src/data/palavras.json)', () => {
  it('está bem formado: cartas de 5 palavras, todas com definição, sem repetição, dentro dos limites', () => {
    expect(Array.isArray(raw)).toBe(true);
    const problems: string[] = [];
    const seen = new Map<string, number>();
    (raw as unknown as Record<string, unknown>[][]).forEach((card, c) => {
      if (!Array.isArray(card) || card.length !== WORDS_PER_CARD) {
        problems.push(`carta ${c + 1}: deveria ter ${WORDS_PER_CARD} palavras`);
        return;
      }
      card.forEach((item, i) => {
        const where = `carta ${c + 1}, palavra ${i + 1} (${JSON.stringify(item).slice(0, 60)})`;
        if (typeof item.palavra !== 'string' || !item.palavra.trim()) problems.push(`${where}: sem "palavra"`);
        if (typeof item.definicao !== 'string' || !item.definicao.trim()) problems.push(`${where}: sem "definicao"`);
        if (typeof item.palavra === 'string') {
          if (item.palavra.length > LIMITS.word) problems.push(`${where}: palavra longa demais`);
          const key = normalizeWord(item.palavra);
          if (seen.has(key)) problems.push(`${where}: repete a palavra da carta ${seen.get(key)! + 1}`);
          seen.set(key, c);
        }
        if (typeof item.definicao === 'string' && item.definicao.length > LIMITS.definition) {
          problems.push(`${where}: definição longa demais`);
        }
      });
    });
    expect(problems).toEqual([]);
    const deck = parseDeck(raw);
    expect(deck.length).toBe((raw as unknown[]).length);
    expect(deckWordCount(deck)).toBe(deck.length * WORDS_PER_CARD);
  });
});

describe('cartas', () => {
  const deck = parseDeck([
    [
      { palavra: 'Ábaco', definicao: 'a' },
      { palavra: 'Bule', definicao: 'b' },
    ],
    [
      { palavra: 'abaco', definicao: 'duplicada' },
      { palavra: '', definicao: 'inválida' },
    ],
    [{ palavra: 'Cuia', definicao: 'c' }],
  ]);

  it('ignora duplicadas e inválidas, mantendo a posição (id) das cartas', () => {
    expect(deck.map((c) => [c.id, c.entries.map((e) => e.word)])).toEqual([
      [0, ['Ábaco', 'Bule']],
      [2, ['Cuia']],
    ]);
  });

  it('não repete carta já sorteada e recomeça quando todas saíram', () => {
    for (let i = 0; i < 20; i++) expect(drawCard(deck, [0])).toEqual({ card: deck[1], recycled: false });
    expect(remainingCards(deck, [0])).toBe(1);
    expect(drawCard(deck, [0, 2], () => 0)).toEqual({ card: deck[0], recycled: true });
    expect(drawCard([], [])).toBeUndefined();
  });
});
