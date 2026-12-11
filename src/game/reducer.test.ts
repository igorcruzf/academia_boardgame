import { describe, expect, it } from 'vitest';
import { deriveState, readingOrder } from './reducer';
import { CORRECT_KEY, GameEvent, NewEvent } from './types';
import { isValidEvent } from './validate';

let seq = 0;
function ev(by: string, partial: NewEvent, ts = ++seq * 10): GameEvent {
  return { ...partial, id: `e${seq}-${Math.random()}`, ts, by } as GameEvent;
}

const join = (id: string, name: string) => ev(id, { type: 'player_joined', playerId: id, name });

function baseRoom() {
  return [join('a', 'Ana'), join('b', 'Bia'), join('c', 'Caio')];
}

describe('deriveState', () => {
  it('lista jogadores em ordem de entrada e atualiza nome ao reentrar', () => {
    const events = [...baseRoom(), join('a', 'Ana Paula')];
    const s = deriveState(events);
    expect(s.players.map((p) => p.name)).toEqual(['Ana Paula', 'Bia', 'Caio']);
  });

  it('primeiro a assumir a moderação ganha; takeover explícito substitui', () => {
    const events = [
      ...baseRoom(),
      ev('a', { type: 'moderator_claimed', game: 1, round: 1, takeover: false }),
      ev('b', { type: 'moderator_claimed', game: 1, round: 1, takeover: false }),
    ];
    expect(deriveState(events).current.moderatorId).toBe('a');
    events.push(ev('b', { type: 'moderator_claimed', game: 1, round: 1, takeover: true }));
    expect(deriveState(events).current.moderatorId).toBe('b');
  });

  it('largar a moderação limpa palavra e definição verdadeira, mas mantém blefes', () => {
    const events = [
      ...baseRoom(),
      ev('a', { type: 'moderator_claimed', game: 1, round: 1, takeover: false }),
      ev('a', { type: 'word_set', game: 1, round: 1, word: 'Abstruso' }),
      ev('a', { type: 'card_submitted', game: 1, round: 1, word: 'Abstruso', definition: 'Difícil', correct: true }),
      ev('b', { type: 'card_submitted', game: 1, round: 1, word: 'Abstruso', definition: 'Um peixe', correct: false }),
      ev('a', { type: 'moderator_released', game: 1, round: 1 }),
    ];
    const s = deriveState(events);
    expect(s.current.moderatorId).toBeUndefined();
    expect(s.current.word).toBe('');
    expect(s.current.correct).toBeUndefined();
    expect(Object.keys(s.current.submissions)).toEqual(['b']);
  });

  it('ignora blefe do moderador e marca definição de palavra antiga como desatualizada', () => {
    const events = [
      ...baseRoom(),
      ev('b', { type: 'card_submitted', game: 1, round: 1, word: '', definition: 'Blefe da Bia', correct: false }),
      ev('a', { type: 'card_submitted', game: 1, round: 1, word: '', definition: 'Blefe da Ana', correct: false }),
      ev('a', { type: 'moderator_claimed', game: 1, round: 1, takeover: false }),
      ev('a', { type: 'word_set', game: 1, round: 1, word: 'Bazófia' }),
      ev('c', { type: 'card_submitted', game: 1, round: 1, word: 'Bazófia', definition: 'Ok', correct: false }),
      ev('a', { type: 'word_set', game: 1, round: 1, word: 'Bizarro' }),
    ];
    const s = deriveState(events);
    expect(Object.keys(s.current.submissions).sort()).toEqual(['b', 'c']);
    expect(s.current.submissions.b.stale).toBe(false); // escrita antes de anunciar a palavra
    expect(s.current.submissions.c.stale).toBe(true);
  });

  it('encerra rodada, soma pontos, aceita correção e sugere o próximo moderador', () => {
    const events = [
      ...baseRoom(),
      ev('a', { type: 'moderator_claimed', game: 1, round: 1, takeover: false }),
      ev('a', { type: 'word_set', game: 1, round: 1, word: 'Xis' }),
      ev('a', { type: 'round_closed', game: 1, round: 1, scores: { a: 1, b: 3, c: 0 } }),
      ev('a', { type: 'round_closed', game: 1, round: 1, scores: { a: 9, b: 9, c: 9 } }), // duplicado
    ];
    let s = deriveState(events);
    expect(s.current.number).toBe(2);
    expect(s.current.moderatorId).toBeUndefined();
    expect(s.totals).toEqual({ a: 1, b: 3, c: 0 });
    expect(s.rounds[0]).toMatchObject({ number: 1, moderatorId: 'a', word: 'Xis' });
    expect(s.suggestedModeratorId).toBe('b');

    events.push(ev('c', { type: 'scores_corrected', game: 1, round: 1, scores: { a: 2, b: 3, c: 1 } }));
    s = deriveState(events);
    expect(s.totals).toEqual({ a: 2, b: 3, c: 1 });
  });

  it('é robusto a relógios dessincronizados entre aparelhos', () => {
    const close = ev('a', { type: 'round_closed', game: 1, round: 1, scores: { a: 1 } }, 5000);
    // Bia assume a rodada 2 com o relógio atrasado (ts menor que o encerramento da rodada 1)
    const claim = ev('b', { type: 'moderator_claimed', game: 1, round: 2, takeover: false }, 4000);
    const s = deriveState([...baseRoom(), claim, close]);
    expect(s.current.number).toBe(2);
    expect(s.current.moderatorId).toBe('b');
  });

  it('nova partida zera placar mas mantém jogadores', () => {
    const events = [
      ...baseRoom(),
      ev('a', { type: 'round_closed', game: 1, round: 1, scores: { a: 5 } }),
      ev('b', { type: 'game_reset', game: 2 }),
      ev('c', { type: 'game_reset', game: 2 }),
    ];
    const s = deriveState(events);
    expect(s.game).toBe(2);
    expect(s.rounds).toEqual([]);
    expect(s.current.number).toBe(1);
    expect(s.totals.a).toBe(0);
    expect(s.players).toHaveLength(3);
  });

  it('mesmo conjunto de eventos em qualquer ordem gera o mesmo estado', () => {
    const events = [
      ...baseRoom(),
      ev('a', { type: 'moderator_claimed', game: 1, round: 1, takeover: false }),
      ev('b', { type: 'card_submitted', game: 1, round: 1, word: '', definition: 'x', correct: false }),
      ev('a', { type: 'phase_set', game: 1, round: 1, phase: 'reading', order: ['b'] }),
      ev('c', { type: 'card_submitted', game: 1, round: 1, word: '', definition: 'y', correct: false }),
    ];
    const a = deriveState(events);
    const b = deriveState([...events].reverse());
    expect(b).toEqual(a);
    expect(a.current.submissions.c.late).toBe(true);
    expect(readingOrder(a.current)).toEqual(['b', 'c']);
  });

  it('jogador removido sai da lista e da rodada', () => {
    const events = [
      ...baseRoom(),
      ev('c', { type: 'card_submitted', game: 1, round: 1, word: '', definition: 'y', correct: false }),
      ev('a', { type: 'player_removed', playerId: 'c' }),
    ];
    const s = deriveState(events);
    expect(s.players.map((p) => p.id)).toEqual(['a', 'b']);
    expect(s.current.submissions).toEqual({});
  });
});

