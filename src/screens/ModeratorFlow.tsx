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
  ExpandMore as ExpandMoreIcon,
  ExpandLess as ExpandLessIcon,
  Flip as FlipIcon,
} from '@mui/icons-material';
import { useRoom } from '../room/RoomContext';
import { Section, ScoreStepper, WordBanner } from '../ui/common';
import { useFeedback } from '../ui/feedback';
import { LIMITS } from '../game/validate';
import {
  closeAuthors,
  computeScores,
  letter,
  normalizeWord,
  readableKeys,
  readingOrder,
  shuffle,
} from '../game/reducer';
import { DeckCard, DeckEntry, deckWordCount, drawCard, loadDeck, remainingCards } from '../game/deck';
import { CORRECT_KEY } from '../game/types';
import { termsFor } from '../game/terms';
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
  const [deck, setDeck] = useState<DeckCard[] | null>(null);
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
  const { state, dispatch, code, name } = useRoom();
  const { confirm, toast } = useFeedback();
  const { current } = state;
  const deck = useDeck();
  const round = { game: state.game, round: current.number };

  const deckAvailable = !!deck?.length;
  // Por padrão segue a escolha da sala; o moderador pode trocar só nesta rodada.
  const [modeOverride, setManual] = usePersistentState<boolean | null>(uiKey + ':manual', null);
  const manual = modeOverride ?? state.settings.deck === 'board';
  const useApp = deckAvailable && !manual;
  const terms = termsFor(state.settings.deck);
  // Texto original da carta do app, para poder voltar a ele depois de reescrever.
  const [original, setOriginal] = usePersistentState(uiKey + ':original', '');

  const [editWordRequested, setEditWordRequested] = useState(false);
  const [editCorrectRequested, setEditCorrectRequested] = useState(false);
  const editingWord = !current.word || editWordRequested;
  const editingCorrect = !current.correct || editCorrectRequested;
  const [wordText, setWordText] = useState('');
  const [correctText, setCorrectText] = useState('');

  const validSubs = Object.values(current.submissions).filter((s) => !s.stale && !s.leader);
  const readableSubs = validSubs.filter((s) => !s.close);
  const closeIds = closeAuthors(current);
  const { points } = state.settings;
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

  const applyDrawn = async (entry: DeckEntry, originalDefinition: string) => {
    if (!(await confirmWordChange(entry.word))) return false;
    setOriginal(originalDefinition);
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
    dispatch({
      type: 'phase_set',
      ...round,
      phase: 'reading',
      order: shuffle(readableKeys(current)),
      voting: state.settings.voting,
    });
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

  const annul = async () => {
    const ok = await confirm({
      title: 'Anular a rodada?',
      message: `Pela regra, quando mais de uma pessoa acerta a definição a rodada é anulada: ${closeIds.map((id) => name(id)).join(', ')} ganham +${points.close} cada, e você sorteia outra palavra.`,
      confirmText: 'Anular e sortear outra',
    });
    if (!ok) return;
    const scores: Record<string, number> = {};
    for (const id of closeIds) scores[id] = points.close;
    dispatch({ type: 'round_closed', ...round, scores, annulled: true });
    dispatch({ type: 'moderator_claimed', game: state.game, round: current.number + 1, takeover: false });
    clearRoundUi(code);
    toast('Rodada anulada. Sorteie outra palavra!');
  };

  const canStart = !!current.word && !!current.correct && readableSubs.length > 0;
  const blocker = !current.word
    ? useApp
      ? current.deckCard === undefined
        ? 'Sorteie a carta para começar.'
        : 'Escolha uma palavra da carta para começar.'
      : 'Anuncie a palavra para começar.'
    : !current.correct
      ? 'Escreva a definição verdadeira para começar.'
      : !readableSubs.length
        ? 'Aguardando as definições dos jogadores…'
        : '';

  const switchMode = (
    <Typography variant="body2" textAlign="center" sx={{ mt: 1.5 }}>
      <Link component="button" variant="body2" onClick={() => setManual(!manual)}>
        {useApp ? 'Prefiro digitar a palavra (cartas físicas)' : 'Sortear do baralho do app'}
      </Link>
    </Typography>
  );

  return (
    <>
      <Section
        title="1. Palavra"
        highlight={editingWord}
        action={
          !editingWord &&
          !useApp && (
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
        {deck === null && !manual ? (
          <Stack alignItems="center" sx={{ py: 2 }}>
            <CircularProgress size={28} />
          </Stack>
        ) : useApp ? (
          <CardDraw deck={deck!} onUse={applyDrawn} />
        ) : !editingWord ? (
          <WordBanner word={current.word} placeholder="" />
        ) : (
          <Stack gap={1}>
            <TextField
              label={terms.wordField}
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
        {(useApp ? !current.word : editingWord) && deckAvailable && (useApp || state.settings.deck === 'app') && switchMode}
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
                placeholder={terms.correctPlaceholder}
                value={correctText}
                inputProps={{ maxLength: LIMITS.definition, 'aria-label': 'Definição verdadeira' }}
                onChange={(e) => setCorrectText(e.target.value)}
              />
              {original && correctText.trim() !== original && (
                <Link component="button" variant="body2" sx={{ alignSelf: 'flex-start' }} onClick={() => setCorrectText(original)}>
                  Voltar ao texto original da carta
                </Link>
              )}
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
            <>
              <Typography sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                {current.correct?.definition}
              </Typography>
              <Button
                size="small"
                startIcon={<EditIcon />}
                sx={{ mt: 1, ml: -0.5 }}
                onClick={() => {
                  setCorrectText(current.correct?.definition ?? '');
                  setEditCorrectRequested(true);
                }}
              >
                Reescrever com suas palavras
              </Button>
              <Typography variant="body2" color="text.secondary">
                Dica: depois de conferir as definições dos outros, reescreva a verdadeira no mesmo estilo para ela não
                se destacar na leitura.
              </Typography>
            </>
          )}
        </Section>
      )}

      {current.word && current.correct && (state.players.length <= 4 || current.submissions[current.moderatorId!]) && (
        <LeaderBluff />
      )}

      <SubmissionStatus />

      {current.correct && validSubs.length > 0 && <ReviewSubmissions />}

      {closeIds.length >= 2 && (
        <Alert
          severity="warning"
          action={
            <Button color="inherit" size="small" onClick={() => void annul()}>
              Anular
            </Button>
          }
        >
          Mais de uma pessoa acertou a definição. Pela regra, anule a rodada e sorteie outra palavra (+
          {points.close} para cada uma).
        </Alert>
      )}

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

/** Regra para 3 ou 4 jogadores: o moderador também escreve uma definição falsa. */
function LeaderBluff() {
  const { state, playerId, dispatch } = useRoom();
  const { toast } = useFeedback();
  const { current } = state;
  const mine = current.submissions[playerId];
  const [editRequested, setEditRequested] = useState(false);
  const [text, setText] = useState('');
  const editing = !mine || editRequested || mine.stale;

  const save = () => {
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
    toast('Sua definição falsa entra na leitura.');
  };

  return (
    <Section
      title="3. Sua definição falsa"
      action={
        !editing && (
          <IconButton
            aria-label="Editar sua definição falsa"
            onClick={() => {
              setText(mine?.definition ?? '');
              setEditRequested(true);
            }}
          >
            <EditIcon />
          </IconButton>
        )
      }
    >
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        Com 3 ou 4 jogadores, o moderador também inventa uma definição, que é lida junto com as outras. Votos nela
        não dão ponto por voto: você só pontua se ninguém acertar a verdadeira.
      </Typography>
      {editing ? (
        <Stack gap={1}>
          <TextField
            multiline
            minRows={3}
            placeholder="Invente uma definição convincente…"
            value={text}
            inputProps={{ maxLength: LIMITS.definition, 'aria-label': 'Sua definição falsa' }}
            onChange={(e) => setText(e.target.value)}
          />
          <Stack direction="row" gap={1}>
            {mine && !mine.stale && <Button onClick={() => setEditRequested(false)}>Cancelar</Button>}
            <Button fullWidth variant="outlined" disabled={!text.trim()} onClick={save} startIcon={<CheckIcon />}>
              Guardar definição falsa
            </Button>
          </Stack>
        </Stack>
      ) : (
        <Typography sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontStyle: 'italic' }}>
          “{mine?.definition}”
        </Typography>
      )}
    </Section>
  );
}

