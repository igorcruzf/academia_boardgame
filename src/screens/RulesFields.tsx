import { Box, Divider, FormControlLabel, Stack, Switch, Typography } from '@mui/material';
import { ScoreStepper } from '../ui/common';
import { PointRules, RoomSettings, SettingsPatch, VotingMode } from '../game/types';
import { colors } from '../theme';

type Rules = Pick<RoomSettings, 'voting' | 'showTexts' | 'points'>;

/** Opções em cartões (escolha única), no mesmo estilo da escolha de cartas. */
export function ChoiceCards<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; title: string; text: string; disabled?: boolean }[];
  onChange: (v: T) => void;
}) {
  return (
    <Stack gap={1} role="radiogroup" aria-label={label}>
      {options.map((opt) => {
        const selected = value === opt.value;
        return (
          <Box
            key={opt.value}
            component="button"
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={opt.disabled}
            onClick={() => onChange(opt.value)}
            sx={{
              all: 'unset',
              boxSizing: 'border-box',
              width: '100%',
              cursor: opt.disabled ? 'default' : 'pointer',
              opacity: opt.disabled ? 0.5 : 1,
              p: 1.5,
              borderRadius: 3,
              bgcolor: selected ? colors.yellow : 'background.paper',
              border: `${selected ? 2 : 1}px solid ${selected ? colors.primaryStrong : 'rgba(7,27,207,0.18)'}`,
              '&:focus-visible': { outline: `3px solid ${colors.primaryWeak}` },
            }}
          >
            <Typography fontWeight={700} sx={{ color: colors.primaryStrong }}>
              {selected ? '● ' : '○ '}
              {opt.title}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {opt.text}
            </Typography>
          </Box>
        );
      })}
    </Stack>
  );
}

export const VOTING_OPTIONS: readonly { value: VotingMode; title: string; text: string }[] = [
  {
    value: 'spoken',
    title: 'Voto falado na roda',
    text: 'Um de cada vez, seguindo a roda da mesa a partir de quem está ao lado do moderador: cada um anuncia o voto em voz alta e toca na letra. Os votos ficam abertos na tela. Vale votar na própria definição para blefar.',
  },
  {
    value: 'secret',
    title: 'Voto secreto no celular',
    text: 'Cada um vota escondido, a qualquer momento da leitura, e pode trocar até o resultado. Ninguém vota na própria.',
  },
];

const POINT_RULES: { key: keyof PointRules; label: string }[] = [
  { key: 'correct', label: 'Acertou a definição verdadeira' },
  { key: 'perVote', label: 'Por voto recebido no seu blefe' },
  { key: 'close', label: 'Escreveu igual à verdadeira' },
  { key: 'moderatorNobody', label: 'Moderador, se ninguém acertar' },
];

/** Jeito de votar, leitura e pontuação: na criação da sala e em Sala → Regras da sala. */
export function VotingChoice({ value, onChange }: { value: VotingMode; onChange: (v: VotingMode) => void }) {
  return <ChoiceCards label="Votação" value={value} options={VOTING_OPTIONS} onChange={onChange} />;
}

export function ReadingAndPoints({ rules, onChange }: { rules: Rules; onChange: (patch: SettingsPatch) => void }) {
  return (
    <>
      <FormControlLabel
        sx={{ mt: 2, alignItems: 'flex-start' }}
        control={<Switch checked={rules.showTexts} onChange={(e) => onChange({ showTexts: e.target.checked })} />}
        label={
          <Box sx={{ pt: 1 }}>
            <Typography>Mostrar as definições no celular dos jogadores</Typography>
            <Typography variant="body2" color="text.secondary">
              Desligado, o moderador lê em voz alta e cada um só vê as letras para votar — o blefe continua no jeito
              de ler, como no tabuleiro.
            </Typography>
          </Box>
        }
      />

      <Typography variant="body2" color="text.secondary" sx={{ mt: 2.5, mb: 1 }}>
        Pontuação automática (o moderador ainda pode ajustar em cada rodada)
      </Typography>
      <Stack divider={<Divider flexItem />} gap={1}>
        {POINT_RULES.map((r) => (
          <Stack key={r.key} direction="row" alignItems="center" justifyContent="space-between" gap={1}>
            <Typography sx={{ minWidth: 0 }}>{r.label}</Typography>
            <ScoreStepper
              label={r.label}
              value={rules.points[r.key]}
              onChange={(v) => onChange({ points: { [r.key]: Math.max(0, Math.min(20, v)) } })}
            />
          </Stack>
        ))}
      </Stack>
    </>
  );
}
