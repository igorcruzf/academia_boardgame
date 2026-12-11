import { useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { PersonRemove as PersonRemoveIcon, Edit as EditIcon, IosShare as ShareIcon } from '@mui/icons-material';
import { useRoom } from '../room/RoomContext';
import { Page, Section } from '../ui/common';
import { useFeedback } from '../ui/feedback';
import { Session } from '../storage';
import { LIMITS } from '../game/validate';
import { roomLink, shareRoom } from '../room/share';

export default function PlayersScreen({
  session,
  onSessionChange,
}: {
  session: Session;
  onSessionChange: (s: Session) => void;
}) {
  const { state, playerId, dispatch, code } = useRoom();
  const { confirm, toast } = useFeedback();
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState(session.name);

  const remove = async (id: string, name: string) => {
    const isMod = state.current.moderatorId === id;
    const ok = await confirm({
      title: `Remover ${name}?`,
      message: isMod
        ? `${name} está moderando a rodada atual — a moderação ficará livre. A pontuação de ${name} é mantida caso volte.`
        : `Use para quem saiu do jogo ou entrou duplicado. A pontuação de ${name} é mantida caso volte.`,
      confirmText: 'Remover',
      destructive: true,
    });
    if (ok) dispatch({ type: 'player_removed', playerId: id });
  };

  const rename = () => {
    const name = newName.trim();
    if (!name) return;
    const taken = state.players.some(
      (p) => p.id !== playerId && p.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
    );
    if (taken) {
      toast('Já tem alguém com esse nome na sala.', 'warning');
      return;
    }
    dispatch({ type: 'player_joined', playerId, name });
    onSessionChange({ ...session, name });
    setRenaming(false);
  };

  return (
    <Page bottomPadding={4}>
      <Typography variant="h2" sx={{ mt: 1 }}>
        Jogadores
      </Typography>

      <Section>
        <Stack divider={<Divider flexItem />} gap={1}>
          {state.players.map((p) => (
            <Stack key={p.id} direction="row" alignItems="center" gap={1} sx={{ minHeight: 44 }}>
              <Typography fontWeight={700} noWrap sx={{ flex: 1, minWidth: 0 }}>
                {p.name}
              </Typography>
              {state.current.moderatorId === p.id && <Chip size="small" color="primary" label="moderando" />}
              {p.id === playerId ? (
                <>
                  <Chip size="small" label="você" />
                  <IconButton aria-label="Mudar meu nome" onClick={() => setRenaming(true)}>
                    <EditIcon />
                  </IconButton>
                </>
              ) : (
                <IconButton aria-label={`Remover ${p.name}`} onClick={() => void remove(p.id, p.name)}>
                  <PersonRemoveIcon />
                </IconButton>
              )}
            </Stack>
          ))}
        </Stack>
      </Section>

      <Section title="Chamar mais gente">
        <Typography sx={{ mb: 1 }}>
          Código da sala:{' '}
          <Box component="strong" sx={{ letterSpacing: '0.15em', fontSize: '1.4rem' }}>
            {code}
          </Box>
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2, wordBreak: 'break-all' }}>
          {roomLink(code)}
        </Typography>
        <Button
          fullWidth
          variant="contained"
          startIcon={<ShareIcon />}
          onClick={async () => {
            if ((await shareRoom(code)) === 'copied') toast('Link da sala copiado!');
          }}
        >
          Enviar convite
        </Button>
      </Section>

      <Dialog open={renaming} onClose={() => setRenaming(false)}>
        <DialogTitle sx={{ fontWeight: 700 }}>Mudar meu nome</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            sx={{ mt: 1 }}
            label="Nome"
            value={newName}
            inputProps={{ maxLength: LIMITS.name }}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && rename()}
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setRenaming(false)}>Cancelar</Button>
          <Button variant="contained" onClick={rename} disabled={!newName.trim()}>
            Salvar
          </Button>
        </DialogActions>
      </Dialog>
    </Page>
  );
}
