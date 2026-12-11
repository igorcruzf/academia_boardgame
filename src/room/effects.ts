import { useEffect, useRef, useState } from 'react';
import { CORRECT_KEY, RoomState } from '../game/types';
import { useFeedback } from '../ui/feedback';
import { useRoom } from './RoomContext';

/** Mantém a tela ligada durante a partida (onde o navegador suporta). */
export function useWakeLock() {
  useEffect(() => {
    if (!('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    let cancelled = false;
    const request = async () => {
      try {
        if (document.visibilityState === 'visible' && !cancelled) {
          lock = await navigator.wakeLock.request('screen');
        }
      } catch {
        /* sem permissão / bateria fraca: tudo bem */
      }
    };
    void request();
    document.addEventListener('visibilitychange', request);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', request);
      void lock?.release().catch(() => undefined);
    };
  }, []);
}

function buzz() {
  try {
    navigator.vibrate?.(120);
  } catch {
    /* ignore */
  }
}

/** Avisa sobre o que outras pessoas fizeram na sala. */
export function useRoomNotifications() {
  const { state, playerId, name } = useRoom();
  const { toast } = useFeedback();
  const prev = useRef<RoomState>();

  useEffect(() => {
    const before = prev.current;
    prev.current = state;
    if (!before) return;
    const cur = state.current;
    const old = before.current;

    if (state.game !== before.game) {
      toast('Nova partida! Placar zerado.', 'info');
      return;
    }
    if (cur.number !== old.number) {
      const last = state.rounds[state.rounds.length - 1];
      if (last && last.moderatorId !== playerId) {
        const mine = last.scores[playerId] ?? 0;
        toast(
          last.annulled
            ? `Rodada ${last.number} anulada (mais de um acertou a definição) — você fez ${mine} ${mine === 1 ? 'ponto' : 'pontos'}.`
            : `Rodada ${last.number} encerrada — você fez ${mine} ${mine === 1 ? 'ponto' : 'pontos'}.`,
          'info',
        );
        buzz();
      }
      return;
    }
    if (cur.moderatorId !== old.moderatorId && cur.moderatorId && cur.moderatorId !== playerId) {
      toast(`${name(cur.moderatorId)} está moderando a rodada ${cur.number}.`, 'info');
    }
    if (cur.moderatorId !== playerId) {
      if (cur.word && cur.word !== old.word) {
        toast(`Palavra da rodada: ${cur.word}`, 'info');
        buzz();
      } else if (cur.phase === 'reading' && old.phase === 'writing') {
        toast(
          state.settings.showTexts
            ? 'Hora da leitura! Toque na definição que você acha verdadeira.'
            : 'Hora da leitura! Ouça as definições e vote pela letra.',
          'info',
        );
        buzz();
      } else if (cur.phase === 'revealed' && old.phase !== 'revealed') {
        const myVote = cur.votes[playerId];
        toast(
          myVote === undefined
            ? 'Resultado revelado!'
            : myVote === CORRECT_KEY
              ? 'Você acertou a verdadeira! 🎉'
              : 'Resultado revelado — não foi dessa vez.',
          'info',
        );
        buzz();
      }
    }
  }, [state, playerId, name, toast]);
}

/** true enquanto um campo de texto está em foco (teclado aberto no celular). */
export function useTyping() {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const isField = (el: EventTarget | null) =>
      el instanceof HTMLElement && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'text'));
    const onIn = (e: FocusEvent) => isField(e.target) && setTyping(true);
    const onOut = () => setTyping(false);
    document.addEventListener('focusin', onIn);
    document.addEventListener('focusout', onOut);
    return () => {
      document.removeEventListener('focusin', onIn);
      document.removeEventListener('focusout', onOut);
    };
  }, []);
  // Só faz sentido em tela de toque (no desktop o teclado não cobre nada).
  return typing && window.matchMedia('(pointer: coarse)').matches;
}
