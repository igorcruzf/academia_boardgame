import { createContext, useContext } from 'react';
import type { RoomState, NewEvent, Player } from '../game/types';
import type { SyncStatus } from '../sync/roomSync';

/*
 * Contexto da sala, separado do RoomProvider para que componentes comuns possam lê-lo
 * sem puxar a sincronização (mqtt) para o pacote da tela inicial.
 */

export interface RoomApi {
  code: string;
  playerId: string;
  state: RoomState;
  status: SyncStatus;
  receivedRemote: boolean;
  me?: Player;
  isModerator: boolean;
  /** O jogador está com o app aberto agora (sinal de presença recente). */
  isOnline(playerId?: string): boolean;
  /** false nos primeiros segundos, enquanto ainda não dá para saber quem está offline. */
  presenceReady: boolean;
  dispatch(event: NewEvent): void;
  name(playerId?: string): string;
}

export const RoomContext = createContext<RoomApi | null>(null);

/** Igual a useRoom, mas devolve null fora de uma sala. */
export function useOptionalRoom(): RoomApi | null {
  return useContext(RoomContext);
}

export function useRoom(): RoomApi {
  const ctx = useContext(RoomContext);
  if (!ctx) throw new Error('RoomProvider ausente');
  return ctx;
}

