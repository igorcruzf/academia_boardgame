import { createTheme } from '@mui/material/styles';

export const colors = {
  yellow: '#fbe69b',
  primaryStrong: '#071BCF',
  primary: '#4554DB',
  primaryWeak: '#AAB2FF',
  paper: '#FFFFFF',
  block: '#e9eaf5',
  ink: '#111111',
};

export const fonts = {
  title: '"Jacques Francois Shadow", Georgia, serif',
  body: '"Josefin Slab", Georgia, serif',
};

export const theme = createTheme({
  palette: {
    primary: { main: colors.primary, dark: colors.primaryStrong, light: colors.primaryWeak },
    secondary: { main: colors.yellow, contrastText: colors.ink },
    background: { default: '#f6f7ff', paper: colors.paper },
    text: { primary: colors.ink },
  },
  shape: { borderRadius: 12 },
  typography: {
    fontFamily: fonts.body,
    fontSize: 16,
    body1: { fontSize: '1.15rem', lineHeight: 1.45 },
    body2: { fontSize: '1rem' },
    button: { textTransform: 'none', fontWeight: 700, fontSize: '1.15rem' },
    h1: { fontFamily: fonts.title, color: colors.primaryStrong, fontSize: '2.8rem' },
    h2: { fontFamily: fonts.body, fontWeight: 700, fontSize: '1.6rem' },
    h3: { fontFamily: fonts.body, fontWeight: 700, fontSize: '1.3rem' },
    overline: { fontWeight: 700, letterSpacing: '0.12em', fontSize: '0.85rem' },
  },
  components: {
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: { minHeight: 48, borderRadius: 12, paddingInline: 20 },
        sizeLarge: { minHeight: 56, fontSize: '1.25rem' },
      },
    },
    MuiTextField: { defaultProps: { fullWidth: true } },
    MuiPaper: { styleOverrides: { rounded: { borderRadius: 16 } } },
    MuiDialog: { styleOverrides: { paper: { margin: 16, width: 'calc(100% - 32px)' } } },
    MuiCssBaseline: {
      styleOverrides: {
        body: { WebkitTapHighlightColor: 'transparent', overscrollBehaviorY: 'none' },
      },
    },
  },
});
