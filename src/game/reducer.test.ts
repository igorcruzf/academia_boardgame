import { describe, expect, it } from 'vitest';
import { computeScores, deriveState, readingOrder } from './reducer';
import { CORRECT_KEY, DEFAULT_SETTINGS, GameEvent, NewEvent } from './types';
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

describe('votação e pontuação automática', () => {
  function readingRound() {
    return [
      ...baseRoom(),
      join('d', 'Duda'),
      ev('a', { type: 'moderator_claimed', game: 1, round: 1, takeover: false }),
      ev('a', { type: 'word_set', game: 1, round: 1, word: 'Lhano' }),
      ev('a', { type: 'card_submitted', game: 1, round: 1, word: 'Lhano', definition: 'v', correct: true }),
      ev('b', { type: 'card_submitted', game: 1, round: 1, word: 'Lhano', definition: 'x', correct: false }),
      ev('c', { type: 'card_submitted', game: 1, round: 1, word: 'Lhano', definition: 'y', correct: false }),
      ev('a', { type: 'phase_set', game: 1, round: 1, phase: 'reading', order: ['b', CORRECT_KEY, 'c'] }),
    ];
  }
  const vote = (by: string, voter: string, choice: string) =>
    ev(by, { type: 'vote_cast', game: 1, round: 1, voter, choice });

  it('aceita voto do próprio jogador, troca de voto e voto registrado pelo moderador', () => {
    const events = [
      ...readingRound(),
      vote('b', 'b', 'c'),
      vote('b', 'b', CORRECT_KEY), // trocou
      vote('c', 'c', 'b'),
      vote('a', 'd', 'b'), // moderador registra o voto da Duda
    ];
    expect(deriveState(events).current.votes).toEqual({ b: CORRECT_KEY, c: 'b', d: 'b' });
  });

  it('voto falado: vale votar na própria (blefe, sem ponto)', () => {
    const spoken = ev('a', { type: 'settings_set', settings: { voting: 'spoken' } }, 1);
    const events = [spoken, ...readingRound(), vote('b', 'b', 'b'), vote('c', 'c', 'b')];
    const s = deriveState(events);
    expect(s.current.voting).toBe('spoken');
    expect(s.current.votes).toEqual({ b: 'b', c: 'b' });
    const scores = computeScores(s.current, ['a', 'b', 'c', 'd'], DEFAULT_SETTINGS.points);
    // só o voto do Caio dá ponto para a Bia; ninguém acertou, então a moderadora leva os dela
    expect(scores).toEqual({ a: DEFAULT_SETTINGS.points.moderatorNobody, b: DEFAULT_SETTINGS.points.perVote, c: 0, d: 0 });
  });

  it('o jeito de votar fica fixo da leitura até o fim da rodada; mudar vale da próxima leitura', () => {
    const spoken = ev('a', { type: 'settings_set', settings: { voting: 'spoken' } }, 1);
    const events = [spoken, ...readingRound(), vote('b', 'b', 'b')];
    // trocar para secreto no meio da leitura não apaga o blefe já anunciado
    events.push(ev('a', { type: 'settings_set', settings: { voting: 'secret' } }));
    events.push(vote('c', 'c', 'c')); // ainda é voto falado nesta rodada
    let s = deriveState(events);
    expect(s.current.voting).toBe('spoken');
    expect(s.settings.voting).toBe('secret');
    expect(s.current.votes).toEqual({ b: 'b', c: 'c' });

    // voltar para a escrita e ler de novo: agora vale o secreto
    events.push(ev('a', { type: 'phase_set', game: 1, round: 1, phase: 'writing', order: [] }));
    events.push(ev('a', { type: 'phase_set', game: 1, round: 1, phase: 'reading', order: ['b', CORRECT_KEY, 'c'] }));
    events.push(vote('b', 'b', 'b'));
    s = deriveState(events);
    expect(s.current.voting).toBe('secret');
    expect(s.current.votes).toEqual({});
  });

  it('o modo gravado no evento da leitura vale mesmo com relógio atrasado de outro celular', () => {
    const events = [...readingRound()];
    const reading = events[events.length - 1] as { voting?: string };
    reading.voting = 'spoken';
    // alguém com o relógio atrasado muda para secreto "antes" da leitura, chegando depois
    events.push(ev('a', { type: 'settings_set', settings: { voting: 'secret' } }, 1));
    events.push(vote('b', 'b', 'b'));
    const s = deriveState(events);
    expect(s.current.voting).toBe('spoken');
    expect(s.current.votes).toEqual({ b: 'b' });
  });

  it('no voto falado o jogador não troca o voto, mas o moderador corrige', () => {
    const events = [...readingRound()];
    (events[events.length - 1] as { voting?: string }).voting = 'spoken';
    events.push(vote('b', 'b', 'c'));
    events.push(vote('b', 'b', CORRECT_KEY));
    expect(deriveState(events).current.votes).toEqual({ b: 'c' });
    events.push(vote('a', 'b', CORRECT_KEY)); // moderador corrige
    expect(deriveState(events).current.votes).toEqual({ b: CORRECT_KEY });
  });

  it('valida o modo de votação', () => {
    expect(isValidEvent({ id: 'x', ts: 1, by: 'a', type: 'settings_set', settings: { voting: 'spoken' } })).toBe(true);
    expect(isValidEvent({ id: 'x', ts: 1, by: 'a', type: 'settings_set', settings: { voting: 'gritado' } })).toBe(false);
  });

  it('recusa voto na própria definição, do moderador, de terceiros e fora da leitura', () => {
    const events = [
      ...readingRound(),
      vote('b', 'b', 'b'), // na própria
      vote('a', 'a', CORRECT_KEY), // moderador votando
      vote('c', 'b', 'c'), // Caio votando pela Bia
      vote('d', 'd', 'nao-existe'),
    ];
    expect(deriveState(events).current.votes).toEqual({});
  });

  it('depois de revelado só o moderador mexe nos votos; reabrir envios zera os votos', () => {
    const events = [
      ...readingRound(),
      vote('b', 'b', 'c'),
      ev('a', { type: 'phase_set', game: 1, round: 1, phase: 'revealed', order: ['b', CORRECT_KEY, 'c'] }),
      vote('c', 'c', 'b'),
      vote('a', 'c', CORRECT_KEY),
    ];
    let s = deriveState(events);
    expect(s.current.phase).toBe('revealed');
    expect(s.current.order).toEqual(['b', CORRECT_KEY, 'c']);
    expect(s.current.votes).toEqual({ b: 'c', c: CORRECT_KEY });

    events.push(ev('a', { type: 'phase_set', game: 1, round: 1, phase: 'writing', order: [] }));
    s = deriveState(events);
    expect(s.current.votes).toEqual({});
  });

  it('calcula pontos: acerto, votos no blefe e moderador quando ninguém acerta', () => {
    const points = DEFAULT_SETTINGS.points; // 2 / 1 / 3
    let s = deriveState([...readingRound(), vote('b', 'b', CORRECT_KEY), vote('c', 'c', 'b'), vote('d', 'd', 'b')]);
    expect(computeScores(s.current, ['a', 'b', 'c', 'd'], points)).toEqual({ a: 0, b: 2 + 2, c: 0, d: 0 });

    s = deriveState([...readingRound(), vote('b', 'b', 'c'), vote('c', 'c', 'b')]);
    expect(computeScores(s.current, ['a', 'b', 'c', 'd'], points)).toEqual({ a: 3, b: 1, c: 1, d: 0 });
  });

  it('definição quase igual à verdadeira: sai da leitura, autor não vota e ganha 3', () => {
    const mark = (playerId: string, close: boolean) =>
      ev('a', { type: 'submission_marked', game: 1, round: 1, playerId, close });
    let s = deriveState([...readingRound(), vote('c', 'c', 'b'), vote('b', 'b', 'c'), mark('b', true)]);
    expect(readingOrder(s.current)).toEqual([CORRECT_KEY, 'c']);
    // voto de b (que acertou) e voto em b (que saiu da leitura) são descartados
    expect(s.current.votes).toEqual({});
    s = deriveState([
      ...readingRound(),
      mark('b', true),
      vote('b', 'b', CORRECT_KEY),
      vote('c', 'c', CORRECT_KEY),
      vote('d', 'd', 'c'),
    ]);
    expect(s.current.votes).toEqual({ c: CORRECT_KEY, d: 'c' });
    expect(computeScores(s.current, ['a', 'b', 'c', 'd'], DEFAULT_SETTINGS.points)).toEqual({
      a: 0,
      b: 3,
      c: 2 + 1,
      d: 0,
    });
    // só o moderador marca; desmarcar devolve à leitura
    s = deriveState([...readingRound(), ev('c', { type: 'submission_marked', game: 1, round: 1, playerId: 'b', close: true })]);
    expect(s.current.submissions.b.close).toBe(false);
    s = deriveState([...readingRound(), mark('b', true), mark('b', false)]);
    expect(readingOrder(s.current)).toContain('b');
  });

  it('definição falsa do moderador (3–4 jogadores) entra na leitura mas não dá ponto por voto', () => {
    const events = [
      ...readingRound(),
      ev('a', { type: 'card_submitted', game: 1, round: 1, word: 'Lhano', definition: 'falsa', correct: false }),
      vote('b', 'b', 'a'),
      vote('c', 'c', 'a'),
      vote('d', 'd', 'a'),
    ];
    let s = deriveState(events);
    expect(s.current.submissions.a.leader).toBe(true);
    expect(readingOrder(s.current)).toContain('a');
    expect(computeScores(s.current, ['a', 'b', 'c', 'd'], DEFAULT_SETTINGS.points)).toEqual({ a: 3, b: 0, c: 0, d: 0 });
    // trocar de moderador descarta a definição falsa do anterior
    events.push(ev('b', { type: 'moderator_claimed', game: 1, round: 1, takeover: true }));
    s = deriveState(events);
    expect(s.current.submissions.a).toBeUndefined();
  });

  it('rodada anulada mantém o mesmo moderador como sugestão', () => {
    const s = deriveState([
      ...readingRound(),
      ev('a', { type: 'round_closed', game: 1, round: 1, scores: { b: 3, c: 3 }, annulled: true }),
    ]);
    expect(s.rounds[0].annulled).toBe(true);
    expect(s.suggestedModeratorId).toBe('a');
    expect(s.totals).toMatchObject({ b: 3, c: 3 });
  });

  it('guarda votos e autores no histórico da rodada encerrada', () => {
    const events = [
      ...readingRound(),
      vote('b', 'b', CORRECT_KEY),
      ev('a', { type: 'round_closed', game: 1, round: 1, scores: { b: 2 } }),
    ];
    const s = deriveState(events);
    expect(s.rounds[0].details.votes).toEqual({ b: CORRECT_KEY });
    expect(s.rounds[0].details.correct?.definition).toBe('v');
    expect(s.current.votes).toEqual({});
  });
});

