import { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Link,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { CheckCircle as CheckCircleIcon, HourglassEmpty as HourglassEmptyIcon, RecordVoiceOver as RecordVoiceOverIcon, Edit as EditIcon } from '@mui/icons-material';
import { useRoom } from '../room/RoomContext';
import { CardBack, Page, Section, WordBanner } from '../ui/common';
import { useFeedback } from '../ui/feedback';
import { LIMITS } from '../game/validate';
import { readingOrder } from '../game/reducer';
import { CORRECT_KEY } from '../game/types';
import ModeratorFlow from './ModeratorFlow';
import { colors } from '../theme';

export default function RoundScreen() {
  const { isModerator } = useRoom();
  return <Page bottomPadding={4}>{isModerator ? <ModeratorFlow /> : <PlayerFlow />}</Page>;
}

/** Cabeçalho comum: número da rodada + quem modera. */
export function RoundHeader() {
  const { state, name, playerId } = useRoom();
  const { current } = state;
  return (
    <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1} sx={{ mt: 1 }}>
      <Typography variant="h2">Rodada {current.number}</Typography>
      <Chip
        icon={<RecordVoiceOverIcon />}
        label={
          current.moderatorId
            ? current.moderatorId === playerId
              ? 'Você modera'
              : `Moderador: ${name(current.moderatorId)}`
            : 'Sem moderador'
        }
        color={current.moderatorId ? 'primary' : 'default'}
        variant={current.moderatorId === playerId ? 'filled' : 'outlined'}
      />
    </Stack>
  );
}

function PlayerFlow() {
  const { state, playerId, dispatch, name } = useRoom();
  const { confirm } = useFeedback();
  const { current } = state;
  const mySubmission = current.submissions[playerId];

  const claim = async (takeover: boolean) => {
    if (takeover) {
      const ok = await confirm({
        title: 'Assumir a moderação?',
        message: `${name(current.moderatorId)} está moderando esta rodada. Faça isso só se a pessoa saiu ou pediu. A palavra e a definição verdadeira já cadastradas serão descartadas; as definições dos jogadores continuam.`,
        confirmText: 'Assumir',
        destructive: true,
      });
      if (!ok) return;
    } else if (mySubmission) {
      const ok = await confirm({
        title: 'Moderar esta rodada?',
        message: 'Você já enviou uma definição. Ao virar moderador, ela será descartada.',
        confirmText: 'Moderar',
      });
      if (!ok) return;
    }
    dispatch({ type: 'moderator_claimed', game: state.game, round: current.number, takeover });
  };

  const suggested = state.suggestedModeratorId;

  return (
    <>
      <RoundHeader />

      {!current.moderatorId && (
        <Section highlight title="Quem vai moderar?">
          <Typography sx={{ mb: 2 }}>
            O moderador escolhe a palavra, escreve a definição verdadeira e lê todas as definições
            em voz alta.
            {suggested && (
              <>
                {' '}
                Pelo rodízio, é a vez de <strong>{suggested === playerId ? 'você' : name(suggested)}</strong>.
              </>
            )}
          </Typography>
          <Button
            fullWidth
            size="large"
            variant={!suggested || suggested === playerId ? 'contained' : 'outlined'}
            onClick={() => claim(false)}
          >
            Eu vou moderar
          </Button>
        </Section>
      )}

      {current.phase === 'reading' ? (
        <ReadingForPlayers />
      ) : (
        <>
          <WordBanner
            word={current.word}
            placeholder={current.moderatorId ? `Aguardando ${name(current.moderatorId)} anunciar…` : 'Ainda não definida'}
          />
          <DefinitionEditor key={`${state.game}-${current.number}`} />
          <SubmissionStatus />
        </>
      )}

      {current.moderatorId && (
        <Typography variant="body2" color="text.secondary" textAlign="center" sx={{ mt: 1 }}>
          {name(current.moderatorId)} saiu do jogo?{' '}
          <Link component="button" variant="body2" onClick={() => claim(true)}>
            Assumir a moderação
          </Link>
        </Typography>
      )}
    </>
  );
}

