import {
  ClosedRound,
  CORRECT_KEY,
  CurrentRound,
  GameEvent,
  Player,
  RoomState,
  Submission,
} from './types';

export function compareEvents(a: GameEvent, b: GameEvent): number {
  return a.ts - b.ts || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/**
 * Deriva o estado da sala a partir do log de eventos.
 * Função pura: o mesmo conjunto de eventos gera sempre o mesmo estado, em qualquer aparelho.
 */
export function deriveState(events: Iterable<GameEvent>): RoomState {
  const sorted = Array.from(events).sort(compareEvents);

  // 1) Jogadores (válidos entre partidas)
  const playersById: Record<string, Player> = {};
  for (const ev of sorted) {
    if (ev.type === 'player_joined') {
      const existing = playersById[ev.playerId];
      if (existing) {
        existing.name = ev.name;
        existing.removed = false;
      } else {
        playersById[ev.playerId] = { id: ev.playerId, name: ev.name, joinedAt: ev.ts, removed: false };
      }
    } else if (ev.type === 'player_removed') {
      const existing = playersById[ev.playerId];
      if (existing) existing.removed = true;
    }
  }
  const players = Object.values(playersById)
    .filter((p) => !p.removed)
    .sort((a, b) => a.joinedAt - b.joinedAt || (a.id < b.id ? -1 : 1));

  // 2) Partida atual
  let game = 1;
  for (const ev of sorted) {
    if (ev.type === 'game_reset' && ev.game > game) game = ev.game;
  }

  // 3) Rodadas encerradas (a primeira finalização de cada rodada vale; correções sobrescrevem)
  const closed = new Map<number, ClosedRound>();
  const roundEvents = sorted.filter(
    (ev): ev is Extract<GameEvent, { game: number; round: number }> =>
      'round' in ev && ev.game === game,
  );
  for (const ev of roundEvents) {
    if (ev.type === 'round_closed' && !closed.has(ev.round)) {
      closed.set(ev.round, {
        number: ev.round,
        scores: { ...ev.scores },
        closedAt: ev.ts,
        word: '',
      });
    }
  }
  for (const ev of roundEvents) {
    if (ev.type === 'scores_corrected') {
      const round = closed.get(ev.round);
      if (round) round.scores = { ...ev.scores };
    }
  }
  // Moderador e palavra de cada rodada encerrada (para o histórico)
  for (const round of Array.from(closed.values())) {
    const summary = replayRound(
      roundEvents.filter((ev) => ev.round === round.number && ev.ts <= round.closedAt),
      game,
      round.number,
    );
    round.moderatorId = summary.moderatorId;
    round.word = summary.word;
  }

  const rounds = Array.from(closed.values()).sort((a, b) => a.number - b.number);
  const currentNumber = rounds.length ? rounds[rounds.length - 1].number + 1 : 1;

  // 4) Rodada atual
  const current = replayRound(
    roundEvents.filter((ev) => ev.round === currentNumber),
    game,
    currentNumber,
  );
  if (current.moderatorId && playersById[current.moderatorId]?.removed) {
    Object.assign(current, emptyRound(game, currentNumber), { submissions: current.submissions });
  }
  for (const id of Object.keys(current.submissions)) {
    if (playersById[id]?.removed) delete current.submissions[id];
  }

  // 5) Totais
  const totals: Record<string, number> = {};
  for (const p of Object.values(playersById)) totals[p.id] = 0;
  for (const round of rounds) {
    for (const [playerId, score] of Object.entries(round.scores)) {
      totals[playerId] = (totals[playerId] ?? 0) + score;
    }
  }

  // 6) Sugestão de rodízio de moderador
  let suggestedModeratorId: string | undefined;
  const lastModerator = rounds[rounds.length - 1]?.moderatorId;
  if (players.length && lastModerator) {
    const idx = players.findIndex((p) => p.id === lastModerator);
    suggestedModeratorId = players[(idx + 1) % players.length].id;
  }

  return {
    players,
    playersById,
    game,
    rounds,
    current,
    totals,
    suggestedModeratorId,
    eventCount: sorted.length,
  };
}

function emptyRound(game: number, number: number): CurrentRound {
  return { game, number, word: '', submissions: {}, phase: 'writing', order: [] };
}

function replayRound(
  events: Extract<GameEvent, { round: number }>[],
  game: number,
  number: number,
): CurrentRound {
  const round = emptyRound(game, number);
  const resetModeratorData = () => {
    round.word = '';
    round.correct = undefined;
    round.phase = 'writing';
    round.order = [];
  };

  for (const ev of events) {
    switch (ev.type) {
      case 'moderator_claimed':
        if (round.moderatorId === ev.by) break;
        if (!round.moderatorId || ev.takeover) {
          round.moderatorId = ev.by;
          resetModeratorData();
          // Se o novo moderador já tinha enviado um blefe, ele deixa de valer.
          delete round.submissions[ev.by];
        }
        break;
      case 'moderator_released':
        if (round.moderatorId === ev.by) {
          round.moderatorId = undefined;
          resetModeratorData();
        }
        break;
      case 'word_set':
        if (round.moderatorId === ev.by) round.word = ev.word;
        break;
      case 'card_submitted':
        if (ev.correct) {
          if (round.moderatorId === ev.by) round.correct = { definition: ev.definition, ts: ev.ts };
        } else if (round.moderatorId !== ev.by) {
          const sub: Submission = {
            playerId: ev.by,
            definition: ev.definition,
            word: ev.word,
            ts: ev.ts,
            stale: false,
            late: round.phase === 'reading',
          };
          round.submissions[ev.by] = sub;
        }
        break;
      case 'phase_set':
        if (round.moderatorId === ev.by) {
          round.phase = ev.phase;
          round.order = ev.phase === 'reading' ? [...ev.order] : [];
          if (ev.phase === 'reading') {
            for (const sub of Object.values(round.submissions)) sub.late = false;
          }
        }
        break;
      default:
        break;
    }
  }

  for (const sub of Object.values(round.submissions)) {
    sub.stale = sub.word !== '' && round.word !== '' && sub.word !== round.word;
  }
  return round;
}

/** Chaves das cartas da rodada que entram na leitura (definições válidas + verdadeira). */
export function readableKeys(round: CurrentRound): string[] {
  const keys = Object.values(round.submissions)
    .filter((s) => !s.stale)
    .map((s) => s.playerId);
  if (round.correct) keys.push(CORRECT_KEY);
  return keys;
}

/** Ordem efetiva de leitura: a ordem sorteada + cartas que chegaram depois, no final. */
export function readingOrder(round: CurrentRound): string[] {
  const available = new Set(readableKeys(round));
  const ordered = round.order.filter((k) => available.has(k));
  for (const k of available) if (!ordered.includes(k)) ordered.push(k);
  return ordered;
}

export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
