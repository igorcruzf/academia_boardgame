import { Box, Chip, Stack, Typography } from '@mui/material';
import { CheckCircle as CheckCircleIcon } from '@mui/icons-material';
import { closeAuthors, letter, readingOrder } from '../game/reducer';
import { CORRECT_KEY, CurrentRound } from '../game/types';
import { colors } from '../theme';

/** Resultado de uma rodada: cada definição com autor e quem votou nela. */
export default function RevealList({
  round,
  name,
  me,
}: {
  round: CurrentRound;
  name: (id?: string) => string;
  me?: string;
}) {
  const order = readingOrder(round);
  const closeIds = closeAuthors(round);
  const votersOf = (key: string) =>
    Object.entries(round.votes)
      .filter(([, choice]) => choice === key)
      .map(([voter]) => voter);

  return (
    <Stack gap={1.5}>
      {order.map((key, i) => {
        const isCorrect = key === CORRECT_KEY;
        const voters = votersOf(key);
        const text = isCorrect ? round.correct?.definition : round.submissions[key]?.definition;
        return (
          <Box
            key={key}
            sx={{
              p: 2,
              borderRadius: 3,
              bgcolor: isCorrect ? '#e8f5e9' : 'background.paper',
              border: `${isCorrect ? 2 : 1}px solid ${isCorrect ? '#2e7d32' : 'rgba(7,27,207,0.18)'}`,
            }}
          >
            <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1}>
              <Typography variant="overline" color={isCorrect ? 'success.dark' : 'primary'}>
                Definição {letter(i)}
              </Typography>
              <Typography
                variant="overline"
                sx={{ color: isCorrect ? 'success.dark' : colors.primaryStrong, display: 'flex', alignItems: 'center', gap: 0.5 }}
              >
                {isCorrect ? (
                  <>
                    <CheckCircleIcon fontSize="small" /> Verdadeira
                  </>
                ) : (
                  `${name(key)}${key === me ? ' (você)' : ''}${key === round.moderatorId ? ' · moderador' : ''}`
                )}
              </Typography>
            </Stack>
            <Typography sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{text}</Typography>
            <Stack direction="row" flexWrap="wrap" gap={0.5} sx={{ mt: 1 }}>
              {voters.length ? (
                voters.map((v) => (
                  <Chip
                    key={v}
                    size="small"
                    label={v === me ? 'você' : name(v)}
                    color={isCorrect ? 'success' : 'default'}
                    variant={v === me ? 'filled' : 'outlined'}
                  />
                ))
              ) : (
                <Typography variant="body2" color="text.secondary">
                  Ninguém votou nesta.
                </Typography>
              )}
            </Stack>
          </Box>
        );
      })}
      {closeIds.length > 0 && (
        <Box sx={{ p: 2, borderRadius: 3, bgcolor: '#e8f5e9', border: '1px dashed #2e7d32' }}>
          <Typography variant="overline" color="success.dark">
            Acertaram a definição (não foram lidas)
          </Typography>
          {closeIds.map((id) => (
            <Typography key={id} sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', mt: 0.5 }}>
              <strong>{id === me ? 'Você' : name(id)}:</strong> {round.submissions[id]?.definition}
            </Typography>
          ))}
        </Box>
      )}
    </Stack>
  );
}
