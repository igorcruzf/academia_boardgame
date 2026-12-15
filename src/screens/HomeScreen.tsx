import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Box,
  Button,
  Collapse,
  Divider,
  InputAdornment,
  Link,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  Edit as EditIcon,
  MeetingRoom as MeetingRoomIcon,
  ArrowForward as ArrowForwardIcon,
  ExpandMore as ExpandMoreIcon,
  ExpandLess as ExpandLessIcon,
} from '@mui/icons-material';
import { Brand, Page, Section } from '../ui/common';
import { storage } from '../storage';
import { newRoomCode, normalizeCode, uuid } from '../game/ids';
import { LIMITS } from '../game/validate';
import { cryptoAvailable } from '../sync/crypto';
import { deckWordCount, loadDeck } from '../game/deck';
import { DEFAULT_SETTINGS, GameEvent, RoomSettings, SettingsPatch } from '../game/types';
import { useFeedback } from '../ui/feedback';
import { ChoiceCards, ReadingAndPoints, VotingChoice } from './RulesFields';

/** Regras resumidas, para quem abre o site sem conhecer o jogo. */
const HOW_TO: readonly string[] = [
  'Cada pessoa abre o site no próprio celular e entra na mesma sala. Precisa de 3 ou mais.',
  'A cada rodada alguém é o moderador: sorteia uma carta, escolhe uma das palavras difíceis e conta para a mesa só a palavra. A definição verdadeira fica com ele.',
  'Cada jogador escreve em segredo, no celular, uma definição inventada que pareça de dicionário.',
  'O moderador lê todas em voz alta, em ordem sorteada, com a verdadeira no meio.',
  'Cada um vota na definição que acha que é a verdadeira, em voz alta na roda ou em segredo no celular, como a mesa escolheu ao criar a sala.',
  `Acertar a verdadeira vale ${DEFAULT_SETTINGS.points.correct} pontos, e cada voto que o seu blefe receber vale ${DEFAULT_SETTINGS.points.perVote}. Escreveu igual à verdadeira? ${DEFAULT_SETTINGS.points.close} pontos. Se ninguém acertar, o moderador ganha ${DEFAULT_SETTINGS.points.moderatorNobody}. Dá para mudar esses valores em “Leitura e pontuação”.`,
];

export default function HomeScreen() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const session = useMemo(() => storage.getSession(), []);
  const [name, setName] = useState(storage.getLastName());
  const [code, setCode] = useState(normalizeCode(params.get('sala') ?? params.get('room') ?? ''));
  const [nameError, setNameError] = useState('');
  const [codeError, setCodeError] = useState('');
  const [deck, setDeck] = useState<RoomSettings['deck']>('app');
  const [deckSize, setDeckSize] = useState<number | null>(null);
  // Regras escolhidas na criação: voto falado por padrão (como na mesa), o resto no padrão do app.
  const [rules, setRules] = useState<Pick<RoomSettings, 'voting' | 'showTexts' | 'points'>>({
    voting: 'spoken',
    showTexts: DEFAULT_SETTINGS.showTexts,
    points: { ...DEFAULT_SETTINGS.points },
  });
  const [moreRules, setMoreRules] = useState(false);
  const [howTo, setHowTo] = useState(false);
  const patchRules = (patch: SettingsPatch) =>
    setRules((r) => ({
      voting: patch.voting ?? r.voting,
      showTexts: patch.showTexts ?? r.showTexts,
      points: { ...r.points, ...patch.points },
    }));
  const { confirm } = useFeedback();

  useEffect(() => {
    loadDeck()
      .then((d) => {
        setDeckSize(deckWordCount(d));
        if (!d.length) setDeck('board');
      })
      .catch(() => (setDeckSize(0), setDeck('board')));
  }, []);

  const trimmedName = name.trim();

  const requireName = () => {
    if (!trimmedName) {
      setNameError('Como você quer aparecer para os outros?');
      return false;
    }
    storage.setLastName(trimmedName);
    return true;
  };

  const createRoom = async () => {
    if (!requireName()) return;
    if (session) {
      const ok = await confirm({
        title: 'Criar outra sala?',
        message: `Você vai sair da sala ${session.code}. Dá para voltar depois pelo código.`,
        confirmText: 'Criar sala nova',
      });
      if (!ok) return;
    }
    const newCode = newRoomCode();
    const playerId = uuid();
    const now = Date.now();
    // A sala nasce com o criador e as regras escolhidas já no log.
    const initial: GameEvent[] = [
      { id: uuid(), ts: now, by: playerId, type: 'player_joined', playerId, name: trimmedName },
      {
        id: uuid(),
        ts: now + 1,
        by: playerId,
        type: 'settings_set',
        settings: { deck, voting: rules.voting, showTexts: rules.showTexts, points: { ...rules.points } },
      },
    ];
    storage.saveEvents(newCode, initial);
    storage.setSession({ code: newCode, playerId, name: trimmedName });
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
        <Box sx={{ mb: 2 }}>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 0.75 }}>
            Quais cartas vocês vão usar?
          </Typography>
          <ChoiceCards
            label="Cartas"
            value={deck}
            onChange={setDeck}
            options={[
              {
                value: 'app',
                title: 'Cartas do app',
                text:
                  deckSize === 0
                    ? 'Baralho ainda vazio.'
                    : `O moderador sorteia cartas com 5 palavras e as definições no verso (${deckSize ?? '…'} palavras). Não precisa do jogo físico.`,
                disabled: deckSize === 0,
              },
              {
                value: 'board',
                title: 'Cartas físicas / livre',
                text: 'O moderador digita a palavra (ou pergunta) e a resposta certa. Serve com as cartas do jogo, um dicionário ou para outros jogos de blefe, como perguntas muito difíceis.',
              },
            ]}
          />
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2, mb: 0.75 }}>
            Como vocês vão votar?
          </Typography>
          <VotingChoice value={rules.voting} onChange={(voting) => patchRules({ voting })} />
          <Button
            size="small"
            sx={{ mt: 1 }}
            onClick={() => setMoreRules((v) => !v)}
            endIcon={moreRules ? <ExpandLessIcon /> : <ExpandMoreIcon />}
            aria-expanded={moreRules}
          >
            Leitura e pontuação
          </Button>
          <Collapse in={moreRules}>
            <ReadingAndPoints rules={rules} onChange={patchRules} />
          </Collapse>
        </Box>
        <Button fullWidth size="large" variant="contained" onClick={() => void createRoom()}>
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

      <Section>
        <Button
          fullWidth
          onClick={() => setHowTo((v) => !v)}
          endIcon={howTo ? <ExpandLessIcon /> : <ExpandMoreIcon />}
          aria-expanded={howTo}
        >
          Como se joga
        </Button>
        <Collapse in={howTo}>
          <Box component="ol" sx={{ m: 0, mt: 1, pl: 3 }}>
            {HOW_TO.map((step) => (
              <Typography key={step} component="li" sx={{ mb: 1 }}>
                {step}
              </Typography>
            ))}
          </Box>
        </Collapse>
      </Section>

      <Typography variant="body2" color="text.secondary" textAlign="center" sx={{ mt: 3 }}>
        <Link href="https://igorcruzf.github.io/" underline="hover" color="inherit">
          ← Mais jogos na <b>Igoteca</b>
        </Link>
      </Typography>
    </Page>
  );
}
