import { VISTA_THEMES } from '../modules/registry.ts';
import type { ThemeId } from '../types/clinic.ts';

let memoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export function applyVistaTheme(theme: ThemeId, glassOpacity = 78): void {
  const root = document.documentElement;
  for (const t of VISTA_THEMES) {
    root.classList.remove(`theme-${t.id}`);
  }
  root.classList.remove('dark');

  const meta = VISTA_THEMES.find((t) => t.id === theme) || VISTA_THEMES[0];
  root.classList.add(`theme-${meta.id}`);
  if (meta.isDark) {
    root.classList.add('dark');
  }

  // Keep surfaces crisp and high-contrast (avoid muddy transparency / slow software blur)
  const alpha = Math.max(0.95, Math.min(1, glassOpacity / 100));
  root.style.setProperty('--aero-glass-bg', `rgba(${meta.glassRgb}, ${alpha})`);
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }

  const res = await fetch(url, { ...options, headers });
  if (!res.ok) {
    let message = `Permintaan gagal (${res.status})`;
    try {
      const err = (await res.json()) as { error?: string };
      if (err.error) message = err.error;
    } catch {
      // ignore non-json error
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}
