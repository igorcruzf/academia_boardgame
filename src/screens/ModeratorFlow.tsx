import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Divider,
  FormControlLabel,
  IconButton,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { Edit as EditIcon, Shuffle as ShuffleIcon, ChevronLeft as ChevronLeftIcon, ChevronRight as ChevronRightIcon, ViewCarousel as ViewCarouselIcon, ViewList as ViewListIcon, Campaign as CampaignIcon, Check as CheckIcon } from '@mui/icons-material';
import { useRoom } from '../room/RoomContext';
import { Section, ScoreStepper, WordBanner } from '../ui/common';
import { useFeedback } from '../ui/feedback';
import { LIMITS } from '../game/validate';
import { readableKeys, readingOrder, shuffle } from '../game/reducer';
import { CORRECT_KEY } from '../game/types';
import { colors } from '../theme';
import { RoundHeader, SubmissionStatus } from './RoundScreen';

/** Estado local da UI que deve sobreviver a um F5 (por rodada). */
function usePersistentState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* ignore */
    }
  }, [key, value]);
  return [value, setValue] as const;
}

export default function ModeratorFlow() {
  const { state, code } = useRoom();
  const uiKey = `academia:v2:mod:${code}:${state.game}:${state.current.number}`;
  const [step, setStep] = usePersistentState<'read' | 'score'>(uiKey + ':step', 'read');

  if (state.current.phase === 'writing') {
    return (
      <>
        <RoundHeader />
        <WritingPhase />
      </>
    );
  }
  return (
    <>
      <RoundHeader />
      {step === 'read' ? (
        <ReadingPhase uiKey={uiKey} onScore={() => setStep('score')} />
      ) : (
        <ScoringPhase uiKey={uiKey} onBack={() => setStep('read')} />
      )}
    </>
  );
}

// -----------------------------------------------------------------------------
// 1) Coletando definições

