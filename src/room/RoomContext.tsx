import { ReactNode, useEffect, useState, useSyncExternalStore } from 'react';
import { RoomApi, RoomContext } from './context';
import { RoomSync } from '../sync/roomSync';

export { useRoom, useOptionalRoom } from './context';
export type { RoomApi } from './context';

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