describe('readingOrder', () => {
  it('inclui a verdadeira e respeita a ordem sorteada', () => {
    const events = [
      ...baseRoom(),
      ev('a', { type: 'moderator_claimed', game: 1, round: 1, takeover: false }),
      ev('a', { type: 'card_submitted', game: 1, round: 1, word: '', definition: 'v', correct: true }),
      ev('b', { type: 'card_submitted', game: 1, round: 1, word: '', definition: 'x', correct: false }),
      ev('a', { type: 'phase_set', game: 1, round: 1, phase: 'reading', order: [CORRECT_KEY, 'b'] }),
    ];
    expect(readingOrder(deriveState(events).current)).toEqual([CORRECT_KEY, 'b']);
  });
});

describe('isValidEvent', () => {
  it('rejeita lixo e aceita eventos bem formados', () => {
    expect(isValidEvent(null)).toBe(false);
    expect(isValidEvent({ id: 'x', ts: 1, by: 'a', type: 'hack' })).toBe(false);
    expect(isValidEvent({ id: 'x', ts: 1, by: 'a', type: 'player_joined', playerId: 'a', name: '' })).toBe(false);
    expect(isValidEvent(join('a', 'Ana'))).toBe(true);
    expect(
      isValidEvent({ id: 'x', ts: 1, by: 'a', type: 'round_closed', game: 1, round: 1, scores: { a: 'x' } }),
    ).toBe(false);
  });
});