function WritingPhase() {
  const { state, dispatch } = useRoom();
  const { confirm, toast } = useFeedback();
  const { current } = state;
  const [editingWord, setEditingWord] = useState(!current.word);
  const [word, setWord] = useState(current.word);
  const [editingCorrect, setEditingCorrect] = useState(!current.correct);
  const [correct, setCorrect] = useState(current.correct?.definition ?? '');

  const round = { game: state.game, round: current.number };
  const validSubs = Object.values(current.submissions).filter((s) => !s.stale);
  const pending = state.players.filter((p) => p.id !== current.moderatorId && !current.submissions[p.id]);

  const announce = async () => {
    const next = word.trim();
    if (!next) return;
    if (current.word && next !== current.word) {
      const written = validSubs.filter((s) => s.word === current.word).length;
      if (written > 0) {
        const ok = await confirm({
          title: 'Trocar a palavra?',
          message: `${written} ${written === 1 ? 'pessoa já escreveu' : 'pessoas já escreveram'} para “${current.word}”. Elas serão avisadas para reescrever.`,
          confirmText: 'Trocar palavra',
        });
        if (!ok) return;
      }
    }
    if (next !== current.word) dispatch({ type: 'word_set', ...round, word: next });
    setEditingWord(false);
  };

  const saveCorrect = () => {
    const definition = correct.trim();
    if (!definition) return;
    dispatch({ type: 'card_submitted', ...round, word: current.word, definition, correct: true });
    setEditingCorrect(false);
    toast('Definição verdadeira guardada.');
  };

  const startReading = async () => {
    if (pending.length) {
      const ok = await confirm({
        title: 'Começar a leitura?',
        message: `${pending.map((p) => p.name).join(', ')} ainda não ${pending.length === 1 ? 'enviou' : 'enviaram'}. Se ${pending.length === 1 ? 'enviar' : 'enviarem'} depois, a definição entra no fim da fila.`,
        confirmText: 'Começar mesmo assim',
      });
      if (!ok) return;
    }
    dispatch({ type: 'phase_set', ...round, phase: 'reading', order: shuffle(readableKeys(current)) });
  };

  const release = async () => {
    const ok = await confirm({
      title: 'Deixar de moderar?',
      message:
        'A moderação fica livre para outra pessoa. Sua palavra e definição verdadeira serão descartadas; as definições dos jogadores continuam.',
      confirmText: 'Deixar de moderar',
      destructive: true,
    });
    if (ok) dispatch({ type: 'moderator_released', ...round });
  };

  const canStart = !!current.word && !!current.correct && validSubs.length > 0;
  const blocker = !current.word
    ? 'Anuncie a palavra para começar.'
    : !current.correct
      ? 'Escreva a definição verdadeira para começar.'
      : !validSubs.length
        ? 'Aguardando as definições dos jogadores…'
        : '';

  return (
    <>
      <Section
        title="1. Palavra"
        highlight={editingWord}
        action={
          !editingWord && (
            <IconButton aria-label="Trocar palavra" onClick={() => setEditingWord(true)}>
              <EditIcon />
            </IconButton>
          )
        }
      >
        {editingWord ? (
          <Stack gap={1}>
            <TextField
              label="Palavra sorteada no dicionário"
              value={word}
              autoFocus
              inputProps={{ maxLength: LIMITS.word }}
              onChange={(e) => setWord(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void announce()}
            />
            <Stack direction="row" gap={1}>
              {current.word && (
                <Button onClick={() => (setWord(current.word), setEditingWord(false))}>Cancelar</Button>
              )}
              <Button
                fullWidth
                variant="contained"
                startIcon={<CampaignIcon />}
                disabled={!word.trim()}
                onClick={() => void announce()}
              >
                Anunciar para todos
              </Button>
            </Stack>
          </Stack>
        ) : (
          <WordBanner word={current.word} placeholder="" />
        )}
      </Section>

      <Section
        title="2. Definição verdadeira"
        highlight={!editingWord && editingCorrect}
        action={
          !editingCorrect && (
            <IconButton aria-label="Editar definição verdadeira" onClick={() => setEditingCorrect(true)}>
              <EditIcon />
            </IconButton>
          )
        }
      >
        {editingCorrect ? (
          <Stack gap={1}>
            <TextField
              multiline
              minRows={3}
              placeholder="Copie a definição do dicionário"
              value={correct}
              inputProps={{ maxLength: LIMITS.definition, 'aria-label': 'Definição verdadeira' }}
              onChange={(e) => setCorrect(e.target.value)}
            />
            <Button variant="contained" disabled={!correct.trim()} onClick={saveCorrect} startIcon={<CheckIcon />}>
              Guardar (só você vê)
            </Button>
          </Stack>
        ) : (
          <Typography sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
            {current.correct?.definition}
          </Typography>
        )}
      </Section>

      <SubmissionStatus />

      <Box>
        <Button fullWidth size="large" variant="contained" disabled={!canStart} onClick={() => void startReading()}>
          3. Começar a leitura
        </Button>
        {blocker && (
          <Typography variant="body2" color="text.secondary" textAlign="center" sx={{ mt: 1 }}>
            {blocker}
          </Typography>
        )}
      </Box>

      <Divider />
      <Button color="error" onClick={() => void release()}>
        Deixar de moderar
      </Button>
    </>
  );
}

// -----------------------------------------------------------------------------
// 2) Lendo as definições

function useSwipe(onLeft: () => void, onRight: () => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      start.current = { x: e.clientX, y: e.clientY };
    },
    onPointerUp: (e: React.PointerEvent) => {
      if (!start.current) return;
      const dx = e.clientX - start.current.x;
      const dy = e.clientY - start.current.y;
      start.current = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) (dx < 0 ? onLeft : onRight)();
    },
  };
}