describe('configurações e palavras usadas', () => {
  it('última configuração vence, campo a campo', () => {
    const events = [
      ...baseRoom(),
      ev('a', { type: 'settings_set', settings: { deck: 'board' } }),
      ev('b', { type: 'settings_set', settings: { points: { correct: 3, perVote: 1, moderatorNobody: 2 } } }),
    ];
    const s = deriveState(events);
    expect(s.settings).toEqual({
      deck: 'board',
      voting: 'secret', // sala sem a escolha no log fica no voto secreto, como antes
      showTexts: false,
      points: { correct: 3, perVote: 1, moderatorNobody: 2, close: 3 },
    });
    expect(deriveState(baseRoom()).settings).toEqual(DEFAULT_SETTINGS);
  });

  it('só vale a primeira carta sorteada na rodada, mesmo trocando de moderador', () => {
    const draw = (by: string, card: number) => ev(by, { type: 'deck_card_drawn', game: 1, round: 1, card });
    const events = [
      ...baseRoom(),
      ev('a', { type: 'moderator_claimed', game: 1, round: 1, takeover: false }),
      draw('b', 9), // não é o moderador
      draw('a', 3),
      draw('a', 7),
    ];
    let s = deriveState(events);
    expect(s.current.deckCard).toBe(3);
    events.push(ev('b', { type: 'moderator_claimed', game: 1, round: 1, takeover: true }), draw('b', 8));
    s = deriveState(events);
    expect(s.current.deckCard).toBe(3);
    expect(isValidEvent(draw('a', -1))).toBe(false);
  });

  it('lembra palavras já anunciadas, mesmo após nova partida', () => {
    const events = [
      ...baseRoom(),
      ev('a', { type: 'moderator_claimed', game: 1, round: 1, takeover: false }),
      ev('a', { type: 'word_set', game: 1, round: 1, word: 'Ábaco ' }),
      ev('a', { type: 'round_closed', game: 1, round: 1, scores: {} }),
      ev('a', { type: 'game_reset', game: 2 }),
    ];
    expect(deriveState(events).usedWords).toEqual(['abaco']);
  });
});