/**
 * O moderador confere as definições recebidas: as iguais ou muito próximas da verdadeira
 * não são lidas e o autor ganha pontos (regra do manual).
 */
function ReviewSubmissions() {
  const { state, dispatch, name } = useRoom();
  const { current } = state;
  const [open, setOpen] = useState(false);
  const subs = Object.values(current.submissions)
    .filter((s) => !s.stale && !s.leader)
    .sort((a, b) => a.ts - b.ts);
  const marked = subs.filter((s) => s.close).length;

  const mark = (playerId: string, close: boolean) =>
    dispatch({ type: 'submission_marked', game: state.game, round: current.number, playerId, close });

  return (
    <Section
      title={`Conferir definições (${subs.length})${marked ? ` · ${marked} igual à verdadeira` : ''}`}
      action={
        <IconButton aria-label={open ? 'Esconder definições' : 'Conferir definições'} onClick={() => setOpen(!open)}>
          {open ? <ExpandLessIcon /> : <ExpandMoreIcon />}
        </IconButton>
      }
    >
      {!open ? (
        <Typography variant="body2" color="text.secondary">
          Alguém escreveu a definição certa? Marque aqui: ela não é lida e o autor ganha +
          {state.settings.points.close}.{' '}
          <Link component="button" variant="body2" onClick={() => setOpen(true)}>
            Conferir
          </Link>
        </Typography>
      ) : (
        <Stack gap={1.5} divider={<Divider flexItem />}>
          {subs.map((s) => (
            <Box key={s.playerId}>
              <Typography variant="overline" color="primary">
                {name(s.playerId)}
              </Typography>
              <Typography sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{s.definition}</Typography>
              <FormControlLabel
                control={<Switch checked={s.close} onChange={(e) => mark(s.playerId, e.target.checked)} />}
                label="Igual ou muito próxima da verdadeira"
              />
            </Box>
          ))}
        </Stack>
      )}
    </Section>
  );
}

