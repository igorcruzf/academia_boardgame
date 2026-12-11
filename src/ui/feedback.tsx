import { createContext, ReactNode, useCallback, useContext, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Snackbar,
} from '@mui/material';

type Severity = 'success' | 'info' | 'warning' | 'error';

export interface ConfirmOptions {
  title: string;
  message?: ReactNode;
  confirmText?: string;
  cancelText?: string;
  destructive?: boolean;
}

interface FeedbackApi {
  toast(message: string, severity?: Severity): void;
  confirm(options: ConfirmOptions): Promise<boolean>;
}

const FeedbackContext = createContext<FeedbackApi | null>(null);

export function useFeedback(): FeedbackApi {
  const ctx = useContext(FeedbackContext);
  if (!ctx) throw new Error('FeedbackProvider ausente');
  return ctx;
}

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toastState, setToastState] = useState<{ key: number; message: string; severity: Severity } | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<(value: boolean) => void>();

  const toast = useCallback((message: string, severity: Severity = 'success') => {
    setToastState({ key: Date.now(), message, severity });
  }, []);

  const confirm = useCallback((options: ConfirmOptions) => {
    resolver.current?.(false);
    setConfirmState(options);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const closeConfirm = (value: boolean) => {
    resolver.current?.(value);
    resolver.current = undefined;
    setConfirmState(null);
  };

  const api = useMemo(() => ({ toast, confirm }), [toast, confirm]);

  return (
    <FeedbackContext.Provider value={api}>
      {children}
      <Snackbar
        key={toastState?.key}
        open={!!toastState}
        autoHideDuration={3500}
        onClose={(_, reason) => reason !== 'clickaway' && setToastState(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
        sx={{ top: { xs: 'calc(env(safe-area-inset-top) + 8px)' } }}
      >
        <Alert
          variant="filled"
          severity={toastState?.severity ?? 'success'}
          onClose={() => setToastState(null)}
          sx={{ width: '100%', fontSize: '1.05rem' }}
        >
          {toastState?.message}
        </Alert>
      </Snackbar>
      <Dialog open={!!confirmState} onClose={() => closeConfirm(false)} aria-labelledby="confirm-title">
        <DialogTitle id="confirm-title" sx={{ fontWeight: 700 }}>
          {confirmState?.title}
        </DialogTitle>
        {confirmState?.message && (
          <DialogContent>
            {typeof confirmState.message === 'string' ? (
              <DialogContentText sx={{ color: 'text.primary' }}>{confirmState.message}</DialogContentText>
            ) : (
              confirmState.message
            )}
          </DialogContent>
        )}
        <DialogActions sx={{ px: 3, pb: 2, gap: 1 }}>
          <Button onClick={() => closeConfirm(false)}>{confirmState?.cancelText ?? 'Cancelar'}</Button>
          <Button
            variant="contained"
            color={confirmState?.destructive ? 'error' : 'primary'}
            onClick={() => closeConfirm(true)}
            autoFocus
          >
            {confirmState?.confirmText ?? 'Confirmar'}
          </Button>
        </DialogActions>
      </Dialog>
    </FeedbackContext.Provider>
  );
}
