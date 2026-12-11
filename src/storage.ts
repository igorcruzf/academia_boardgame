import { GameEvent } from './game/types';
import { isValidEvent } from './game/validate';

const PREFIX = 'academia:v2:';
const SESSION_KEY = PREFIX + 'session';
const NAME_KEY = PREFIX + 'name';
const ROOMS_KEY = PREFIX + 'rooms';
const MAX_ROOMS = 5;

export interface Session {
  code: string;
  playerId: string;
  name: string;
}

function read<T>(key: string): T | undefined {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    return undefined;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Armazenamento cheio ou bloqueado (aba anônima): o jogo continua em memória.
  }
}

export const storage = {
  getSession: () => read<Session>(SESSION_KEY),
  setSession: (s: Session) => write(SESSION_KEY, s),
  clearSession: () => localStorage.removeItem(SESSION_KEY),

  getLastName: () => read<string>(NAME_KEY) ?? '',
  setLastName: (name: string) => write(NAME_KEY, name),

  loadEvents(code: string): GameEvent[] {
    const events = read<unknown[]>(PREFIX + 'events:' + code);
    return Array.isArray(events) ? events.filter(isValidEvent) : [];
  },

  saveEvents(code: string, events: GameEvent[]) {
    write(PREFIX + 'events:' + code, events);
    // Mantém só as salas mais recentes para não acumular lixo.
    const rooms = [code, ...(read<string[]>(ROOMS_KEY) ?? []).filter((c) => c !== code)];
    for (const old of rooms.slice(MAX_ROOMS)) localStorage.removeItem(PREFIX + 'events:' + old);
    write(ROOMS_KEY, rooms.slice(0, MAX_ROOMS));
  },
};
