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
  /** O moderador sorteou uma carta do baralho do app (vale só a primeira da rodada). */
  | (EventBase & RoundScoped & { type: 'deck_card_drawn'; card: number })
  | (EventBase &
      RoundScoped & {
        type: 'card_submitted';
        /** Palavra que o jogador viu quando escreveu ('' se ainda não havia sido anunciada). */
        word: string;
        definition: string;
        /**
         * true = definição verdadeira, enviada pelo moderador.
         * Se o moderador enviar com false, é a definição falsa dele (regra de 3–4 jogadores).
         */
        correct: boolean;
      })
  /** Moderador marca a definição de um jogador como igual/muito próxima da verdadeira. */
  | (EventBase & RoundScoped & { type: 'submission_marked'; playerId: string; close: boolean })
  /** `voting`: jeito de votar da rodada, gravado quando a leitura começa (logs antigos não têm). */
  | (EventBase & RoundScoped & { type: 'phase_set'; phase: Phase; order: string[]; voting?: VotingMode })
  /** Voto de `voter` (o próprio jogador, ou o moderador registrando por ele). */
  | (EventBase & RoundScoped & { type: 'vote_cast'; voter: string; choice: string })
  | (EventBase & { type: 'settings_set'; settings: SettingsPatch })
  | (EventBase &
      RoundScoped & {
        type: 'round_closed';
        scores: Record<string, number>;
        /** Rodada anulada (mais de uma definição acertou a verdadeira): o mesmo moderador continua. */
        annulled?: boolean;
      })
  | (EventBase & RoundScoped & { type: 'scores_corrected'; scores: Record<string, number> })
  | (EventBase & { type: 'game_reset'; game: number })
  /** A mesa vai para outro jogo da Igoteca (`to` vazio = desistiu). `code`: sala nova, vazio se for num celular só. */
  | (EventBase & { type: 'table_moved'; to: string; code: string })
  /** Quem organiza passou o papel para outra pessoa. */
  | (EventBase & { type: 'host_passed'; playerId: string });

export type EventType = GameEvent['type'];

type DistributiveOmit<T, K extends keyof any> = T extends unknown ? Omit<T, K> : never;
/** Evento ainda sem id/ts/by (preenchidos ao despachar). */
export type NewEvent = DistributiveOmit<GameEvent, 'id' | 'ts' | 'by'>;

/** writing: recebendo definições · reading: leitura e votação · revealed: resultado à mostra */
export type Phase = 'writing' | 'reading' | 'revealed';

export interface PointRules {
  /** Pontos para quem vota na definição verdadeira. */
  correct: number;
  /** Pontos para o autor de um blefe, por voto recebido. */
  perVote: number;
  /** Pontos para o moderador quando ninguém acerta. */
  moderatorNobody: number;
  /** Pontos para quem escreveu uma definição igual ou muito próxima da verdadeira. */
  close: number;
}

/**
 * spoken: voto falado na roda. A ordem é a da mesa (o app não sabe quem senta onde): cada um, na sua vez,
 *   anuncia o voto em voz alta e toca na letra. Os votos ficam abertos na tela. Vale votar na própria
 *   definição para blefar (não dá ponto).
 * secret: cada um vota escondido no celular, a qualquer momento da leitura, e não vota na própria.
 */
export type VotingMode = 'spoken' | 'secret';

export interface RoomSettings {
  /** De onde vêm as palavras: baralho embutido no app ou dicionário/tabuleiro físico. */
  deck: 'app' | 'board';
  voting: VotingMode;
  /**
   * Mostrar o texto das definições no celular dos jogadores durante a leitura.
   * Desligado (padrão), o moderador lê em voz alta e os jogadores só veem as letras A, B, C…
   * — o blefe continua no jeito de ler, como no jogo de tabuleiro.
   */
  showTexts: boolean;
  points: PointRules;
}

// Salas antigas (sem `voting` no log) continuam no voto secreto; salas novas escolhem na criação.
export const DEFAULT_SETTINGS: RoomSettings = {
  deck: 'app',
  voting: 'secret',
  showTexts: false,
  points: { correct: 2, perVote: 1, moderatorNobody: 3, close: 3 },
};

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
  /** Marcada pelo moderador como igual/muito próxima da verdadeira: não é lida e vale pontos. */
  close: boolean;
  /** Definição falsa escrita pelo próprio moderador (partidas com 3 ou 4 jogadores). */
  leader: boolean;
}

export interface CurrentRound {
  game: number;
  number: number;
  moderatorId?: string;
  word: string;
  /** Carta do baralho do app sorteada nesta rodada (não dá para sortear outra). */
  deckCard?: number;
  correct?: { definition: string; ts: number };
  /** Definições por id de autor (a do moderador, se houver, é o blefe dele). */
  submissions: Record<string, Submission>;
  phase: Phase;
  /** Ordem de leitura: ids de jogador e CORRECT_KEY. */
  order: string[];
  /** Votos: id do votante -> chave da carta escolhida. */
  votes: Record<string, string>;
  /**
   * Jeito de votar desta rodada: fica fixo quando a leitura começa (mudar nas regras vale da próxima
   * leitura em diante). Antes da leitura, acompanha as regras da sala.
   */
  voting: VotingMode;
}

export interface ClosedRound {
  number: number;
  moderatorId?: string;
  word: string;
  scores: Record<string, number>;
  closedAt: number;
  annulled: boolean;
  /** Como a rodada estava ao ser encerrada (definições, autores, votos). */
  details: CurrentRound;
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
  settings: RoomSettings;
  /** Palavras já anunciadas nesta sala (normalizadas), para o sorteio não repetir. */
  usedWords: string[];
  /** Cartas do baralho do app que já saíram nesta sala. */
  usedCards: number[];
  /** Quem criou a sala (o autor das primeiras regras no log). */
  createdBy?: string;
  /** Última troca de jogo combinada (undefined se não houve ou foi cancelada). */
  moved?: { id: string; ts: number; by: string; to: string; code: string };
  /** Última vez que a organização foi passada para alguém. */
  hostPass?: { id: string; by: string; to: string };
  eventCount: number;
}

/** Alteração parcial de configurações (campo a campo; pontos também). */
export type SettingsPatch = Partial<Omit<RoomSettings, 'points'>> & { points?: Partial<PointRules> };
