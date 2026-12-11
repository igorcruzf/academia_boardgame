import {
  ClosedRound,
  CORRECT_KEY,
  CurrentRound,
  DEFAULT_SETTINGS,
  GameEvent,
  Player,
  PointRules,
  RoomSettings,
  RoomState,
  Submission,
} from './types';

/** Normaliza uma palavra para comparação (sem acento, minúscula, sem espaços extras). */
export function normalizeWord(word: string): string {
  return word
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/\s+/g, ' ')
    .trim();
}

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

  // Configurações da sala (última escrita vence, campo a campo)
  const settings: RoomSettings = { ...DEFAULT_SETTINGS, points: { ...DEFAULT_SETTINGS.points } };
  const usedWords = new Set<string>();
  const usedCards = new Set<number>();
  for (const ev of sorted) {
    if (ev.type === 'settings_set') {
      if (ev.settings.deck) settings.deck = ev.settings.deck;
      if (typeof ev.settings.showTexts === 'boolean') settings.showTexts = ev.settings.showTexts;
      if (ev.settings.points) settings.points = { ...settings.points, ...ev.settings.points };
    } else if (ev.type === 'word_set' && ev.word) {
      usedWords.add(normalizeWord(ev.word));
    } else if (ev.type === 'deck_card_drawn') {
      usedCards.add(ev.card);
    }
  }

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
        annulled: !!ev.annulled,
        word: '',
        details: emptyRound(game, ev.round),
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
    round.details = summary;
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
    const removedId = current.moderatorId;
    Object.assign(current, emptyRound(game, currentNumber), { submissions: current.submissions });
    delete current.submissions[removedId];
    for (const sub of Object.values(current.submissions)) sub.close = false;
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

  // 6) Sugestão de rodízio de moderador (rodada anulada: o mesmo moderador sorteia outra palavra)
  let suggestedModeratorId: string | undefined;
  const last = rounds[rounds.length - 1];
  const lastModerator = last?.moderatorId;
  if (players.length && lastModerator) {
    const idx = players.findIndex((p) => p.id === lastModerator);
    suggestedModeratorId =
      last.annulled && idx >= 0 ? lastModerator : players[(idx + 1) % players.length].id;
  }

  return {
    players,
    playersById,
    game,
    rounds,
    current,
    totals,
    suggestedModeratorId,
    settings,
    usedWords: [...usedWords],
    usedCards: [...usedCards],
    eventCount: sorted.length,
  };
}

function emptyRound(game: number, number: number): CurrentRound {
  return { game, number, word: '', submissions: {}, phase: 'writing', order: [], votes: {} };
}

