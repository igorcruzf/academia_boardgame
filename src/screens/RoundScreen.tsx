import { useEffect, useState } from 'react';
import { Alert, Box, Button, Chip, Collapse, Link, Stack, TextField, Typography } from '@mui/material';
import {
  CheckCircle as CheckCircleIcon,
  HourglassEmpty as HourglassEmptyIcon,
  RecordVoiceOver as RecordVoiceOverIcon,
  Edit as EditIcon,
  HowToVote as HowToVoteIcon,
  ExpandMore as ExpandMoreIcon,
  ExpandLess as ExpandLessIcon,
} from '@mui/icons-material';
import { useRoom } from '../room/RoomContext';
import { CardBack, Page, Section, WordBanner } from '../ui/common';
import { useFeedback } from '../ui/feedback';
import { LIMITS } from '../game/validate';
import { letter, readingOrder } from '../game/reducer';
import { termsFor } from '../game/terms';
import { CORRECT_KEY } from '../game/types';
import ModeratorFlow from './ModeratorFlow';
import RevealList from './RevealList';
import { colors } from '../theme';

export default function RoundScreen() {
  const { isModerator, state } = useRoom();
  return (
    <Page bottomPadding={4}>
      {state.current.phase === 'writing' && <LastRoundResult />}
      {isModerator ? <ModeratorFlow /> : <PlayerFlow />}
    </Page>
  );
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

/** Resumo da rodada anterior (fica no topo até a próxima leitura começar). */
function LastRoundResult() {
  const { state, playerId, name } = useRoom();
  const [open, setOpen] = useState(false);
  const last = state.rounds[state.rounds.length - 1];
  if (!last) return null;
  const mine = last.scores[playerId] ?? 0;
  const hasDetails = !!last.details.correct || Object.keys(last.details.submissions).length > 0;
  return (
    <Box sx={{ p: 1.5, borderRadius: 3, bgcolor: colors.block }}>
      <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1}>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="body2" color="text.secondary">
            Rodada {last.number}
            {last.word ? ` · ${last.word}` : ''}
            {last.annulled ? ' · anulada' : ''}
          </Typography>
          <Typography fontWeight={700}>
            Você fez {mine > 0 ? '+' : ''}
            {mine} {Math.abs(mine) === 1 ? 'ponto' : 'pontos'}
          </Typography>
        </Box>
        {hasDetails && (
          <Button
            size="small"
            onClick={() => setOpen((v) => !v)}
            endIcon={open ? <ExpandLessIcon /> : <ExpandMoreIcon />}
          >
            {open ? 'Fechar' : 'Ver resultado'}
          </Button>
        )}
      </Stack>
      <Collapse in={open} unmountOnExit>
        <Box sx={{ mt: 1.5 }}>
          <RevealList round={last.details} name={name} me={playerId} />
        </Box>
      </Collapse>
    </Box>
  );
}

