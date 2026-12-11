import { FormEvent, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Box, Button, Divider, InputAdornment, Stack, TextField, Typography } from '@mui/material';
import { Edit as EditIcon, MeetingRoom as MeetingRoomIcon, ArrowForward as ArrowForwardIcon } from '@mui/icons-material';
import { Brand, Page, Section } from '../ui/common';
import { storage } from '../storage';
import { newRoomCode, normalizeCode, uuid } from '../game/ids';
import { LIMITS } from '../game/validate';
import { cryptoAvailable } from '../sync/crypto';

export default function HomeScreen() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const session = useMemo(() => storage.getSession(), []);
  const [name, setName] = useState(storage.getLastName());
  const [code, setCode] = useState(normalizeCode(params.get('sala') ?? params.get('room') ?? ''));
  const [nameError, setNameError] = useState('');
  const [codeError, setCodeError] = useState('');

  const trimmedName = name.trim();

  const requireName = () => {
    if (!trimmedName) {
      setNameError('Como você quer aparecer para os outros?');
      return false;
    }
    storage.setLastName(trimmedName);
    return true;
  };

  const createRoom = () => {
    if (!requireName()) return;
    const newCode = newRoomCode();
    storage.setSession({ code: newCode, playerId: uuid(), name: trimmedName });
    navigate(`/sala/${newCode}`);
  };

  const joinRoom = (e?: FormEvent) => {
    e?.preventDefault();
    const normalized = normalizeCode(code);
    if (normalized.length < 3) {
      setCodeError('Digite o código da sala (ex.: KQWZ).');
      return;
    }
    if (trimmedName) storage.setLastName(trimmedName);
    navigate(`/sala/${normalized}`);
  };

  if (!cryptoAvailable()) {
    return (
      <Page>
        <Brand />
        <Section title="Navegador não suportado">
          <Typography>
            Abra o Academia por um endereço https (ou atualize o navegador) para jogar.
          </Typography>
        </Section>
      </Page>
    );
  }

  return (
    <Page>
      <Box sx={{ mt: { xs: 3, sm: 6 }, mb: 1, textAlign: 'center' }}>
        <Brand />
        <Typography sx={{ mt: 1, fontSize: '1.25rem' }}>
          Blefar é imprescindível… <br /> Saber é consequência!
        </Typography>
      </Box>

      {session && (
        <Section highlight title="Partida em andamento">
          <Typography sx={{ mb: 2 }}>
            Você está na sala <strong>{session.code}</strong> como <strong>{session.name}</strong>.
          </Typography>
          <Button
            fullWidth
            size="large"
            variant="contained"
            endIcon={<ArrowForwardIcon />}
            onClick={() => navigate(`/sala/${session.code}`)}
          >
            Voltar para a sala
          </Button>
        </Section>
      )}

      <Section>
        <TextField
          label="Seu nome"
          value={name}
          autoComplete="nickname"
          inputProps={{ maxLength: LIMITS.name }}
          onChange={(e) => {
            setName(e.target.value);
            setNameError('');
          }}
          error={!!nameError}
          helperText={nameError || ' '}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <EditIcon color="primary" />
              </InputAdornment>
            ),
          }}
        />
        <Button fullWidth size="large" variant="contained" onClick={createRoom}>
          Criar sala nova
        </Button>

        <Divider sx={{ my: 2.5, color: 'text.secondary' }}>ou entre numa sala</Divider>

        <Stack component="form" direction="row" gap={1} alignItems="flex-start" onSubmit={joinRoom}>
          <TextField
            label="Código da sala"
            value={code}
            onChange={(e) => {
              setCode(normalizeCode(e.target.value));
              setCodeError('');
            }}
            error={!!codeError}
            helperText={codeError || ' '}
            inputProps={{
              autoCapitalize: 'characters',
              autoCorrect: 'off',
              spellCheck: false,
              style: { letterSpacing: '0.2em', fontWeight: 700, textTransform: 'uppercase' },
            }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <MeetingRoomIcon color="primary" />
                </InputAdornment>
              ),
            }}
          />
          <Button type="submit" variant="outlined" sx={{ minHeight: 56, flexShrink: 0 }}>
            Entrar
          </Button>
        </Stack>
      </Section>
    </Page>
  );
}
