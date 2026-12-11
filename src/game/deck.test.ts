import { describe, expect, it } from 'vitest';
import raw from '../data/palavras.json';
import { drawWord, parseDeck, remainingCount } from './deck';
import { LIMITS } from './validate';

describe('baralho (src/data/palavras.json)', () => {
  it('está bem formado: toda entrada tem palavra e definição, sem repetição, dentro dos limites', () => {
    expect(Array.isArray(raw)).toBe(true);
    const problems: string[] = [];
    const seen = new Set<string>();
    (raw as Record<string, unknown>[]).forEach((item, i) => {
      const where = `entrada ${i + 1} (${JSON.stringify(item).slice(0, 60)})`;
      if (typeof item.palavra !== 'string' || !item.palavra.trim()) problems.push(`${where}: sem "palavra"`);
      if (typeof item.definicao !== 'string' || !item.definicao.trim()) problems.push(`${where}: sem "definicao"`);
      if (typeof item.palavra === 'string') {
        if (item.palavra.length > LIMITS.word) problems.push(`${where}: palavra com mais de ${LIMITS.word} letras`);
        const key = item.palavra.trim().toLowerCase();
        if (seen.has(key)) problems.push(`${where}: palavra repetida`);
        seen.add(key);
      }
      if (typeof item.definicao === 'string' && item.definicao.length > LIMITS.definition) {
        problems.push(`${where}: definição com mais de ${LIMITS.definition} caracteres`);
      }
    });
    expect(problems).toEqual([]);
    expect(parseDeck(raw).length).toBe((raw as unknown[]).length);
  });
});

describe('drawWord', () => {
  const deck = parseDeck([
    { palavra: 'Ábaco', definicao: 'a' },
    { palavra: 'Bule', definicao: 'b' },
    { palavra: 'Cuia', definicao: 'c' },
    { palavra: 'cuia', definicao: 'duplicada' },
    { palavra: '', definicao: 'inválida' },
  ]);

  it('ignora duplicadas e inválidas', () => {
    expect(deck.map((e) => e.word)).toEqual(['Ábaco', 'Bule', 'Cuia']);
  });

  it('não repete palavra já usada (ignorando acento e maiúsculas) nem pulada', () => {
    for (let i = 0; i < 20; i++) {
      const r = drawWord(deck, ['abaco'], ['BULE']);
      expect(r).toEqual({ entry: { word: 'Cuia', definition: 'c' }, recycled: false });
    }
    expect(remainingCount(deck, ['abaco'])).toBe(2);
  });

  it('recomeça o baralho quando todas já saíram', () => {
    const r = drawWord(deck, ['abaco', 'bule', 'cuia'], [], () => 0);
    expect(r?.recycled).toBe(true);
    expect(drawWord([], [])).toBeUndefined();
  });
});
