import { useState } from 'react';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Stack,
  Typography,
} from '@mui/material';
import { Edit as EditIcon, Replay as ReplayIcon } from '@mui/icons-material';
import { useRoom } from '../room/RoomContext';
import { Page, ScoreStepper, Section } from '../ui/common';
import { useFeedback } from '../ui/feedback';
import { ClosedRound } from '../game/types';
import { colors } from '../theme';
import crownIcon from '../assets/crown.png';
import RevealList from './RevealList';

export default function ScoreScreen() {
  const { state, playerId, name, dispatch } = useRoom();
  const { confirm, toast } = useFeedback();
  const [editing, setEditing] = useState<ClosedRound | null>(null);
  const [viewing, setViewing] = useState<ClosedRound | null>(null);

  const ranking = [...state.players].sort(
    (a, b) => (state.totals[b.id] ?? 0) - (state.totals[a.id] ?? 0) || a.joinedAt - b.joinedAt,
  );
  const best = ranking.length ? (state.totals[ranking[0].id] ?? 0) : 0;
  const anyRound = state.rounds.length > 0;

  const newGame = async () => {
    const ok = await confirm({
      title: 'Começar nova partida?',
      message:
        'O placar de todos volta para zero e a contagem de rodadas recomeça. Os jogadores continuam na sala.',
      confirmText: 'Zerar placar',
      destructive: true,
    });
    if (!ok) return;
    dispatch({ type: 'game_reset', game: state.game + 1 });
    toast('Nova partida começou!');
  };

  return (
    <Page bottomPadding={4}>
      <Typography variant="h2" sx={{ mt: 1 }}>
        Placar
      </Typography>
      <Typography color="text.secondary" sx={{ mt: -1.5 }}>
        {anyRound
          ? `${state.rounds.length} ${state.rounds.length === 1 ? 'rodada encerrada' : 'rodadas encerradas'}`
          : 'Nenhuma rodada encerrada ainda.'}
      </Typography>

      <Stack gap={1}>
        {ranking.map((p, i) => {
          const total = state.totals[p.id] ?? 0;
          const leader = anyRound && total === best;
          return (
            <Stack
              key={p.id}
              direction="row"
              alignItems="center"
              gap={1.5}
              sx={{
                p: 1.5,
                borderRadius: 3,
                bgcolor: leader ? colors.yellow : 'background.paper',
                border: `1px solid ${leader ? '#e2c96a' : 'rgba(7,27,207,0.18)'}`,
              }}
            >
              <Box sx={{ width: 32, textAlign: 'center', flexShrink: 0 }}>
                {leader ? (
                  <img src={crownIcon} alt="Líder" width={30} height={30} />
                ) : (
                  <Typography fontWeight={700} color="text.secondary">
                    {i + 1}º
                  </Typography>
                )}
              </Box>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography fontWeight={700} noWrap>
                  {p.name}
                  {p.id === playerId ? ' (você)' : ''}
                </Typography>
                {anyRound && (
                  <Stack direction="row" gap={0.5} sx={{ overflowX: 'auto', mt: 0.5, pb: 0.25 }}>
                    {state.rounds.map((r) => (
                      <Box
                        key={r.number}
                        title={`Rodada ${r.number}`}
                        sx={{
                          minWidth: 30,
                          px: 0.5,
                          textAlign: 'center',
                          borderRadius: 1,
                          fontSize: '0.85rem',
                          bgcolor: r.moderatorId === p.id ? colors.primaryWeak : colors.block,
                        }}
                      >
                        {r.scores[p.id] ?? 0}
                      </Box>
                    ))}
                  </Stack>
                )}
              </Box>
              <Typography sx={{ fontWeight: 700, fontSize: '1.6rem', minWidth: 44, textAlign: 'right' }}>
                {total}
              </Typography>
            </Stack>
          );
        })}
      </Stack>
      {anyRound && (
        <Typography variant="body2" color="text.secondary">
          Os quadradinhos são os pontos por rodada; em azul, a rodada em que a pessoa moderou.
        </Typography>
      )}

      {anyRound && (
        <Section title="Rodadas">
          <Stack divider={<Divider flexItem />} gap={1}>
            {[...state.rounds].reverse().map((r) => (
              <Stack key={r.number} direction="row" alignItems="center" justifyContent="space-between" gap={1}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography fontWeight={700}>
                    Rodada {r.number}
                    {r.word ? ` · ${r.word}` : ''}
                    {r.annulled ? ' (anulada)' : ''}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Moderador: {name(r.moderatorId)}
                  </Typography>
                </Box>
                <Stack direction="row" gap={0.5}>
                  {(r.details.correct || Object.keys(r.details.submissions).length > 0) && (
                    <Button size="small" onClick={() => setViewing(r)}>
                      Ver
                    </Button>
                  )}
                  <Button size="small" startIcon={<EditIcon />} onClick={() => setEditing(r)}>
                    Corrigir
                  </Button>
                </Stack>
              </Stack>
            ))}
          </Stack>
        </Section>
      )}

      {anyRound && (
        <Button color="error" variant="outlined" startIcon={<ReplayIcon />} onClick={() => void newGame()}>
          Nova partida (zerar placar)
        </Button>
      )}

      {editing && <CorrectScoresDialog round={editing} onClose={() => setEditing(null)} />}
      {viewing && (
        <Dialog open onClose={() => setViewing(null)} scroll="paper">
          <DialogTitle sx={{ fontWeight: 700 }}>
            Rodada {viewing.number}
            {viewing.word ? ` · ${viewing.word}` : ''}
          </DialogTitle>
          <DialogContent dividers>
            <RevealList round={viewing.details} name={name} me={playerId} />
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setViewing(null)}>Fechar</Button>
          </DialogActions>
        </Dialog>
      )}
    </Page>
  );
}

function CorrectScoresDialog({ round, onClose }: { round: ClosedRound; onClose: () => void }) {
  const { state, dispatch } = useRoom();
  const { toast } = useFeedback();
  const [scores, setScores] = useState<Record<string, number>>(() => ({ ...round.scores }));

  const save = () => {
    const final: Record<string, number> = { ...round.scores };
    for (const p of state.players) final[p.id] = scores[p.id] ?? 0;
    dispatch({ type: 'scores_corrected', game: state.game, round: round.number, scores: final });
    toast(`Pontuação da rodada ${round.number} corrigida.`);
    onClose();
  };

  return (
    <Dialog open onClose={onClose}>
      <DialogTitle sx={{ fontWeight: 700 }}>Corrigir rodada {round.number}</DialogTitle>
      <DialogContent>
        <Stack divider={<Divider flexItem />} gap={1}>
          {state.players.map((p) => (
            <Stack key={p.id} direction="row" alignItems="center" justifyContent="space-between" gap={1}>
              <Typography noWrap sx={{ minWidth: 0 }}>
                {p.name}
              </Typography>
              <ScoreStepper
                label={p.name}
                value={scores[p.id] ?? 0}
                onChange={(v) => setScores((s) => ({ ...s, [p.id]: Math.max(-99, Math.min(99, v)) }))}
              />
            </Stack>
          ))}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancelar</Button>
        <Button variant="contained" onClick={save}>
          Salvar
        </Button>
      </DialogActions>
    </Dialog>
  );
}