/**
 * Baralho do app, como no jogo físico: o moderador sorteia UMA carta por rodada, vê as 5 palavras,
 * vira a carta para ler as definições e escolhe uma palavra.
 */
function CardDraw({
  deck,
  onUse,
}: {
  deck: DeckCard[];
  onUse: (entry: DeckEntry, originalDefinition: string) => Promise<boolean>;
}) {
  const { state, dispatch } = useRoom();
  const { current } = state;
  const [selected, setSelected] = useState(-1);
  const [flipped, setFlipped] = useState(false);
  const card = current.deckCard === undefined ? undefined : deck.find((c) => c.id === current.deckCard);
  const chosen = card
    ? card.entries.findIndex((e) => current.word && normalizeWord(e.word) === normalizeWord(current.word))
    : -1;
  const sel = selected >= 0 ? selected : chosen;

  if (current.deckCard === undefined) {
    const remaining = remainingCards(deck, state.usedCards);
    const draw = () => {
      const result = drawCard(deck, state.usedCards);
      if (result) dispatch({ type: 'deck_card_drawn', game: state.game, round: current.number, card: result.card.id });
    };
    return (
      <Stack gap={1.5} alignItems="stretch">
        <Button size="large" variant="contained" startIcon={<CasinoIcon />} onClick={draw}>
          Sortear carta
        </Button>
        <Typography variant="body2" color="text.secondary" textAlign="center">
          É uma carta por rodada: você escolhe uma das 5 palavras dela.{' '}
          {remaining > 0
            ? `${remaining} de ${deck.length} cartas (${deckWordCount(deck)} palavras) ainda não saíram nesta sala.`
            : 'Todas as cartas já saíram — o baralho vai recomeçar.'}
        </Typography>
      </Stack>
    );
  }

  if (!card) {
    return (
      <Alert severity="warning">
        A carta sorteada não existe nesta versão do baralho. Digite a palavra pelo link abaixo.
      </Alert>
    );
  }

  const choose = async () => {
    const entry = card.entries[sel];
    if (!entry || sel === chosen) return;
    if (await onUse(entry, entry.definition)) setSelected(-1);
  };

  return (
    <Stack gap={1.5}>
      <FlipCard
        card={card}
        flipped={flipped}
        selected={sel}
        chosen={chosen}
        onSelect={setSelected}
        onFlip={() => setFlipped((f) => !f)}
      />
      <Button
        size="large"
        variant="contained"
        startIcon={<CampaignIcon />}
        disabled={sel < 0 || sel === chosen}
        onClick={() => void choose()}
      >
        {sel < 0
          ? 'Toque numa palavra para escolher'
          : sel === chosen
            ? `“${card.entries[sel].word}” anunciada`
            : chosen >= 0
              ? `Trocar para “${card.entries[sel].word}”`
              : `Escolher “${card.entries[sel].word}” e anunciar`}
      </Button>
      <Typography variant="body2" color="text.secondary" textAlign="center">
        Vire a carta para ver as definições. Já conhece uma palavra? Escolha outra da mesma carta — não dá para
        sortear outra carta nesta rodada.
      </Typography>
    </Stack>
  );
}