function PlayerFlow() {
  const { state, playerId, dispatch, name, isOnline, presenceReady } = useRoom();
  const { confirm } = useFeedback();
  const { current } = state;
  const mySubmission = current.submissions[playerId];
  const moderatorAway = !!current.moderatorId && presenceReady && !isOnline(current.moderatorId);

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
            {state.settings.deck === 'app'
              ? 'O moderador sorteia a palavra no app e lê todas as definições em voz alta.'
              : 'O moderador escolhe a palavra no dicionário, escreve a definição verdadeira e lê todas as definições em voz alta.'}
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

      {moderatorAway && (
        <Alert
          severity="warning"
          action={
            <Button color="inherit" size="small" onClick={() => claim(true)}>
              Assumir
            </Button>
          }
        >
          {name(current.moderatorId)} parece estar offline.
        </Alert>
      )}

      {current.phase === 'reading' ? (
        <VotingForPlayers />
      ) : current.phase === 'revealed' ? (
        <>
          <WordBanner word={current.word} placeholder="—" />
          <Alert severity="success">
            Resultado revelado! {name(current.moderatorId)} vai confirmar a pontuação.
          </Alert>
          <RevealList round={current} name={name} me={playerId} />
        </>
      ) : (
        <>
          <WordBanner
            word={current.word}
            placeholder={
              current.moderatorId ? `Aguardando ${name(current.moderatorId)} sortear…` : 'Ainda não definida'
            }
          />
          <DefinitionEditor key={`${state.game}-${current.number}`} />
          <SubmissionStatus />
        </>
      )}

      {current.moderatorId && !moderatorAway && (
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
  const { code, state, playerId, dispatch } = useRoom();
  const { toast } = useFeedback();
  const { current } = state;
  const mine = current.submissions[playerId];
  // Rascunho por sala: sem o código, o texto de outra sala na mesma rodada voltava na sala nova.
  const draftKey = `academia:v2:draft:${code}:${state.game}:${current.number}`;
  const [editRequested, setEditRequested] = useState(false);
  const [text, setText] = useState(() => sessionStorage.getItem(draftKey) ?? '');
  // Editando quando ainda não enviou, quando pediu para editar ou quando a palavra mudou.
  const editing = !mine || editRequested || mine.stale;

  useEffect(() => {
    sessionStorage.setItem(draftKey, text);
  }, [draftKey, text]);

  // Rascunhos sem o código da sala (versão anterior) não servem para nada: apaga.
  useEffect(() => {
    for (const k of Object.keys(sessionStorage)) {
      if (/^academia:v2:draft:\d+:\d+$/.test(k)) sessionStorage.removeItem(k);
    }
  }, []);

  const startEditing = () => {
    if (mine && !text.trim()) setText(mine.definition);
    setEditRequested(true);
  };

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
    setEditRequested(false);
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
        {mine.close && (
          <Alert severity="success" sx={{ mt: 2, textAlign: 'left' }}>
            O moderador marcou sua definição como igual à verdadeira: +{state.settings.points.close} pontos!
          </Alert>
        )}
        <Button startIcon={<EditIcon />} sx={{ mt: 2 }} onClick={startEditing}>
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
        placeholder={termsFor(state.settings.deck).bluffPlaceholder}
        value={text}
        inputProps={{ maxLength: LIMITS.definition, 'aria-label': 'Sua definição' }}
        onChange={(e) => setText(e.target.value)}
        helperText={`${text.length}/${LIMITS.definition}`}
        FormHelperTextProps={{ sx: { textAlign: 'right' } }}
      />
      <Stack direction="row" gap={1} sx={{ mt: 1 }}>
        {mine && !mine.stale && <Button onClick={() => setEditRequested(false)}>Cancelar</Button>}
        <Button fullWidth size="large" variant="contained" disabled={!text.trim()} onClick={submit}>
          {mine ? 'Atualizar definição' : 'Enviar definição'}
        </Button>
      </Stack>
    </Section>
  );
}

/** Quem já enviou definição (writing) ou votou (reading), sem mostrar o conteúdo. */
export function SubmissionStatus({ mode = 'submissions' }: { mode?: 'submissions' | 'votes' }) {
  const { state, playerId, isModerator } = useRoom();
  const { current } = state;
  // Voto falado: os votos ficam abertos (todo mundo ouviu). A ordem é a da mesa, não a do app.
  const spoken = mode === 'votes' && current.voting === 'spoken';
  const order = readingOrder(current);
  const others = state.players.filter(
    (p) => p.id !== current.moderatorId && !(mode === 'votes' && current.submissions[p.id]?.close),
  );
  const voteLabel = (id: string) => {
    const choice = current.votes[id];
    if (!choice) return '';
    const idx = order.indexOf(choice);
    // Só o próprio e o moderador sabem que foi na própria definição; para os outros é só a letra.
    const own = choice === id && (id === playerId || isModerator) ? ' (a própria)' : '';
    return idx >= 0 ? ` · ${letter(idx)}${own}` : '';
  };
  if (!others.length) return null;
  const done = (id: string) =>
    mode === 'votes' ? !!current.votes[id] : !!current.submissions[id] && !current.submissions[id].stale;
  const count = others.filter((p) => done(p.id)).length;
  return (
    <Section title={`${mode === 'votes' ? 'Votaram' : 'Enviaram'}: ${count} de ${others.length}`}>
      <Stack direction="row" flexWrap="wrap" gap={1}>
        {others.map((p) => {
          const ok = done(p.id);
          return (
            <Chip
              key={p.id}
              icon={ok ? <CheckCircleIcon /> : <HourglassEmptyIcon />}
              label={`${p.id === playerId ? `${p.name} (você)` : p.name}${spoken ? voteLabel(p.id) : ''}`}
              color={ok ? 'success' : 'default'}
              variant={ok ? 'filled' : 'outlined'}
            />
          );
        })}
      </Stack>
    </Section>
  );
}

/**
 * Durante a leitura, o moderador lê as definições em voz alta e os jogadores votam pela letra.
 * Se a sala permitir, os textos também aparecem no celular.
 */
function VotingForPlayers() {
  const { state, playerId, name, dispatch } = useRoom();
  const { current } = state;
  const order = readingOrder(current);
  const myVote = current.votes[playerId];
  const mine = current.submissions[playerId];
  const showTexts = state.settings.showTexts;
  const spoken = current.voting === 'spoken';
  // Voto falado: depois de anunciado o voto fica (o moderador corrige se precisar).
  const locked = spoken && !!myVote;

  const vote = (key: string) => {
    if (locked) return;
    dispatch({
      type: 'vote_cast',
      game: state.game,
      round: current.number,
      voter: playerId,
      choice: !spoken && myVote === key ? '' : key,
    });
  };

  if (mine?.close) {
    return (
      <>
        <WordBanner word={current.word} placeholder="—" />
        <Alert severity="success">
          Sua definição ficou igual à verdadeira: <strong>+{state.settings.points.close} pontos</strong>! Por isso
          ela não é lida e você não vota nesta rodada.
        </Alert>
      </>
    );
  }

  const myLetter = order.indexOf(playerId);

  return (
    <>
      <WordBanner word={current.word} placeholder="—" />
      {spoken ? (
        <Alert severity="info" icon={<HowToVoteIcon />}>
          {myVote ? (
            <>
              Você votou na <strong>{letter(order.indexOf(myVote))}</strong>
              {myVote === playerId ? ' (a sua: blefe!)' : ''}. Errou o toque? Peça para {name(current.moderatorId ?? '')}{' '}
              corrigir.
            </>
          ) : (
            <>
              <strong>Voto falado na roda:</strong> quando chegar a sua vez na mesa, anuncie seu voto em voz alta e
              toque na mesma letra. Vale votar na sua própria definição para blefar (não dá ponto).
            </>
          )}
        </Alert>
      ) : (
      <Alert severity="info" icon={<HowToVoteIcon />}>
        {showTexts ? (
          <>
            {name(current.moderatorId)} está lendo. <strong>Toque na definição que você acha verdadeira</strong> —
            dá para trocar até o resultado ser revelado.
          </>
        ) : (
          <>
            Ouça {name(current.moderatorId)} ler as definições e <strong>toque na letra da que você acha
            verdadeira</strong>. Dá para trocar até o resultado ser revelado.
          </>
        )}
      </Alert>
      )}
      {myLetter >= 0 && (
        <Typography textAlign="center" color="text.secondary">
          A sua é a <strong>{letter(myLetter)}</strong> — faça cara de paisagem.
        </Typography>
      )}
      <Box
        role="radiogroup"
        aria-label="Votação"
        sx={
          showTexts
            ? { display: 'flex', flexDirection: 'column', gap: 1.5 }
            : { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(84px, 1fr))', gap: 1.5 }
        }
      >
        {order.map((key, idx) => {
          const definition =
            key === CORRECT_KEY ? current.correct?.definition : current.submissions[key]?.definition;
          const isMine = key === playerId;
          const selected = myVote === key;
          const off = (isMine && !spoken) || locked;
          return (
            <Box
              key={key}
              component="button"
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={`Definição ${letter(idx)}${isMine ? ' (sua)' : ''}`}
              disabled={off}
              onClick={() => vote(key)}
              sx={{
                all: 'unset',
                boxSizing: 'border-box',
                display: 'block',
                width: '100%',
                cursor: off ? 'default' : 'pointer',
                opacity: locked && !selected ? 0.55 : 1,
                p: 2,
                borderRadius: 3,
                textAlign: showTexts ? 'left' : 'center',
                bgcolor: selected ? colors.yellow : isMine ? colors.block : 'background.paper',
                border: `${selected ? 2 : 1}px solid ${selected ? colors.primaryStrong : 'rgba(7,27,207,0.18)'}`,
                transition: 'background-color .15s, border-color .15s',
                '&:focus-visible': { outline: `3px solid ${colors.primaryWeak}` },
              }}
            >
              {showTexts ? (
                <>
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="overline" color="primary">
                      Definição {letter(idx)}
                    </Typography>
                    {selected && (
                      <Typography variant="overline" sx={{ color: colors.primaryStrong }}>
                        ✓ seu voto
                      </Typography>
                    )}
                    {isMine && (
                      <Typography variant="overline" color="text.secondary">
                        sua definição
                      </Typography>
                    )}
                  </Stack>
                  <Typography sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{definition}</Typography>
                </>
              ) : (
                <>
                  <Typography
                    sx={{ fontSize: '2.2rem', fontWeight: 700, lineHeight: 1.1, color: isMine && !spoken ? 'text.disabled' : colors.primaryStrong }}
                  >
                    {letter(idx)}
                  </Typography>
                  <Typography variant="caption" color={selected ? colors.primaryStrong : 'text.secondary'}>
                    {selected ? '✓ seu voto' : isMine ? 'sua' : '\u00a0'}
                  </Typography>
                </>
              )}
            </Box>
          );
        })}
      </Box>
      {!mine && (
        <Typography variant="body2" color="text.secondary" textAlign="center">
          Você não enviou definição nesta rodada, mas pode votar.
        </Typography>
      )}
      {spoken && <SubmissionStatus mode="votes" />}
    </>
  );
}
