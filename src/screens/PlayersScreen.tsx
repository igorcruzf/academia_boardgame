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
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { ManageAccounts as PassHostIcon, PersonRemove as PersonRemoveIcon, Edit as EditIcon, IosShare as ShareIcon } from '@mui/icons-material';
import { useRoom } from '../room/RoomContext';
import { Page, Section } from '../ui/common';
import { SettingsPatch } from '../game/types';
import { ReadingAndPoints, VotingChoice } from './RulesFields';
import { useFeedback } from '../ui/feedback';
import { Session } from '../storage';
import { LIMITS } from '../game/validate';
import { roomLink, shareRoom } from '../room/share';
import { mesa, tableHost } from '../room/mesa';

export default function PlayersScreen({
  session,
  onSessionChange,
}: {
  session: Session;
  onSessionChange: (s: Session) => void;
}) {
  const { state, playerId, dispatch, code, isOnline, presenceReady } = useRoom();
  const { confirm, toast } = useFeedback();
  // Organizar (levar a mesa para outro jogo) só existe com a Mesa da Igoteca.
  const hostId = mesa() ? tableHost(state, isOnline, presenceReady)?.id : undefined;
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
        Sala {code}
      </Typography>

      <Section>
        <Stack divider={<Divider flexItem />} gap={1}>
          {state.players.map((p) => (
            <Stack key={p.id} direction="row" alignItems="center" gap={1} sx={{ minHeight: 44 }}>
              <Box
                aria-label={isOnline(p.id) ? 'online' : 'offline'}
                title={isOnline(p.id) ? 'Com o app aberto' : 'Sem sinal recente'}
                sx={{
                  width: 10,
                  height: 10,
                  borderRadius: '50%',
                  flexShrink: 0,
                  bgcolor: isOnline(p.id) ? '#2e7d32' : presenceReady ? '#bdbdbd' : 'transparent',
                  border: presenceReady || isOnline(p.id) ? 'none' : '1px dashed #bdbdbd',
                }}
              />
              <Typography fontWeight={700} noWrap sx={{ flex: 1, minWidth: 0 }}>
                {p.name}
              </Typography>
              {hostId === p.id && <Chip size="small" variant="outlined" label="organiza" />}
              {state.current.moderatorId === p.id && <Chip size="small" color="primary" label="moderando" />}
              {p.id === playerId ? (
                <>
                  <Chip size="small" label="você" />
                  <IconButton aria-label="Mudar meu nome" onClick={() => setRenaming(true)}>
                    <EditIcon />
                  </IconButton>
                </>
              ) : (
                <>
                  {hostId === playerId && isOnline(p.id) && (
                    <IconButton aria-label={`Passar a organização para ${p.name}`} title="Passar a organização" onClick={() => mesa()?.passa(p.id)}>
                      <PassHostIcon />
                    </IconButton>
                  )}
                  <IconButton aria-label={`Remover ${p.name}`} onClick={() => void remove(p.id, p.name)}>
                    <PersonRemoveIcon />
                  </IconButton>
                </>
              )}
            </Stack>
          ))}
        </Stack>
      </Section>

      {presenceReady && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: -1 }}>
          Bolinha verde: está com o app aberto agora.
        </Typography>
      )}

      <RoomSettingsSection />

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

function RoomSettingsSection() {
  const { state, dispatch } = useRoom();
  const { settings } = state;
  const set = (patch: SettingsPatch) => dispatch({ type: 'settings_set', settings: patch });

  return (
    <Section title="Regras da sala">
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        Cartas
      </Typography>
      <ToggleButtonGroup
        exclusive
        fullWidth
        color="primary"
        value={settings.deck}
        onChange={(_, v) => v && v !== settings.deck && set({ deck: v })}
        aria-label="Origem das palavras"
      >
        <ToggleButton value="app" sx={{ textTransform: 'none', fontSize: '1rem' }}>
          Cartas do app
        </ToggleButton>
        <ToggleButton value="board" sx={{ textTransform: 'none', fontSize: '1rem' }}>
          Cartas físicas / livre
        </ToggleButton>
      </ToggleButtonGroup>

      <Typography variant="body2" color="text.secondary" sx={{ mt: 2.5, mb: 1 }}>
        Votação (vale a partir da próxima leitura)
      </Typography>
      <VotingChoice value={settings.voting} onChange={(v) => v !== settings.voting && set({ voting: v })} />

      <ReadingAndPoints rules={settings} onChange={set} />
    </Section>
  );
}

