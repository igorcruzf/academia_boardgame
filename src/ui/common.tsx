import { useOptionalRoom } from '../room/RoomContext';
import { termsFor } from '../game/terms';
import { ReactNode } from 'react';
import { Box, IconButton, Paper, Stack, Typography } from '@mui/material';
import { Remove as RemoveIcon, Add as AddIcon } from '@mui/icons-material';
import { colors, fonts } from '../theme';
import cardBack from '../assets/card-back.webp';

export function Page({ children, bottomPadding = 3 }: { children: ReactNode; bottomPadding?: number }) {
  return (
    <Box
      sx={{
        maxWidth: 560,
        mx: 'auto',
        px: 2,
        pt: 2,
        pb: bottomPadding,
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
      }}
    >
      {children}
    </Box>
  );
}

export function Brand({ size = 'large', onClick }: { size?: 'large' | 'small'; onClick?: () => void }) {
  return (
    <Typography
      component={size === 'large' ? 'h1' : 'div'}
      onClick={onClick}
      sx={{
        fontFamily: fonts.title,
        color: colors.primaryStrong,
        fontSize: size === 'large' ? { xs: '2.9rem', sm: '3.4rem' } : '1.6rem',
        lineHeight: 1.1,
        textAlign: size === 'large' ? 'center' : 'left',
        cursor: onClick ? 'pointer' : undefined,
        userSelect: 'none',
      }}
    >
      ACADEMIA
    </Typography>
  );
}

export function Section({
  title,
  action,
  children,
  highlight = false,
}: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  highlight?: boolean;
}) {
  return (
    <Paper
      variant="outlined"
      sx={{
        p: 2,
        borderColor: highlight ? colors.primary : 'rgba(7,27,207,0.18)',
        borderWidth: highlight ? 2 : 1,
      }}
    >
      {(title || action) && (
        <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1.5 }} gap={1}>
          {title && <Typography variant="h3">{title}</Typography>}
          {action}
        </Stack>
      )}
      {children}
    </Paper>
  );
}

/** Verso decorado da carta (usado quando a definição já foi enviada). */
export function CardBack({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        borderRadius: 4,
        border: `2px solid ${colors.primary}`,
        backgroundImage: `url(${cardBack})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundColor: 'rgba(255,255,255,0.78)',
        backgroundBlendMode: 'lighten',
        p: 3,
        textAlign: 'center',
      }}
    >
      {children}
    </Box>
  );
}

export function WordBanner({ word, placeholder }: { word: string; placeholder: string }) {
  const room = useOptionalRoom();
  const label = termsFor(room?.state.settings.deck ?? 'app').banner;
  const long = word.length > 40;
  return (
    <Box
      sx={{
        textAlign: 'center',
        py: 1.5,
        px: 2,
        borderRadius: 3,
        background: word ? colors.yellow : colors.block,
      }}
    >
      <Typography variant="overline" component="div" sx={{ color: 'text.secondary', lineHeight: 1.4 }}>
        {label}
      </Typography>
      <Typography
        data-testid="word"
        sx={{
          fontWeight: 700,
          fontSize: word ? (long ? '1.3rem' : '2rem') : '1.2rem',
          lineHeight: 1.2,
          wordBreak: 'break-word',
          color: word ? colors.ink : 'text.secondary',
        }}
      >
        {word || placeholder}
      </Typography>
    </Box>
  );
}

export function ScoreStepper({
  value,
  onChange,
  label,
}: {
  value: number;
  onChange: (value: number) => void;
  label: string;
}) {
  return (
    <Stack direction="row" alignItems="center" gap={0.5}>
      <IconButton
        aria-label={`Diminuir pontos de ${label}`}
        onClick={() => onChange(value - 1)}
        sx={{ border: `1px solid ${colors.primaryWeak}`, width: 44, height: 44 }}
      >
        <RemoveIcon />
      </IconButton>
      <Typography
        aria-live="polite"
        aria-label={`${label}: ${value} pontos`}
        sx={{ minWidth: 40, textAlign: 'center', fontWeight: 700, fontSize: '1.5rem' }}
      >
        {value}
      </Typography>
      <IconButton
        aria-label={`Aumentar pontos de ${label}`}
        onClick={() => onChange(value + 1)}
        sx={{ border: `1px solid ${colors.primaryWeak}`, width: 44, height: 44, bgcolor: colors.block }}
      >
        <AddIcon />
      </IconButton>
    </Stack>
  );
}
