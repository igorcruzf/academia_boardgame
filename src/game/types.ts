/**
 * O estado de uma sala é derivado de um log de eventos imutáveis.
 * Cada aparelho guarda o log completo e os logs são mesclados por união (id único),
 * então não importa a ordem de chegada nem se algum servidor perdeu dados.
 */

export const CORRECT_KEY = '__correct__';

interface EventBase {
  /** Identificador único (uuid). */
  id: string;
  /** Momento de criação (ms epoch) — usado para ordenar eventos de forma determinística. */
  ts: number;
  /** Jogador que criou o evento. */
  by: string;
}

interface RoundScoped {
  /** Número da partida (incrementado em "Nova partida"). */
  game: number;
  /** Número da rodada dentro da partida. */
  round: number;
}

export type GameEvent =
  | (EventBase & { type: 'player_joined'; playerId: string; name: string })
  | (EventBase & { type: 'player_removed'; playerId: string })
  | (EventBase & RoundScoped & { type: 'moderator_claimed'; takeover: boolean })
  | (EventBase & RoundScoped & { type: 'moderator_released' })
  | (EventBase & RoundScoped & { type: 'word_set'; word: string })
  | (EventBase &
      RoundScoped & {
        type: 'card_submitted';
        /** Palavra que o jogador viu quando escreveu ('' se ainda não havia sido anunciada). */
        word: string;
        definition: string;
        /** true = definição verdadeira, enviada pelo moderador. */
        correct: boolean;
      })
  | (EventBase & RoundScoped & { type: 'phase_set'; phase: Phase; order: string[] })
  | (EventBase & RoundScoped & { type: 'round_closed'; scores: Record<string, number> })
  | (EventBase & RoundScoped & { type: 'scores_corrected'; scores: Record<string, number> })
  | (EventBase & { type: 'game_reset'; game: number });

export type EventType = GameEvent['type'];

type DistributiveOmit<T, K extends keyof any> = T extends unknown ? Omit<T, K> : never;
/** Evento ainda sem id/ts/by (preenchidos ao despachar). */
export type NewEvent = DistributiveOmit<GameEvent, 'id' | 'ts' | 'by'>;

export type Phase = 'writing' | 'reading';

export interface Player {
  id: string;
  name: string;
  joinedAt: number;
  removed: boolean;
}

export interface Submission {
  playerId: string;
  definition: string;
  word: string;
  ts: number;
  /** Escrita para uma palavra diferente da atual. */
  stale: boolean;
  /** Chegou depois que a leitura começou. */
  late: boolean;
}

export interface CurrentRound {
  game: number;
  number: number;
  moderatorId?: string;
  word: string;
  correct?: { definition: string; ts: number };
  /** Definições dos jogadores (exceto moderador), por id de jogador. */
  submissions: Record<string, Submission>;
  phase: Phase;
  /** Ordem de leitura: ids de jogador e CORRECT_KEY. */
  order: string[];
}

export interface ClosedRound {
  number: number;
  moderatorId?: string;
  word: string;
  scores: Record<string, number>;
  closedAt: number;
}

export interface RoomState {
  /** Jogadores ativos, em ordem de entrada. */
  players: Player[];
  playersById: Record<string, Player>;
  game: number;
  rounds: ClosedRound[];
  current: CurrentRound;
  totals: Record<string, number>;
  /** Sugestão de próximo moderador (rodízio pela ordem de entrada). */
  suggestedModeratorId?: string;
  eventCount: number;
}
