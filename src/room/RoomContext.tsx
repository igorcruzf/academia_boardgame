import { createContext, ReactNode, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { RoomState, NewEvent, Player } from '../game/types';
import { RoomSync, SyncStatus } from '../sync/roomSync';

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

const RoomContext = createContext<RoomApi | null>(null);

/** Igual a useRoom, mas devolve null fora de uma sala. */
export function useOptionalRoom(): RoomApi | null {
  return useContext(RoomContext);
}

export function useRoom(): RoomApi {
  const ctx = useContext(RoomContext);
  if (!ctx) throw new Error('RoomProvider ausente');
  return ctx;
}

export function RoomProvider({
  code,
  playerId,
  children,
}: {
  code: string;
  playerId: string;
  children: ReactNode;
}) {
  const [sync] = useState(() => new RoomSync(code, playerId));

  useEffect(() => {
    void sync.start();
    return () => sync.stop();
  }, [sync]);

  // Snapshot imutável de tudo que a UI lê do sync.
  const snapshot = useSyncExternalStore(sync.subscribe, () => sync.getState());
  const status = useSyncExternalStore(sync.subscribe, () => sync.status);
  const receivedRemote = useSyncExternalStore(sync.subscribe, () => sync.receivedRemote);
  const online = useSyncExternalStore(sync.subscribe, sync.getOnline);
  const presenceReady = useSyncExternalStore(sync.subscribe, () => sync.presenceReady);

  const api: RoomApi = {
    code,
    playerId,
    state: snapshot,
    status,
    receivedRemote,
    me: snapshot.playersById[playerId],
    isModerator: snapshot.current.moderatorId === playerId,
    isOnline: (id) => !!id && online.includes(id),
    presenceReady,
    dispatch: (event) => sync.dispatch(event),
    name: (id) => (id ? (snapshot.playersById[id]?.name ?? 'Jogador') : 'Ninguém'),
  };

  return <RoomContext.Provider value={api}>{children}</RoomContext.Provider>;
}
