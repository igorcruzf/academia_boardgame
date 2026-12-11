/**
 * As mensagens trafegam por brokers MQTT públicos, então são cifradas com uma chave
 * derivada do código da sala (AES-GCM). Quem não sabe o código não lê nem injeta eventos,
 * e o tópico é um hash — o código da sala nunca aparece em claro.
 */
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function cryptoAvailable(): boolean {
  return typeof crypto !== 'undefined' && !!crypto.subtle;
}

export async function topicFor(code: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode('academia-topic:' + code));
  return 'academia-bg/v2/' + toHex(digest).slice(0, 32);
}

export async function deriveKey(code: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', encoder.encode(code), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: encoder.encode('academia-boardgame-v2'), iterations: 50_000, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function seal(key: CryptoKey, data: unknown): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(JSON.stringify(data)));
  const out = new Uint8Array(12 + cipher.byteLength);
  out.set(iv, 0);
  out.set(new Uint8Array(cipher), 12);
  return out;
}

export async function open(key: CryptoKey, bytes: Uint8Array): Promise<unknown | undefined> {
  if (bytes.byteLength < 13) return undefined;
  try {
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes.slice(0, 12) },
      key,
      bytes.slice(12),
    );
    return JSON.parse(decoder.decode(plain));
  } catch {
    return undefined;
  }
}
