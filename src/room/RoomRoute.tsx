import { useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { normalizeCode, uuid } from '../game/ids';
import { Session, storage } from '../storage';
import { RoomProvider } from './RoomContext';
import RoomShell from './RoomShell';
import JoinScreen from '../screens/JoinScreen';

/**
 * /sala/:code — se este aparelho já tem sessão nessa sala, entra direto (inclusive após
 * recarregar a página). Caso contrário mostra a tela de entrada.
 */
export default function RoomRoute() {
  const params = useParams();
  const code = normalizeCode(params.code ?? '');
  const [session, setSession] = useState<Session | undefined>(() => storage.getSession());
  const [previewId] = useState(uuid);

  if (!code) return <Navigate to="/" replace />;
  if (params.code !== code) return <Navigate to={`/sala/${code}`} replace />;

  const handleSession = (next: Session | undefined) => {
    if (next) storage.setSession(next);
    else storage.clearSession();
    setSession(next);
  };

  if (session?.code === code) {
    return (
      <RoomProvider key={`${code}:${session.playerId}`} code={code} playerId={session.playerId}>
        <RoomShell session={session} onSessionChange={handleSession} />
      </RoomProvider>
    );
  }

  return (
    <RoomProvider key={`${code}:preview`} code={code} playerId={previewId}>
      <JoinScreen previewId={previewId} onJoined={handleSession} />
    </RoomProvider>
  );
}