/** Carta com as palavras na frente e as definições no verso; gira ao virar. */
function FlipCard({
  card,
  flipped,
  selected,
  chosen,
  onSelect,
  onFlip,
}: {
  card: DeckCard;
  flipped: boolean;
  selected: number;
  chosen: number;
  onSelect: (index: number) => void;
  onFlip: () => void;
}) {
  const face = (back: boolean) => (
    <Box
      aria-hidden={back !== flipped}
      sx={{
        gridArea: '1 / 1',
        backfaceVisibility: 'hidden',
        WebkitBackfaceVisibility: 'hidden',
        transform: back ? 'rotateY(180deg)' : 'none',
        bgcolor: back ? '#f4f6ff' : 'background.paper',
        borderRadius: 4,
        border: `2px solid ${colors.primaryWeak}`,
        boxShadow: '0 8px 24px rgba(7,27,207,0.15)',
        p: 2,
        display: 'flex',
        flexDirection: 'column',
        gap: 1,
        visibility: back !== flipped ? 'hidden' : 'visible',
        transition: 'visibility 0s linear .3s',
      }}
    >
      <Stack direction="row" alignItems="center" justifyContent="space-between">
        <Typography sx={{ fontWeight: 800, letterSpacing: '0.08em', fontSize: '1.4rem', color: '#4a4a4a' }}>
          {back ? 'DEFINIÇÕES' : 'PALAVRAS'}
        </Typography>
        <Stack direction="row" alignItems="center" gap={0.5}>
          <Typography variant="caption" color="text.secondary">
            nº {card.id + 1}
          </Typography>
          <IconButton
            size="small"
            aria-label={back ? 'Virar para as palavras' : 'Virar para as definições'}
            onClick={onFlip}
            tabIndex={back !== flipped ? -1 : 0}
          >
            <FlipIcon />
          </IconButton>
        </Stack>
      </Stack>
      <Stack gap={1} role="radiogroup" aria-label={back ? 'Definições da carta' : 'Palavras da carta'}>
        {card.entries.map((e, i) => {
          const filled = i % 2 === 0;
          const isSel = i === selected;
          const isChosen = i === chosen;
          return (
            <Box
              key={e.word}
              component="button"
              type="button"
              role="radio"
              aria-checked={isSel}
              aria-label={back ? `${i + 1}: ${e.definition}` : `${i + 1}: ${e.word}`}
              tabIndex={back !== flipped ? -1 : 0}
              onClick={() => onSelect(i)}
              sx={{
                all: 'unset',
                boxSizing: 'border-box',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 1.5,
                '&:focus-visible': { outline: `3px solid ${colors.primaryWeak}`, borderRadius: 2 },
              }}
            >
              <Typography sx={{ fontWeight: 800, fontSize: '2rem', lineHeight: 1, width: 24, color: colors.primary }}>
                {i + 1}
              </Typography>
              <Box
                sx={{
                  flex: 1,
                  minHeight: 48,
                  display: 'flex',
                  alignItems: 'center',
                  px: 1.5,
                  py: 0.75,
                  borderRadius: 1.5,
                  bgcolor: isSel ? colors.yellow : filled ? colors.primary : 'transparent',
                  outline: isSel ? `2px solid ${colors.primaryStrong}` : 'none',
                  color: isSel ? colors.ink : filled ? '#fff' : colors.primaryStrong,
                }}
              >
                <Typography
                  sx={{
                    fontWeight: 700,
                    textTransform: back ? 'none' : 'uppercase',
                    fontSize: back ? '0.95rem' : '1.1rem',
                    lineHeight: 1.25,
                    wordBreak: 'break-word',
                    flex: 1,
                  }}
                >
                  {back ? e.definition : e.word}
                </Typography>
                {isChosen && <CheckIcon fontSize="small" sx={{ ml: 1 }} />}
              </Box>
            </Box>
          );
        })}
      </Stack>
    </Box>
  );

  return (
    <Box sx={{ perspective: '1200px' }}>
      <Box
        sx={{
          display: 'grid',
          transformStyle: 'preserve-3d',
          transition: 'transform .6s cubic-bezier(.2,.7,.3,1)',
          transform: flipped ? 'rotateY(180deg)' : 'none',
          '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
        }}
      >
        {face(false)}
        {face(true)}
      </Box>
      <Button fullWidth variant="outlined" startIcon={<FlipIcon />} sx={{ mt: 1.5 }} onClick={onFlip}>
        {flipped ? 'Ver as palavras' : 'Virar carta (ver definições)'}
      </Button>
    </Box>
  );
}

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
  const voters = state.players.filter(
    (p) => p.id !== current.moderatorId && !current.submissions[p.id]?.close,
  );
  const closeIds = closeAuthors(current);
  const notVoted = voters.filter((p) => !current.votes[p.id]);
  const spoken = current.voting === 'spoken';
  const registerVote = (voter: string, key: string) => dispatch({ type: 'vote_cast', ...round, voter, choice: key });

  const go = (delta: number) => setIndex((i) => Math.min(Math.max(i + delta, 0), order.length - 1));
  const swipe = useSwipe(
    () => go(1),
    () => go(-1),
  );

  const author = (key: string) =>
    key === CORRECT_KEY ? 'Verdadeira ✔' : key === current.moderatorId ? 'Sua (falsa)' : name(key);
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
      message: 'As letras mudam também na tela dos jogadores (os votos continuam valendo).',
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
      <Alert severity="info">
        {spoken
          ? 'Leia as definições em voz alta, com a letra de cada uma. Depois, seguindo a roda a partir de quem está ao seu lado, cada um anuncia o voto em voz alta e toca na letra.'
          : state.settings.showTexts
            ? 'Leia as definições em voz alta. Os jogadores também veem os textos e votam pelo celular.'
            : 'Leia as definições em voz alta, com a letra de cada uma. Os jogadores só veem as letras e votam pelo celular.'}
      </Alert>
      {closeIds.length > 0 && (
        <Alert severity="success">
          {closeIds.map((id) => name(id)).join(', ')} acertou a definição: não é lida e não vota.
        </Alert>
      )}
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
              Definição {letter(safeIndex)} · {safeIndex + 1} de {order.length}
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
                  Definição {letter(i)}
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

      {spoken && voters.length > 0 && (
        <Section title="Votos anunciados">
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            Quem estiver sem celular: registre aqui o voto que a pessoa anunciou. Também serve para corrigir um toque
            errado.
          </Typography>
          <Stack gap={1.25}>
            {voters.map((p) => (
              <TextField
                key={p.id}
                select
                size="small"
                label={`Voto de ${p.name}`}
                value={current.votes[p.id] ?? ''}
                onChange={(e) => registerVote(p.id, e.target.value)}
              >
                <MenuItem value="">
                  <em>Não votou</em>
                </MenuItem>
                {order.map((key, i) => (
                  <MenuItem key={key} value={key}>
                    Definição {letter(i)}
                    {/* autores só com "mostrar autores" ligado: o celular costuma ficar à vista na leitura */}
                    {showAuthors &&
                      (key === CORRECT_KEY ? ' (verdadeira)' : key === p.id ? ' (a própria)' : ` (${name(key)})`)}
                  </MenuItem>
                ))}
              </TextField>
            ))}
          </Stack>
        </Section>
      )}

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
          escreveu a definição certa +{points.close}; moderador +{points.moderatorNobody} se ninguém acertar. Ajuste
          se precisar (as regras mudam na aba Sala).
        </Typography>
        <Stack divider={<Divider flexItem />} gap={1.5}>
          {state.players.map((p) => {
            const isMod = p.id === current.moderatorId;
            const isClose = !!current.submissions[p.id]?.close;
            const n = order.indexOf(p.id);
            return (
              <Box key={p.id}>
                <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1}>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography fontWeight={700} noWrap>
                      {p.name}
                      {p.id === playerId ? ' (você)' : ''}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {isMod
                        ? n >= 0
                          ? `moderador · escreveu a ${letter(n)}`
                          : 'moderador'
                        : isClose
                          ? 'acertou a definição'
                          : n >= 0
                            ? `escreveu a ${letter(n)}`
                            : 'não enviou definição'}
                      {manual[p.id] !== undefined && ' · ajustado'}
                    </Typography>
                  </Box>
                  <ScoreStepper label={p.name} value={value(p.id)} onChange={(v) => setValue(p.id, v)} />
                </Stack>
                {!isMod && !isClose && (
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
                      .filter((key) => key !== p.id || current.voting === 'spoken')
                      .map((key) => (
                        <MenuItem key={key} value={key}>
                          Definição {letter(order.indexOf(key))}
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
