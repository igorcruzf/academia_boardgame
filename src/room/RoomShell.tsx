import { useEffect, useRef, useState } from 'react';
import { Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  AppBar,
  BottomNavigation,
  BottomNavigationAction,
  Box,
  Button,
  Chip,
  IconButton,
  ListItemIcon,
  Menu,
  MenuItem,
  Paper,
  Toolbar,
  Tooltip,
  Typography,
} from '@mui/material';
import { MoreVert as MoreVertIcon, IosShare as ShareIcon, Logout as LogoutIcon, Style as StyleIcon, EmojiEvents as EmojiEventsIcon, Group as GroupIcon, Home as HomeIcon, Casino as CasinoIcon } from '@mui/icons-material';
import { useRoom } from './RoomContext';
import { Session } from '../storage';
import { Brand, Page, Section } from '../ui/common';
import { useFeedback } from '../ui/feedback';
import { colors } from '../theme';
import RoundScreen from '../screens/RoundScreen';
import ScoreScreen from '../screens/ScoreScreen';
import PlayersScreen from '../screens/PlayersScreen';
import { useRoomNotifications, useTyping, useWakeLock } from './effects';
import { shareRoom } from './share';
import { mesa, useTable } from './mesa';

export default function RoomShell({
  session,
  onSessionChange,
}: {
  session: Session;
  onSessionChange: (s: Session | undefined) => void;
}) {
  const room = useRoom();
  const { state, me, playerId, dispatch, isModerator, code } = room;
  const { confirm, toast } = useFeedback();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const joinedRef = useRef(false);

  const removed = !!state.playersById[playerId]?.removed;

  // Garante que este aparelho aparece na sala (criação da sala ou sessão restaurada).
  useEffect(() => {
    if (!state.playersById[playerId] && !joinedRef.current) {
      joinedRef.current = true;
      dispatch({ type: 'player_joined', playerId, name: session.name });
    }
  }, [state.playersById, playerId, session.name, dispatch]);

  useTable(room);
  useWakeLock();
  useRoomNotifications();
  const typing = useTyping();

  const leave = async () => {
    setMenuAnchor(null);
    const ok = await confirm(
      isModerator
        ? {
            title: 'Sair da sala?',
            message: `Você está moderando a rodada ${state.current.number}. Ao sair, a moderação fica livre para outra pessoa assumir — as definições já enviadas são mantidas.`,
            confirmText: 'Largar moderação e sair',
            destructive: true,
          }
        : {
            title: 'Sair da sala?',
            message: 'Você pode voltar depois com o mesmo código e continuar com a sua pontuação.',
            confirmText: 'Sair',
          },
    );
    if (!ok) return;
    if (isModerator) {
      dispatch({ type: 'moderator_released', game: state.game, round: state.current.number });
    }
    onSessionChange(undefined);
    navigate('/');
  };

  const share = async () => {
    setMenuAnchor(null);
    const result = await shareRoom(code);
    if (result === 'copied') toast('Link da sala copiado!');
  };

  if (removed) {
    return (
      <Page>
        <Brand />
        <Section title="Você foi removido da sala">
          <Typography sx={{ mb: 2 }}>
            Alguém removeu “{session.name}” da sala {code}. Se foi engano, é só entrar de novo — sua
            pontuação continua lá.
          </Typography>
          <Button
            fullWidth
            size="large"
            variant="contained"
            onClick={() => dispatch({ type: 'player_joined', playerId, name: session.name })}
          >
            Entrar de novo
          </Button>
          <Button fullWidth sx={{ mt: 1 }} onClick={() => (onSessionChange(undefined), navigate('/'))}>
            Voltar ao início
          </Button>
        </Section>
      </Page>
    );
  }

  const base = `/sala/${code}`;
  const tab = location.pathname.endsWith('/placar')
    ? 'placar'
    : location.pathname.endsWith('/jogadores')
      ? 'jogadores'
      : 'rodada';

  return (
    <Box sx={{ minHeight: '100dvh', pb: 'calc(64px + env(safe-area-inset-bottom))' }}>
      <AppBar
        position="sticky"
        elevation={0}
        sx={{
          bgcolor: 'rgba(255,255,255,0.92)',
          backdropFilter: 'blur(8px)',
          color: 'text.primary',
          borderBottom: `1px solid ${colors.block}`,
          pt: 'env(safe-area-inset-top)',
        }}
      >
        <Toolbar sx={{ gap: 1, maxWidth: 560, width: '100%', mx: 'auto', px: 2 }}>
          <Brand size="small" onClick={() => navigate(base)} />
          <Box sx={{ flex: 1 }} />
          <StatusIndicator />
          <Tooltip title="Convidar pessoas">
            <Chip
              label={code}
              onClick={share}
              icon={<ShareIcon />}
              color="primary"
              variant="outlined"
              sx={{ fontWeight: 700, letterSpacing: '0.12em', fontSize: '1rem' }}
            />
          </Tooltip>
          <IconButton aria-label="Mais opções" onClick={(e) => setMenuAnchor(e.currentTarget)} edge="end">
            <MoreVertIcon />
          </IconButton>
          <Menu anchorEl={menuAnchor} open={!!menuAnchor} onClose={() => setMenuAnchor(null)}>
            <MenuItem disabled>
              <Typography variant="body2">
                Você é <strong>{me?.name ?? session.name}</strong>
              </Typography>
            </MenuItem>
            <MenuItem onClick={share}>
              <ListItemIcon>
                <ShareIcon fontSize="small" />
              </ListItemIcon>
              Convidar pessoas
            </MenuItem>
            {mesa() && (
              <MenuItem onClick={() => (setMenuAnchor(null), mesa()?.estante())}>
                <ListItemIcon>
                  <CasinoIcon fontSize="small" />
                </ListItemIcon>
                Trocar de jogo
              </MenuItem>
            )}
            <MenuItem onClick={() => (setMenuAnchor(null), navigate('/'))}>
              <ListItemIcon>
                <HomeIcon fontSize="small" />
              </ListItemIcon>
              Tela inicial
            </MenuItem>
            <MenuItem onClick={leave}>
              <ListItemIcon>
                <LogoutIcon fontSize="small" />
              </ListItemIcon>
              Sair da sala
            </MenuItem>
          </Menu>
        </Toolbar>
      </AppBar>

      <Routes>
        <Route index element={<RoundScreen />} />
        <Route path="placar" element={<ScoreScreen />} />
        <Route path="jogadores" element={<PlayersScreen session={session} onSessionChange={onSessionChange} />} />
        <Route path="*" element={<RoundScreen />} />
      </Routes>

      <Paper
        elevation={8}
        sx={{
          position: 'fixed',
          bottom: 0,
          left: 0,
          right: 0,
          pb: 'env(safe-area-inset-bottom)',
          zIndex: 10,
          // Some enquanto o teclado está aberto, para não cobrir o campo de texto.
          display: typing ? 'none' : 'block',
        }}
      >
        <BottomNavigation
          showLabels
          value={tab}
          onChange={(_, value) => navigate(value === 'rodada' ? base : `${base}/${value}`, { replace: true })}
          sx={{ maxWidth: 560, mx: 'auto' }}
        >
          <BottomNavigationAction
            value="rodada"
            label={isModerator ? 'Moderando' : `Rodada ${state.current.number}`}
            icon={<StyleIcon />}
          />
          <BottomNavigationAction value="placar" label="Placar" icon={<EmojiEventsIcon />} />
          <BottomNavigationAction value="jogadores" label={`Sala (${state.players.length})`} icon={<GroupIcon />} />
        </BottomNavigation>
      </Paper>
    </Box>
  );
}

function StatusIndicator() {
  const { status } = useRoom();
  const label =
    status === 'online'
      ? 'Conectado'
      : status === 'connecting'
        ? 'Conectando… (suas ações ficam salvas e são enviadas ao conectar)'
        : 'Sem conexão — suas ações ficam salvas e são enviadas quando a internet voltar';
  const color = status === 'online' ? '#2e7d32' : status === 'connecting' ? '#ed6c02' : '#d32f2f';
  return (
    <Tooltip title={label} enterTouchDelay={0}>
      <Box
        role="status"
        aria-label={label}
        sx={{
          width: 12,
          height: 12,
          borderRadius: '50%',
          bgcolor: color,
          flexShrink: 0,
          boxShadow: `0 0 0 3px ${color}33`,
          animation: status === 'connecting' ? 'pulse 1.2s ease-in-out infinite' : undefined,
          '@keyframes pulse': { '50%': { opacity: 0.35 } },
        }}
      />
    </Tooltip>
  );
}