function DefinitionEditor() {
  const { state, playerId, dispatch } = useRoom();
  const { toast } = useFeedback();
  const { current } = state;
  const mine = current.submissions[playerId];
  const draftKey = `academia:v2:draft:${state.game}:${current.number}`;
  const [editing, setEditing] = useState(!mine);
  const [text, setText] = useState(() => sessionStorage.getItem(draftKey) ?? mine?.definition ?? '');

  // Rascunho sobrevive a recarregar a página.
  useEffect(() => {
    sessionStorage.setItem(draftKey, text);
  }, [draftKey, text]);

  useEffect(() => {
    if (mine?.stale) setEditing(true);
  }, [mine?.stale]);

  const submit = () => {
    const definition = text.trim();
    if (!definition) return;
    dispatch({
      type: 'card_submitted',
      game: state.game,
      round: current.number,
      word: current.word,
      definition,
      correct: false,
    });
    setEditing(false);
    toast(mine ? 'Definição atualizada!' : 'Definição enviada. Boa sorte!');
  };

  if (!editing && mine) {
    return (
      <CardBack>
        <CheckCircleIcon sx={{ fontSize: 44, color: colors.primary }} />
        <Typography variant="h3" sx={{ mt: 1 }}>
          Definição enviada
        </Typography>
        <Typography sx={{ mt: 1.5, fontStyle: 'italic', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
          “{mine.definition}”
        </Typography>
        <Button startIcon={<EditIcon />} sx={{ mt: 2 }} onClick={() => setEditing(true)}>
          Editar
        </Button>
      </CardBack>
    );
  }

  return (
    <Section title="Sua definição">
      {mine?.stale && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          A palavra mudou para <strong>{current.word}</strong>. Reescreva sua definição.
        </Alert>
      )}
      <TextField
        multiline
        minRows={5}
        placeholder="Invente uma definição convincente…"
        value={text}
        inputProps={{ maxLength: LIMITS.definition, 'aria-label': 'Sua definição' }}
        onChange={(e) => setText(e.target.value)}
        helperText={`${text.length}/${LIMITS.definition}`}
        FormHelperTextProps={{ sx: { textAlign: 'right' } }}
      />
      <Stack direction="row" gap={1} sx={{ mt: 1 }}>
        {mine && !mine.stale && (
          <Button onClick={() => (setEditing(false), setText(mine.definition))}>Cancelar</Button>
        )}
        <Button fullWidth size="large" variant="contained" disabled={!text.trim()} onClick={submit}>
          {mine ? 'Atualizar definição' : 'Enviar definição'}
        </Button>
      </Stack>
    </Section>
  );
}

/** Quem já enviou (sem mostrar o conteúdo). */
export function SubmissionStatus() {
  const { state, playerId } = useRoom();
  const { current } = state;
  const others = state.players.filter((p) => p.id !== current.moderatorId);
  if (!others.length) return null;
  const sent = others.filter((p) => current.submissions[p.id] && !current.submissions[p.id].stale).length;
  return (
    <Section title={`Enviaram: ${sent} de ${others.length}`}>
      <Stack direction="row" flexWrap="wrap" gap={1}>
        {others.map((p) => {
          const ok = current.submissions[p.id] && !current.submissions[p.id].stale;
          return (
            <Chip
              key={p.id}
              icon={ok ? <CheckCircleIcon /> : <HourglassEmptyIcon />}
              label={p.id === playerId ? `${p.name} (você)` : p.name}
              color={ok ? 'success' : 'default'}
              variant={ok ? 'filled' : 'outlined'}
            />
          );
        })}
      </Stack>
    </Section>
  );
}

/** Durante a leitura, os jogadores veem as definições numeradas (sem autores) para votar. */
function ReadingForPlayers() {
  const { state, playerId, name } = useRoom();
  const { current } = state;
  const order = readingOrder(current);
  const [showMine, setShowMine] = useState(false);
  const mine = current.submissions[playerId];

  return (
    <>
      <WordBanner word={current.word} placeholder="—" />
      <Alert severity="info" icon={<RecordVoiceOverIcon />}>
        {name(current.moderatorId)} está lendo as definições. Qual é a verdadeira?
      </Alert>
      <Stack gap={1.5}>
        {order.map((key, idx) => {
          const definition =
            key === CORRECT_KEY ? current.correct?.definition : current.submissions[key]?.definition;
          const isMine = key === playerId;
          return (
            <Box
              key={key}
              sx={{
                p: 2,
                borderRadius: 3,
                bgcolor: 'background.paper',
                border: `1px solid ${isMine && showMine ? colors.primary : 'rgba(7,27,207,0.18)'}`,
              }}
            >
              <Typography variant="overline" color="primary">
                Definição {idx + 1}
                {isMine && showMine ? ' · sua' : ''}
              </Typography>
              <Typography sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{definition}</Typography>
            </Box>
          );
        })}
      </Stack>
      {mine ? (
        <Button size="small" onClick={() => setShowMine((v) => !v)}>
          {showMine ? 'Esconder qual é a minha' : 'Mostrar qual é a minha'}
        </Button>
      ) : (
        <Typography variant="body2" color="text.secondary" textAlign="center">
          Você não enviou definição nesta rodada.
        </Typography>
      )}
    </>
  );
}
