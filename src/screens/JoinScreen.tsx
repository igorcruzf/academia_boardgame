import { FormEvent, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Button, Chip, CircularProgress, Stack, TextField, Typography } from '@mui/material';
import { ArrowBack as ArrowBackIcon, Person as PersonIcon } from '@mui/icons-material';
import { Brand, Page, Section } from '../ui/common';
import { useRoom } from '../room/RoomContext';
import { Session, storage } from '../storage';
import { LIMITS } from '../game/validate';
import { Player } from '../game/types';

export default function JoinScreen({
  previewId,
  onJoined,
}: {
  previewId: string;
  onJoined: (session: Session) => void;
}) {
  const navigate = useNavigate();
  const { code, state, receivedRemote, dispatch } = useRoom();
  const [name, setName] = useState(storage.getLastName());
  const [error, setError] = useState('');
  const [searchingTooLong, setSearchingTooLong] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setSearchingTooLong(true), 6000);
    return () => window.clearTimeout(t);
  }, []);

  const trimmed = name.trim();
  const sameName = state.players.find((p) => p.name.toLocaleLowerCase() === trimmed.toLocaleLowerCase());

  const enterAs = (player: Player) => {
    storage.setLastName(player.name);
    onJoined({ code, playerId: player.id, name: player.name });
  };

  const join = (e?: FormEvent) => {
    e?.preventDefault();
    if (!trimmed) {
      setError('Digite seu nome para entrar.');
      return;
    }
    if (sameName) {
      setError(`Já existe “${sameName.name}” nesta sala. Se for você, toque no seu nome acima.`);
      return;
    }
    storage.setLastName(trimmed);
    dispatch({ type: 'player_joined', playerId: previewId, name: trimmed });
    onJoined({ code, playerId: previewId, name: trimmed });
  };

  const hasPlayers = state.players.length > 0;

  return (
    <Page>
      <Stack direction="row" alignItems="center" gap={1}>
        <Button startIcon={<ArrowBackIcon />} onClick={() => navigate('/')}>
          Início
        </Button>
      </Stack>
      <Brand />
      <Typography variant="h2" textAlign="center">
        Sala <span style={{ letterSpacing: '0.15em' }}>{code}</span>
      </Typography>

      <Section title={hasPlayers ? 'Já estão na sala' : undefined}>
        {hasPlayers ? (
          <>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              Já jogou nesta sala em outro aparelho ou recarregou? Toque no seu nome para continuar de onde parou.
            </Typography>
            <Stack direction="row" flexWrap="wrap" gap={1}>
              {state.players.map((p) => (
                <Chip
                  key={p.id}
                  icon={<PersonIcon />}
                  label={p.name}
                  onClick={() => enterAs(p)}
                  color="primary"
                  variant="outlined"
                  sx={{ fontSize: '1.05rem', height: 40 }}
                />
              ))}
            </Stack>
          </>
        ) : receivedRemote || searchingTooLong ? (
          <Alert severity="info">
            Ainda não encontramos ninguém nesta sala. Confira se o código está certo — ou entre mesmo
            assim se você é o primeiro.
          </Alert>
        ) : (
          <Stack direction="row" alignItems="center" gap={1.5}>
            <CircularProgress size={22} />
            <Typography>Procurando a sala…</Typography>
          </Stack>
        )}
      </Section>

      <Section title={hasPlayers ? 'Ou entre como novo jogador' : 'Seu nome'}>
        <Stack component="form" gap={1} onSubmit={join}>
          <TextField
            label="Seu nome"
            value={name}
            autoComplete="nickname"
            inputProps={{ maxLength: LIMITS.name }}
            onChange={(e) => {
              setName(e.target.value);
              setError('');
            }}
            error={!!error}
            helperText={error || ' '}
          />
          {sameName && !error && (
            <Alert
              severity="warning"
              action={
                <Button color="inherit" onClick={() => enterAs(sameName)}>
                  Sou eu
                </Button>
              }
            >
              Já existe “{sameName.name}” nesta sala.
            </Alert>
          )}
          <Button type="submit" size="large" variant="contained" disabled={!!sameName}>
            Entrar na sala
          </Button>
        </Stack>
      </Section>
    </Page>
  );
}
