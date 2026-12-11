export function roomLink(code: string): string {
  return `${window.location.origin}${window.location.pathname}#/sala/${code}`;
}

/** Usa o compartilhamento nativo do celular; no desktop copia o link. */
export async function shareRoom(code: string): Promise<'shared' | 'copied' | 'cancelled'> {
  const url = roomLink(code);
  const text = `Vem jogar Academia! Sala ${code}`;
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Academia', text, url });
      return 'shared';
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    await navigator.clipboard.writeText(`${text}: ${url}`);
  } catch {
    window.prompt('Copie o link da sala:', url);
  }
  return 'copied';
}
