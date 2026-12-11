import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Divider,
  FormControlLabel,
  IconButton,
  Link,
  MenuItem,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import {
  Edit as EditIcon,
  Shuffle as ShuffleIcon,
  ChevronLeft as ChevronLeftIcon,
  ChevronRight as ChevronRightIcon,
  ViewCarousel as ViewCarouselIcon,
  ViewList as ViewListIcon,
  Campaign as CampaignIcon,
  Check as CheckIcon,
  Casino as CasinoIcon,
  Visibility as VisibilityIcon,
  Replay as ReplayIcon,
} from '@mui/icons-material';
import { useRoom } from '../room/RoomContext';
import { Section, ScoreStepper, WordBanner } from '../ui/common';
import { useFeedback } from '../ui/feedback';
import { LIMITS } from '../game/validate';
import { computeScores, normalizeWord, readableKeys, readingOrder, shuffle } from '../game/reducer';
import { DeckEntry, drawWord, loadDeck, remainingCount } from '../game/deck';
import { CORRECT_KEY } from '../game/types';
import { colors } from '../theme';
import { RoundHeader, SubmissionStatus } from './RoundScreen';
import RevealList from './RevealList';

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

const UI_PREFIX = 'academia:v2:mod:';

/** Limpa o estado de UI do moderador de rodadas anteriores. */
function clearRoundUi(code: string) {
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const key = localStorage.key(i);
    if (key?.startsWith(`${UI_PREFIX}${code}:`)) localStorage.removeItem(key);
  }
}

function useDeck() {
  const [deck, setDeck] = useState<DeckEntry[] | null>(null);
  useEffect(() => {
    let alive = true;
    loadDeck()
      .then((d) => alive && setDeck(d))
      .catch(() => alive && setDeck([]));
    return () => {
      alive = false;
    };
  }, []);
  return deck;
}

export default function ModeratorFlow() {
  const { state, code } = useRoom();
  const uiKey = `${UI_PREFIX}${code}:${state.game}:${state.current.number}`;
  const phase = state.current.phase;
  return (
    <>
      <RoundHeader />
      {phase === 'writing' && <WritingPhase uiKey={uiKey} />}
      {phase === 'reading' && <ReadingPhase uiKey={uiKey} />}
      {phase === 'revealed' && <RevealPhase uiKey={uiKey} />}
    </>
  );
}

// -----------------------------------------------------------------------------
// 1) Palavra + definição verdadeira, coletando definições

