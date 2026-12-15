import { GameEvent } from './types';

export const LIMITS = {
  name: 24,
  word: 200,
  definition: 600,
};

const isStr = (v: unknown, max: number, min = 0): v is string =>
  typeof v === 'string' && v.length >= min && v.length <= max;
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const isId = (v: unknown): v is string => isStr(v, 64, 1);

function isScores(v: unknown): v is Record<string, number> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  return Object.entries(v).every(
    ([k, n]) => isId(k) && typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 1000,
  );
}

const isPoint = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 20;

function isSettings(v: unknown): boolean {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const s = v as Record<string, unknown>;
  if (s.deck !== undefined && s.deck !== 'app' && s.deck !== 'board') return false;
  if (s.showTexts !== undefined && typeof s.showTexts !== 'boolean') return false;
  if (s.voting !== undefined && s.voting !== 'spoken' && s.voting !== 'secret') return false;
  if (s.points !== undefined) {
    if (!s.points || typeof s.points !== 'object') return false;
    const p = s.points as Record<string, unknown>;
    for (const key of ['correct', 'perVote', 'moderatorNobody', 'close']) {
      if (p[key] !== undefined && !isPoint(p[key])) return false;
    }
  }
  return true;
}

/** Valida um evento recebido da rede. Eventos inválidos são descartados. */
export function isValidEvent(v: unknown): v is GameEvent {
  if (!v || typeof v !== 'object') return false;
  const e = v as Record<string, unknown>;
  if (!isId(e.id) || !isInt(e.ts) || !isId(e.by)) return false;
  const roundOk = isInt(e.game) && isInt(e.round) && (e.game as number) >= 1 && (e.round as number) >= 1;

  switch (e.type) {
    case 'player_joined':
      return isId(e.playerId) && isStr(e.name, LIMITS.name, 1);
    case 'player_removed':
    case 'host_passed':
      return isId(e.playerId);
    case 'moderator_claimed':
      return roundOk && typeof e.takeover === 'boolean';
    case 'moderator_released':
      return roundOk;
    case 'word_set':
      return roundOk && isStr(e.word, LIMITS.word);
    case 'card_submitted':
      return (
        roundOk &&
        isStr(e.word, LIMITS.word) &&
        isStr(e.definition, LIMITS.definition, 1) &&
        typeof e.correct === 'boolean'
      );
    case 'deck_card_drawn':
      return roundOk && isInt(e.card) && (e.card as number) >= 0 && (e.card as number) < 100000;
    case 'submission_marked':
      return roundOk && isId(e.playerId) && typeof e.close === 'boolean';
    case 'phase_set':
      return (
        roundOk &&
        (e.phase === 'writing' || e.phase === 'reading' || e.phase === 'revealed') &&
        Array.isArray(e.order) &&
        e.order.length <= 100 &&
        e.order.every(isId) &&
        (e.voting === undefined || e.voting === 'spoken' || e.voting === 'secret')
      );
    case 'vote_cast':
      return roundOk && isId(e.voter) && isStr(e.choice, 64);
    case 'settings_set':
      return isSettings(e.settings);
    case 'round_closed':
      return roundOk && isScores(e.scores) && (e.annulled === undefined || typeof e.annulled === 'boolean');
    case 'scores_corrected':
      return roundOk && isScores(e.scores);
    case 'game_reset':
      return isInt(e.game) && (e.game as number) >= 2;
    case 'table_moved':
      return isStr(e.to, 40) && /^[a-z0-9-]*$/.test(e.to) && isStr(e.code, 12) && /^[A-Z0-9]*$/.test(e.code);
    default:
      return false;
  }
}
