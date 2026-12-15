import React from 'react';
import ReactDOM from 'react-dom/client';
import { CssBaseline, ThemeProvider } from '@mui/material';
import { HashRouter } from 'react-router-dom';
import App from './App';
import { theme } from './theme';
import { FeedbackProvider } from './ui/feedback';
import { arriveWithTable } from './room/mesa';

arriveWithTable();

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <FeedbackProvider>
        <HashRouter>
          <App />
        </HashRouter>
      </FeedbackProvider>
    </ThemeProvider>
  </React.StrictMode>,
);

// Funciona offline depois da primeira visita (só no build de produção).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined);
  });
}
