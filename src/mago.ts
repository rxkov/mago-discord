import { config } from './config.js';
import type { MagoCredits, MagoQuote, MagoScanAccepted, MagoScanStatus } from './types.js';

class MagoError extends Error {
  status: number;
  body: unknown;
  constructor(status: number, body: unknown) {
    super(`MAGO API ${status}`);
    this.status = status;
    this.body = body;
  }
}

async function mago<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${config.magoApiBase}${path}`, {
    ...init,
    headers: {
      'X-API-Key': config.magoApiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  let body: unknown = text;
  try { body = text ? JSON.parse(text) : null; } catch { /* keep text */ }
  if (!res.ok) throw new MagoError(res.status, body);
  return body as T;
}

export async function getCredits(): Promise<MagoCredits> {
  return mago<MagoCredits>('/api/v1/credits');
}

export async function createQuote(target: string, opts: { passiveOnly?: boolean; ai?: boolean } = {}): Promise<MagoQuote> {
  return mago<MagoQuote>('/api/v1/quote', {
    method: 'POST',
    body: JSON.stringify({
      target,
      authorization_confirmed: true,
      passive_only: opts.passiveOnly ?? true,
      ai: opts.ai ?? false,
    }),
  });
}

export async function createScan(target: string, opts: { passiveOnly?: boolean; ai?: boolean } = {}): Promise<MagoScanAccepted> {
  return mago<MagoScanAccepted>('/api/v1/scans', {
    method: 'POST',
    body: JSON.stringify({
      target,
      authorization_confirmed: true,
      passive_only: opts.passiveOnly ?? true,
      ai: opts.ai ?? false,
    }),
  });
}

export async function getScan(orderId: string): Promise<MagoScanStatus> {
  return mago<MagoScanStatus>(`/api/v1/scans/${encodeURIComponent(orderId)}`);
}

export async function getReport(orderId: string): Promise<unknown> {
  return mago<unknown>(`/api/v1/reports/${encodeURIComponent(orderId)}`);
}

export function formatMagoError(err: unknown): string {
  if (err instanceof MagoError) {
    const b = err.body as any;
    const detail = typeof b === 'string' ? b : b?.detail?.message || b?.detail || b?.message || JSON.stringify(b);
    if (err.status === 401) return 'MAGO auth failed (check MAGO_API_KEY / plan).';
    if (err.status === 402) return `Insufficient credits: ${detail}`;
    if (err.status === 403) return `Forbidden (Detective+ API key required): ${detail}`;
    return `MAGO error ${err.status}: ${detail}`;
  }
  return err instanceof Error ? err.message : String(err);
}
