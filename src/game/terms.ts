import { RoomSettings } from './types';

/**
 * Textos que mudam conforme a origem das cartas. Com cartas físicas / modo livre a sala também
 * serve para outros jogos de blefe (ex.: perguntas difíceis), então os termos ficam genéricos.
 */
export interface Terms {
  banner: string;
  wordField: string;
  correctPlaceholder: string;
  bluffPlaceholder: string;
}

export function termsFor(deck: RoomSettings['deck']): Terms {
  return deck === 'board'
    ? {
        banner: 'Palavra / pergunta da rodada',
        wordField: 'Palavra ou pergunta (da carta, do dicionário…)',
        correctPlaceholder: 'A definição ou resposta certa',
        bluffPlaceholder: 'Invente uma definição ou resposta convincente…',
      }
    : {
        banner: 'Palavra da rodada',
        wordField: 'Palavra',
        correctPlaceholder: 'Copie a definição do dicionário',
        bluffPlaceholder: 'Invente uma definição convincente…',
      };
}