function replayRound(
  events: Extract<GameEvent, { round: number }>[],
  game: number,
  number: number,
): CurrentRound {
  const round = emptyRound(game, number);
  const resetModeratorData = () => {
    // A definição falsa do moderador anterior e as marcações dele deixam de valer.
    for (const sub of Object.values(round.submissions)) {
      if (sub.leader) delete round.submissions[sub.playerId];
      else sub.close = false;
    }
    round.word = '';
    round.correct = undefined;
    round.phase = 'writing';
    round.order = [];
    round.votes = {};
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
      case 'deck_card_drawn':
        // Uma carta por rodada: sortear de novo não vale (nem trocando de moderador).
        if (round.moderatorId === ev.by && round.deckCard === undefined) round.deckCard = ev.card;
        break;
      case 'card_submitted':
        if (ev.correct) {
          if (round.moderatorId === ev.by) round.correct = { definition: ev.definition, ts: ev.ts };
        } else {
          const sub: Submission = {
            playerId: ev.by,
            definition: ev.definition,
            word: ev.word,
            ts: ev.ts,
            stale: false,
            late: round.phase !== 'writing',
            close: false,
            leader: round.moderatorId === ev.by,
          };
          round.submissions[ev.by] = sub;
        }
        break;
      case 'submission_marked': {
        const sub = round.submissions[ev.playerId];
        if (round.moderatorId === ev.by && sub && !sub.leader) sub.close = ev.close;
        break;
      }
      case 'phase_set':
        if (round.moderatorId === ev.by) {
          if (ev.phase === 'writing') {
            round.order = [];
            round.votes = {};
          } else {
            if (round.phase === 'writing') {
              for (const sub of Object.values(round.submissions)) sub.late = false;
            }
            if (ev.order.length || ev.phase === 'reading') round.order = [...ev.order];
          }
          round.phase = ev.phase;
        }
        break;
      case 'vote_cast': {
        const byModerator = ev.by === round.moderatorId;
        const allowed =
          (round.phase === 'reading' && (ev.by === ev.voter || byModerator)) ||
          (round.phase === 'revealed' && byModerator);
        if (!allowed || ev.voter === round.moderatorId || ev.choice === ev.voter) break;
        if (round.submissions[ev.voter]?.close) break; // quem acertou a definição não vota
        if (ev.choice === '') delete round.votes[ev.voter];
        else if (ev.choice === CORRECT_KEY || round.submissions[ev.choice]) round.votes[ev.voter] = ev.choice;
        break;
      }
      default:
        break;
    }
  }

  for (const sub of Object.values(round.submissions)) {
    sub.stale = sub.word !== '' && round.word !== '' && sub.word !== round.word;
    if (sub.stale) sub.close = false;
  }
  // Votos de quem acertou a definição, ou em cartas que não são lidas, não contam.
  for (const [voter, choice] of Object.entries(round.votes)) {
    const target = round.submissions[choice];
    if (
      round.submissions[voter]?.close ||
      (choice !== CORRECT_KEY && (!target || target.close || target.stale))
    ) {
      delete round.votes[voter];
    }
  }
  return round;
}

/** Chaves das cartas da rodada que entram na leitura (definições válidas + verdadeira). */
export function readableKeys(round: CurrentRound): string[] {
  const keys = Object.values(round.submissions)
    .filter((s) => !s.stale && !s.close)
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

/** Votos recebidos por carta. */
export function voteCounts(round: CurrentRound): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const choice of Object.values(round.votes)) counts[choice] = (counts[choice] ?? 0) + 1;
  return counts;
}

/** Letra de cada definição na leitura: A, B, C… */
export function letter(index: number): string {
  return index < 26 ? String.fromCharCode(65 + index) : String(index + 1);
}

/** Jogadores cuja definição foi marcada como igual/muito próxima da verdadeira. */
export function closeAuthors(round: CurrentRound): string[] {
  return Object.values(round.submissions)
    .filter((s) => s.close && !s.stale)
    .map((s) => s.playerId);
}

/**
 * Pontuação pelas regras do manual:
 * - quem votou na verdadeira ganha `correct`;
 * - o autor de um blefe ganha `perVote` por voto recebido (a definição falsa do moderador não);
 * - quem escreveu uma definição igual/muito próxima da verdadeira ganha `close`;
 * - se ninguém acertou (e houve votos), o moderador ganha `moderatorNobody`.
 */
export function computeScores(
  round: CurrentRound,
  playerIds: string[],
  points: PointRules,
): Record<string, number> {
  const scores: Record<string, number> = {};
  for (const id of playerIds) scores[id] = 0;
  let anyCorrect = false;
  const voters = Object.entries(round.votes);
  for (const [voter, choice] of voters) {
    if (choice === CORRECT_KEY) {
      anyCorrect = true;
      if (voter in scores) scores[voter] += points.correct;
    } else if (choice !== voter && choice !== round.moderatorId && choice in scores) {
      scores[choice] += points.perVote;
    }
  }
  for (const id of closeAuthors(round)) {
    if (id in scores) scores[id] += points.close;
  }
  if (!anyCorrect && voters.length && round.moderatorId && round.moderatorId in scores) {
    scores[round.moderatorId] += points.moderatorNobody;
  }
  return scores;
}

export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