function WritingPhase({ uiKey }: { uiKey: string }) {
  const { state, dispatch } = useRoom();
  const { confirm, toast } = useFeedback();
  const { current } = state;
  const deck = useDeck();
  const round = { game: state.game, round: current.number };

  const deckAvailable = !!deck?.length;
  const [manual, setManual] = usePersistentState(uiKey + ':manual', state.settings.deck === 'board');
  const useApp = deckAvailable && !manual;

  const [editWordRequested, setEditWordRequested] = useState(false);
  const [editCorrectRequested, setEditCorrectRequested] = useState(false);
  const editingWord = !current.word || editWordRequested;
  const editingCorrect = !current.correct || editCorrectRequested;
  const [wordText, setWordText] = useState('');
  const [correctText, setCorrectText] = useState('');

  const validSubs = Object.values(current.submissions).filter((s) => !s.stale);
  const pending = state.players.filter((p) => p.id !== current.moderatorId && !current.submissions[p.id]);

  /** Confirma troca de palavra se alguém já escreveu para a atual. */
  const confirmWordChange = async (next: string) => {
    if (!current.word || normalizeWord(next) === normalizeWord(current.word)) return true;
    const written = validSubs.filter((s) => s.word === current.word).length;
    if (!written) return true;
    return confirm({
      title: 'Trocar a palavra?',
      message: `${written} ${written === 1 ? 'pessoa já escreveu' : 'pessoas já escreveram'} para “${current.word}”. Elas serão avisadas para reescrever.`,
      confirmText: 'Trocar palavra',
    });
  };

  const applyDrawn = async (entry: DeckEntry) => {
    if (!(await confirmWordChange(entry.word))) return false;
    dispatch({ type: 'word_set', ...round, word: entry.word });
    dispatch({ type: 'card_submitted', ...round, word: entry.word, definition: entry.definition, correct: true });
    setEditWordRequested(false);
    setEditCorrectRequested(false);
    toast(`“${entry.word}” anunciada para todos!`);
    return true;
  };

  const announceManual = async () => {
    const next = wordText.trim();
    if (!next || !(await confirmWordChange(next))) return;
    if (next !== current.word) dispatch({ type: 'word_set', ...round, word: next });
    setEditWordRequested(false);
  };

  const saveCorrect = () => {
    const definition = correctText.trim();
    if (!definition) return;
    dispatch({ type: 'card_submitted', ...round, word: current.word, definition, correct: true });
    setEditCorrectRequested(false);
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
        'A moderação fica livre para outra pessoa. A palavra e a definição verdadeira serão descartadas; as definições dos jogadores continuam.',
      confirmText: 'Deixar de moderar',
      destructive: true,
    });
    if (ok) dispatch({ type: 'moderator_released', ...round });
  };

  const canStart = !!current.word && !!current.correct && validSubs.length > 0;
  const blocker = !current.word
    ? useApp
      ? 'Sorteie a palavra para começar.'
      : 'Anuncie a palavra para começar.'
    : !current.correct
      ? 'Escreva a definição verdadeira para começar.'
      : !validSubs.length
        ? 'Aguardando as definições dos jogadores…'
        : '';

  const switchMode = (
    <Typography variant="body2" textAlign="center" sx={{ mt: 1.5 }}>
      <Link component="button" variant="body2" onClick={() => setManual(!manual)}>
        {useApp ? 'Prefiro digitar uma palavra do dicionário' : 'Sortear do baralho do app'}
      </Link>
    </Typography>
  );

  return (
    <>
      <Section
        title="1. Palavra"
        highlight={editingWord}
        action={
          !editingWord && (
            <IconButton
              aria-label="Trocar palavra"
              onClick={() => {
                setWordText(current.word);
                setEditWordRequested(true);
              }}
            >
              <EditIcon />
            </IconButton>
          )
        }
      >
        {!editingWord ? (
          <WordBanner word={current.word} placeholder="" />
        ) : deck === null && !manual ? (
          <Stack alignItems="center" sx={{ py: 2 }}>
            <CircularProgress size={28} />
          </Stack>
        ) : useApp ? (
          <DeckDraw
            deck={deck!}
            uiKey={uiKey}
            onUse={applyDrawn}
            onCancel={current.word ? () => setEditWordRequested(false) : undefined}
          />
        ) : (
          <Stack gap={1}>
            <TextField
              label="Palavra sorteada no dicionário"
              value={wordText}
              autoFocus
              inputProps={{ maxLength: LIMITS.word }}
              onChange={(e) => setWordText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void announceManual()}
            />
            <Stack direction="row" gap={1}>
              {current.word && <Button onClick={() => setEditWordRequested(false)}>Cancelar</Button>}
              <Button
                fullWidth
                variant="contained"
                startIcon={<CampaignIcon />}
                disabled={!wordText.trim()}
                onClick={() => void announceManual()}
              >
                Anunciar para todos
              </Button>
            </Stack>
          </Stack>
        )}
        {editingWord && deckAvailable && switchMode}
      </Section>

      {(current.word || !useApp) && (
        <Section
          title="2. Definição verdadeira"
          highlight={!editingWord && editingCorrect}
          action={
            !editingCorrect && (
              <IconButton
                aria-label="Editar definição verdadeira"
                onClick={() => {
                  setCorrectText(current.correct?.definition ?? '');
                  setEditCorrectRequested(true);
                }}
              >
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
                value={correctText}
                inputProps={{ maxLength: LIMITS.definition, 'aria-label': 'Definição verdadeira' }}
                onChange={(e) => setCorrectText(e.target.value)}
              />
              <Stack direction="row" gap={1}>
                {current.correct && <Button onClick={() => setEditCorrectRequested(false)}>Cancelar</Button>}
                <Button
                  fullWidth
                  variant="contained"
                  disabled={!correctText.trim()}
                  onClick={saveCorrect}
                  startIcon={<CheckIcon />}
                >
                  Guardar (só você vê)
                </Button>
              </Stack>
            </Stack>
          ) : (
            <Typography sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
              {current.correct?.definition}
            </Typography>
          )}
        </Section>
      )}

      <SubmissionStatus />

      <Box>
        <Button fullWidth size="large" variant="contained" disabled={!canStart} onClick={() => void startReading()}>
          Começar a leitura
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

/** Sorteio de palavra do baralho do app: o moderador vê a palavra e a definição antes de anunciar. */
function DeckDraw({
  deck,
  uiKey,
  onUse,
  onCancel,
}: {
  deck: DeckEntry[];
  uiKey: string;
  onUse: (entry: DeckEntry) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const { state } = useRoom();
  const [drawn, setDrawn] = usePersistentState<DeckEntry | null>(uiKey + ':drawn', null);
  const [skipped, setSkipped] = usePersistentState<string[]>(uiKey + ':skipped', []);
  const [recycled, setRecycled] = useState(false);
  const remaining = remainingCount(deck, state.usedWords);

  const draw = () => {
    const nextSkipped = drawn ? [...skipped, drawn.word] : skipped;
    const result = drawWord(deck, [...state.usedWords, normalizeWord(state.current.word)], nextSkipped);
    if (!result) return;
    setSkipped(nextSkipped);
    setDrawn(result.entry);
    setRecycled(result.recycled);
  };

  if (!drawn) {
    return (
      <Stack gap={1.5} alignItems="stretch">
        <Button size="large" variant="contained" startIcon={<CasinoIcon />} onClick={draw}>
          Sortear palavra
        </Button>
        <Typography variant="body2" color="text.secondary" textAlign="center">
          {remaining > 0
            ? `${remaining} de ${deck.length} palavras do baralho ainda não saíram nesta sala.`
            : 'Todas as palavras já saíram — o baralho vai recomeçar.'}
        </Typography>
        {onCancel && <Button onClick={onCancel}>Cancelar</Button>}
      </Stack>
    );
  }

  return (
    <Stack gap={1.5}>
      <WordBanner word={drawn.word} placeholder="" />
      <Box sx={{ p: 2, borderRadius: 3, bgcolor: '#e8f5e9', border: '1px solid #a5d6a7' }}>
        <Typography variant="overline" color="success.dark">
          Definição verdadeira (só você vê)
        </Typography>
        <Typography sx={{ whiteSpace: 'pre-wrap' }}>{drawn.definition}</Typography>
      </Box>
      {recycled && (
        <Alert severity="info">Todas as palavras do baralho já saíram nesta sala; recomeçando.</Alert>
      )}
      <Button
        size="large"
        variant="contained"
        startIcon={<CampaignIcon />}
        onClick={async () => {
          if (await onUse(drawn)) {
            setDrawn(null);
            setSkipped([]);
          }
        }}
      >
        Usar e anunciar
      </Button>
      <Stack direction="row" gap={1}>
        {onCancel && (
          <Button fullWidth onClick={() => (setDrawn(null), onCancel())}>
            Cancelar
          </Button>
        )}
        <Button fullWidth variant="outlined" startIcon={<ShuffleIcon />} onClick={draw}>
          Sortear outra
        </Button>
      </Stack>
      <Typography variant="body2" color="text.secondary" textAlign="center">
        Já conhece essa palavra? Sorteie outra — ela não volta nesta rodada.
      </Typography>
    </Stack>
  );
}

// -----------------------------------------------------------------------------
// 2) Lendo as definições e recebendo votos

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

function ReadingPhase({ uiKey }: { uiKey: string }) {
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
  const voters = state.players.filter((p) => p.id !== current.moderatorId);
  const notVoted = voters.filter((p) => !current.votes[p.id]);

  const go = (delta: number) => setIndex((i) => Math.min(Math.max(i + delta, 0), order.length - 1));
  const swipe = useSwipe(
    () => go(1),
    () => go(-1),
  );

  const author = (key: string) => (key === CORRECT_KEY ? 'Verdadeira ✔' : name(key));
  const text = (key: string) =>
    key === CORRECT_KEY ? current.correct?.definition : current.submissions[key]?.definition;

  const reveal = async () => {
    if (notVoted.length) {
      const ok = await confirm({
        title: 'Revelar o resultado?',
        message: `${notVoted.map((p) => p.name).join(', ')} ainda não ${notVoted.length === 1 ? 'votou' : 'votaram'} pelo app. Você pode registrar esses votos na próxima tela.`,
        confirmText: 'Revelar',
      });
      if (!ok) return;
    }
    dispatch({ type: 'phase_set', ...round, phase: 'revealed', order });
  };

  const reshuffle = async () => {
    const ok = await confirm({
      title: 'Embaralhar de novo?',
      message: 'A numeração muda também na tela dos jogadores (os votos continuam valendo).',
      confirmText: 'Embaralhar',
    });
    if (!ok) return;
    dispatch({ type: 'phase_set', ...round, phase: 'reading', order: shuffle(readableKeys(current)) });
    setIndex(0);
  };

  const backToWriting = async () => {
    const ok = await confirm({
      title: 'Voltar a receber definições?',
      message: 'Os jogadores poderão enviar ou editar definições de novo. Os votos feitos até agora serão descartados.',
      confirmText: 'Voltar',
    });
    if (!ok) return;
    dispatch({ type: 'phase_set', ...round, phase: 'writing', order: [] });
    setIndex(0);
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
              minHeight: 240,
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

      <SubmissionStatus mode="votes" />

      <Button fullWidth size="large" variant="contained" startIcon={<VisibilityIcon />} onClick={() => void reveal()}>
        Revelar resultado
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
// 3) Resultado, pontuação e encerramento

function RevealPhase({ uiKey }: { uiKey: string }) {
  const { state, dispatch, playerId, name, code } = useRoom();
  const { confirm, toast } = useFeedback();
  const { current } = state;
  const order = readingOrder(current);
  const round = { game: state.game, round: current.number };
  const playerIds = state.players.map((p) => p.id);
  // Ajustes manuais por cima da pontuação calculada pelos votos.
  const [manual, setManual] = usePersistentState<Record<string, number>>(uiKey + ':manual-scores', {});
  const computed = useMemo(
    () => computeScores(current, playerIds, state.settings.points),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [current, playerIds.join(), state.settings.points],
  );
  const value = (id: string) => manual[id] ?? computed[id] ?? 0;
  const setValue = (id: string, v: number) =>
    setManual((s) => ({ ...s, [id]: Math.max(-99, Math.min(99, v)) }));
  const anyManual = Object.keys(manual).length > 0;
  const { points } = state.settings;

  const setVote = (voter: string, choice: string) =>
    dispatch({ type: 'vote_cast', ...round, voter, choice });

  const backToVoting = () => dispatch({ type: 'phase_set', ...round, phase: 'reading', order });

  const close = async () => {
    const final: Record<string, number> = {};
    for (const id of playerIds) final[id] = value(id);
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
    dispatch({ type: 'round_closed', ...round, scores: final });
    clearRoundUi(code);
    toast(`Rodada ${current.number} encerrada!`);
  };

  return (
    <>
      <WordBanner word={current.word} placeholder="" />
      <RevealList round={current} name={name} me={playerId} />

      <Section title="Pontuação da rodada">
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          Calculada pelos votos: acertou a verdadeira +{points.correct}; cada voto no seu blefe +{points.perVote};
          moderador +{points.moderatorNobody} se ninguém acertar. Ajuste se precisar (as regras mudam na aba Sala).
        </Typography>
        <Stack divider={<Divider flexItem />} gap={1.5}>
          {state.players.map((p) => {
            const isMod = p.id === current.moderatorId;
            const n = order.indexOf(p.id) + 1;
            return (
              <Box key={p.id}>
                <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1}>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography fontWeight={700} noWrap>
                      {p.name}
                      {p.id === playerId ? ' (você)' : ''}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {isMod ? 'moderador' : n > 0 ? `escreveu a ${n}` : 'não enviou definição'}
                      {manual[p.id] !== undefined && ' · ajustado'}
                    </Typography>
                  </Box>
                  <ScoreStepper label={p.name} value={value(p.id)} onChange={(v) => setValue(p.id, v)} />
                </Stack>
                {!isMod && (
                  <TextField
                    select
                    size="small"
                    label="Votou em"
                    value={current.votes[p.id] ?? ''}
                    onChange={(e) => setVote(p.id, e.target.value)}
                    sx={{ mt: 1 }}
                  >
                    <MenuItem value="">
                      <em>Não votou</em>
                    </MenuItem>
                    {order
                      .filter((key) => key !== p.id)
                      .map((key) => (
                        <MenuItem key={key} value={key}>
                          Definição {order.indexOf(key) + 1}
                          {key === CORRECT_KEY ? ' (verdadeira)' : ` (${name(key)})`}
                        </MenuItem>
                      ))}
                  </TextField>
                )}
              </Box>
            );
          })}
        </Stack>
        {anyManual && (
          <Button sx={{ mt: 2 }} startIcon={<ReplayIcon />} onClick={() => setManual({})}>
            Voltar ao cálculo pelos votos
          </Button>
        )}
      </Section>

      <Button fullWidth size="large" variant="contained" onClick={() => void close()}>
        Encerrar rodada {current.number}
      </Button>
      <Button fullWidth onClick={backToVoting}>
        Voltar para a votação
      </Button>
    </>
  );
}