function ReadingPhase({ uiKey, onScore }: { uiKey: string; onScore: () => void }) {
  const { state, dispatch, name } = useRoom();
  const { confirm } = useFeedback();
  const { current } = state;
  const order = readingOrder(current);
  const [index, setIndex] = usePersistentState(uiKey + ':idx', 0);
  const [mode, setMode] = usePersistentState<'one' | 'list'>('academia:v2:readmode', 'one');
  const [showAuthors, setShowAuthors] = usePersistentState(uiKey + ':authors', false);
  const round = { game: state.game, round: current.number };
  const safeIndex = Math.min(index, Math.max(order.length - 1, 0));
  const late = Object.values(current.submissions).filter((s) => s.late && !s.stale);

  const go = (delta: number) => setIndex((i) => Math.min(Math.max(i + delta, 0), order.length - 1));
  const swipe = useSwipe(
    () => go(1),
    () => go(-1),
  );

  const author = (key: string) => (key === CORRECT_KEY ? 'Verdadeira ✔' : name(key));
  const text = (key: string) =>
    key === CORRECT_KEY ? current.correct?.definition : current.submissions[key]?.definition;

  const reshuffle = async () => {
    const ok = await confirm({
      title: 'Embaralhar de novo?',
      message: 'A numeração muda também na tela dos jogadores.',
      confirmText: 'Embaralhar',
    });
    if (!ok) return;
    dispatch({ type: 'phase_set', ...round, phase: 'reading', order: shuffle(readableKeys(current)) });
    setIndex(0);
  };

  const backToWriting = async () => {
    const ok = await confirm({
      title: 'Voltar a receber definições?',
      message: 'Os jogadores poderão enviar ou editar definições de novo. A ordem será sorteada outra vez.',
      confirmText: 'Voltar',
    });
    if (ok) dispatch({ type: 'phase_set', ...round, phase: 'writing', order: [] });
  };

  return (
    <>
      <WordBanner word={current.word} placeholder="" />
      {late.length > 0 && (
        <Alert severity="info">
          {late.map((s) => name(s.playerId)).join(', ')} enviou depois do início — entrou no fim da fila.
        </Alert>
      )}

      <Stack direction="row" alignItems="center" justifyContent="space-between">
        <FormControlLabel
          control={<Switch checked={showAuthors} onChange={(e) => setShowAuthors(e.target.checked)} />}
          label="Mostrar autores"
        />
        <ToggleButtonGroup
          size="small"
          exclusive
          value={mode}
          onChange={(_, v) => v && setMode(v)}
          aria-label="Modo de leitura"
        >
          <ToggleButton value="one" aria-label="Uma por vez">
            <ViewCarouselIcon />
          </ToggleButton>
          <ToggleButton value="list" aria-label="Lista">
            <ViewListIcon />
          </ToggleButton>
        </ToggleButtonGroup>
      </Stack>

      {mode === 'one' && order.length > 0 ? (
        <Box>
          <Box
            {...swipe}
            sx={{
              touchAction: 'pan-y',
              userSelect: 'none',
              minHeight: 260,
              p: 3,
              borderRadius: 4,
              bgcolor: 'background.paper',
              border: `2px solid ${colors.primary}`,
              boxShadow: '0 6px 20px rgba(7,27,207,0.12)',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <Typography variant="overline" color="primary">
              Definição {safeIndex + 1} de {order.length}
            </Typography>
            <Typography
              sx={{ fontSize: '1.5rem', lineHeight: 1.4, flex: 1, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}
            >
              {text(order[safeIndex])}
            </Typography>
            {showAuthors && (
              <Typography sx={{ mt: 2, fontWeight: 700, color: colors.primaryStrong }}>
                {author(order[safeIndex])}
              </Typography>
            )}
          </Box>
          <Stack direction="row" gap={1} sx={{ mt: 1.5 }}>
            <Button
              fullWidth
              variant="outlined"
              startIcon={<ChevronLeftIcon />}
              disabled={safeIndex === 0}
              onClick={() => go(-1)}
            >
              Anterior
            </Button>
            <Button
              fullWidth
              variant="outlined"
              endIcon={<ChevronRightIcon />}
              disabled={safeIndex >= order.length - 1}
              onClick={() => go(1)}
            >
              Próxima
            </Button>
          </Stack>
        </Box>
      ) : (
        <Stack gap={1.5}>
          {order.map((key, i) => (
            <Box
              key={key}
              sx={{ p: 2, borderRadius: 3, bgcolor: 'background.paper', border: '1px solid rgba(7,27,207,0.18)' }}
            >
              <Stack direction="row" justifyContent="space-between">
                <Typography variant="overline" color="primary">
                  Definição {i + 1}
                </Typography>
                {showAuthors && (
                  <Typography variant="overline" sx={{ color: colors.primaryStrong }}>
                    {author(key)}
                  </Typography>
                )}
              </Stack>
              <Typography sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{text(key)}</Typography>
            </Box>
          ))}
        </Stack>
      )}

      <Button fullWidth size="large" variant="contained" onClick={onScore}>
        Pontuar e encerrar rodada
      </Button>
      <Stack direction="row" gap={1}>
        <Button fullWidth startIcon={<ShuffleIcon />} onClick={() => void reshuffle()}>
          Embaralhar
        </Button>
        <Button fullWidth onClick={() => void backToWriting()}>
          Reabrir envios
        </Button>
      </Stack>
    </>
  );
}

// -----------------------------------------------------------------------------
// 3) Pontuação e encerramento

function ScoringPhase({ uiKey, onBack }: { uiKey: string; onBack: () => void }) {
  const { state, dispatch, playerId } = useRoom();
  const { confirm, toast } = useFeedback();
  const { current } = state;
  const [scores, setScores] = usePersistentState<Record<string, number>>(uiKey + ':scores', {});
  const order = readingOrder(current);
  const correctNumber = order.indexOf(CORRECT_KEY) + 1;

  const value = (id: string) => scores[id] ?? 0;
  const setValue = (id: string, v: number) => setScores((s) => ({ ...s, [id]: Math.max(-99, Math.min(99, v)) }));

  const close = async () => {
    const final: Record<string, number> = {};
    for (const p of state.players) final[p.id] = value(p.id);
    const ok = await confirm({
      title: `Encerrar a rodada ${current.number}?`,
      message: (
        <Stack gap={0.5}>
          {state.players.map((p) => (
            <Stack key={p.id} direction="row" justifyContent="space-between">
              <Typography>{p.name}</Typography>
              <Typography fontWeight={700}>
                {final[p.id] > 0 ? '+' : ''}
                {final[p.id]}
              </Typography>
            </Stack>
          ))}
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            Dá para corrigir depois no Placar, se precisar.
          </Typography>
        </Stack>
      ),
      confirmText: 'Encerrar rodada',
    });
    if (!ok) return;
    dispatch({ type: 'round_closed', game: state.game, round: current.number, scores: final });
    for (const suffix of [':scores', ':idx', ':step', ':authors']) localStorage.removeItem(uiKey + suffix);
    toast(`Rodada ${current.number} encerrada!`);
  };

  return (
    <>
      <Alert severity="info">
        A verdadeira era a <strong>definição {correctNumber}</strong>. Marque os pontos de cada jogador nesta
        rodada.
      </Alert>
      <Section>
        <Stack divider={<Divider flexItem />} gap={1.5}>
          {state.players.map((p) => {
            const n = order.indexOf(p.id) + 1;
            return (
              <Stack key={p.id} direction="row" alignItems="center" justifyContent="space-between" gap={1}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography fontWeight={700} noWrap>
                    {p.name}
                    {p.id === playerId ? ' (você)' : ''}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {p.id === current.moderatorId
                      ? 'moderador'
                      : n > 0
                        ? `escreveu a definição ${n}`
                        : 'não enviou definição'}
                  </Typography>
                </Box>
                <ScoreStepper label={p.name} value={value(p.id)} onChange={(v) => setValue(p.id, v)} />
              </Stack>
            );
          })}
        </Stack>
      </Section>
      <Button fullWidth size="large" variant="contained" onClick={() => void close()}>
        Encerrar rodada {current.number}
      </Button>
      <Button fullWidth onClick={onBack}>
        Voltar para a leitura
      </Button>
    </>
  );
}