describe('troca de jogo', () => {
  it('vale a última combinada, e dá para desistir', () => {
    const go = ev('a', { type: 'table_moved', to: 'cifra', code: 'ABCD' });
    expect(deriveState([...baseRoom(), go]).moved).toEqual({ id: go.id, ts: go.ts, by: 'a', to: 'cifra', code: 'ABCD' });
    const back = ev('a', { type: 'table_moved', to: '', code: '' });
    expect(deriveState([...baseRoom(), go, back]).moved).toBeUndefined();
  });

  it('guarda quem criou a sala, mesmo que outra pessoa mude as regras depois', () => {
    const events = [
      ...baseRoom(),
      ev('b', { type: 'settings_set', settings: { voting: 'spoken' } }),
      ev('a', { type: 'settings_set', settings: { voting: 'secret' } }),
    ];
    expect(deriveState(events).createdBy).toBe('b');
  });

  it('guarda para quem a organização foi passada', () => {
    expect(deriveState(baseRoom()).hostPass).toBeUndefined();
    const first = ev('a', { type: 'host_passed', playerId: 'b' });
    const last = ev('b', { type: 'host_passed', playerId: 'c' });
    expect(deriveState([...baseRoom(), last, first].sort((x, y) => x.ts - y.ts)).hostPass).toEqual({ id: last.id, by: 'b', to: 'c' });
    expect(isValidEvent({ id: 'x', ts: 1, by: 'a', type: 'host_passed' })).toBe(false);
  });

  it('descarta destino estranho vindo da rede', () => {
    const base = { id: 'x', ts: 1, by: 'a', type: 'table_moved' };
    expect(isValidEvent({ ...base, to: 'cifra', code: 'ABCD' })).toBe(true);
    expect(isValidEvent({ ...base, to: '', code: '' })).toBe(true);
    expect(isValidEvent({ ...base, to: '../evil', code: 'ABCD' })).toBe(false);
    expect(isValidEvent({ ...base, to: 'cifra', code: '"><b' })).toBe(false);
    expect(isValidEvent({ ...base, to: 'cifra' })).toBe(false);
  });
});
