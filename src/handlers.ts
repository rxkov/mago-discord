import { getCredits, createScan, getScan, getReport, formatMagoError } from './mago.js';
import { editOriginalResponse, postFollowup } from './discord-api.js';
import { config } from './config.js';
import type { DiscordInteraction, DiscordOption } from './types.js';

function optStr(options: DiscordOption[] | undefined, ...names: string[]): string | undefined {
  for (const name of names) {
    const v = options?.find((o) => o.name === name)?.value;
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  const first = options?.find((o) => typeof o.value === 'string');
  return typeof first?.value === 'string' ? first.value.trim() : undefined;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function immediate(content: string) {
  return { type: 4, data: { content: content.slice(0, 1900) } };
}
function deferred() {
  return { type: 5 };
}

export async function handleCommand(interaction: DiscordInteraction): Promise<object> {
  const name = interaction.data?.name;
  const opts = interaction.data?.options;

  try {
    if (name === 'ping') {
      const credits = await getCredits();
      return immediate(`pong 🧙 MAGO online. créditos: ${credits.total}`);
    }

    if (name === 'scan') {
      const target = optStr(opts, 'target', 'alvo');
      if (!target) return immediate('Uso: `/scan mago.team`');
      runScan(interaction, target).catch(async (err) => {
        await editOriginalResponse(config.discordAppId, interaction.token, `⚠️ ${formatMagoError(err)}`).catch(() => {});
      });
      return deferred();
    }

    return immediate('Usa: `/scan mago.team`');
  } catch (err) {
    return immediate(`⚠️ ${formatMagoError(err)}`);
  }
}

const STATUS_PT: Record<string, string> = {
  pending: 'na fila',
  queued: 'na fila',
  created: 'criado',
  running: 'executando',
  processing: 'processando',
  building: 'gerando relatório',
  building_report: 'gerando relatório',
  reporting: 'gerando relatório',
  done: 'concluído',
  completed: 'concluído',
  failed: 'falhou',
  error: 'falhou',
};

function statusPt(status: string): string {
  return STATUS_PT[status.toLowerCase()] || status.toLowerCase();
}

function elapsedSec(started: number): number {
  return Math.max(0, Math.floor((Date.now() - started) / 1000));
}

function fmtElapsed(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m${s.toString().padStart(2, '0')}s`;
}

function progressLine(target: string, status: string, progress: any, started: number): string {
  const st = statusPt(status);
  const done = Number(progress?.done ?? 0);
  const total = Number(progress?.total ?? 0);
  const running = Number(progress?.running ?? 0);
  const parts: string[] = [];
  if (total > 0) {
    parts.push(`${done}/${total} módulos concluídos`);
    if (running > 0) parts.push(`${running} em andamento`);
  }
  parts.push(fmtElapsed(elapsedSec(started)));
  const detail = parts.length ? ` (${parts.join(' · ')})` : '';
  const icon = st === 'gerando relatório' ? '🧾' : st === 'na fila' ? '🕒' : '⚙️';
  return `${icon} \`${target}\` — ${st}${detail}`;
}

async function runScan(interaction: DiscordInteraction, target: string) {
  const appId = config.discordAppId;
  const token = interaction.token;
  const edit = (msg: string) => editOriginalResponse(appId, token, msg);

  const started = Date.now();
  await edit(`🔎 \`${target}\` — criando scan...`);

  const scan = await createScan(target, { passiveOnly: true, ai: false });
  const orderId = scan.order_id;
  await edit(`🕒 \`${target}\` — scan criado, aguardando início...`);

  let lastKey = '';
  while (Date.now() - started < 10 * 60 * 1000) {
    await sleep(4000);
    let s;
    try {
      s = await getScan(orderId);
    } catch {
      continue;
    }

    const status = String(s.status || 'running').toLowerCase();
    const p = s.progress || {};
    const key = `${status}|${p.done ?? ''}|${p.total ?? ''}|${p.running ?? ''}`;
    if (key !== lastKey) {
      lastKey = key;
      if (!['done', 'completed', 'failed', 'error'].includes(status)) {
        await edit(progressLine(target, status, p, started));
      }
    }

    if (status === 'done' || status === 'completed') {
      await edit(`🧾 \`${target}\` — gerando relatório...`);
      const report = await getReport(orderId).catch(() => null);
      await sendReport(appId, token, target, report, started);
      return;
    }
    if (status === 'failed' || status === 'error') {
      await edit(`❌ \`${target}\` — scan falhou (${fmtElapsed(elapsedSec(started))}).`);
      return;
    }
  }
  await edit(`⏱️ \`${target}\` — ainda em execução após ${fmtElapsed(elapsedSec(started))}. Tente novamente em instantes.`);
}

async function sendReport(appId: string, token: string, target: string, report: unknown, started: number) {
  const chunks = formatReport(target, report, started);
  if (chunks.length === 0) {
    await editOriginalResponse(appId, token, `✅ \`${target}\` — scan concluído.`);
    return;
  }
  await editOriginalResponse(appId, token, chunks[0]);
  for (const chunk of chunks.slice(1)) {
    await postFollowup(appId, token, chunk).catch(() => {});
  }
}

const SEV_PT: Record<string, string> = {
  critical: 'CRÍTICO',
  high: 'ALTO',
  medium: 'MÉDIO',
  low: 'BAIXO',
  info: 'INFO',
  informational: 'INFO',
};

function sevPt(sev: unknown): string {
  const k = String(sev || '').toLowerCase();
  return SEV_PT[k] || (k ? k.toUpperCase() : '');
}

function formatReport(target: string, report: unknown, started: number): string[] {
  if (!report || typeof report !== 'object') {
    return [`✅ \`${target}\` — scan concluído (${fmtElapsed(elapsedSec(started))}), mas o relatório não ficou disponível.`];
  }
  const r = report as any;
  const lines: string[] = [`✅ **${target}** — scan concluído em ${fmtElapsed(elapsedSec(started))}`];

  const findings = Array.isArray(r.findings) ? r.findings : [];
  const risk = r.score?.numeric ?? r.risk_score ?? r.summary?.risk_score;
  const grade = r.score?.grade ?? r.grade ?? r.summary?.grade;
  const count = r.executive_summary?.key_findings_count ?? r.findings_count ?? r.summary?.findings_count ?? findings.length;

  const meta: string[] = [];
  if (grade !== undefined && grade !== null && grade !== '') meta.push(`nota ${grade}`);
  if (risk !== undefined && risk !== null && risk !== '') meta.push(`risco ${risk}/100`);
  if (count !== undefined && count !== null) meta.push(`${count} achados`);
  if (meta.length) lines.push(meta.join(' · '));

  const exec = pickExecText(r);
  if (exec) {
    lines.push('', exec);
  }

  if (findings.length) {
    lines.push('', '**Achados**');
    for (const f of findings.slice(0, 15)) {
      const sev = sevPt(f?.severity);
      const title = String(f?.title || f?.name || f?.type || 'Achado').trim();
      const desc = pickDesc(f);
      const prefix = sev ? `[${sev}] ` : '';
      lines.push(`- ${prefix}${title}${desc ? ` — ${desc}` : ''}`);
    }
    if (findings.length > 15) lines.push(`- ... e mais ${findings.length - 15} achados`);
  } else {
    lines.push('', 'Nenhum achado relevante.');
  }

  return chunkLines(lines, 1800);
}

function pickExecText(r: any): string {
  const candidates = [r?.executive_summary?.text, r?.summary?.text, r?.executive_summary, r?.summary];
  for (const c of candidates) {
    if (typeof c === 'string') {
      const t = c.replace(/\s+/g, ' ').trim();
      if (t && t.length <= 500) return t;
      if (t) return t.slice(0, 497) + '...';
    }
  }
  return '';
}

function pickDesc(f: any): string {
  const raw = String(f?.description || f?.summary || f?.detail || '').replace(/\s+/g, ' ').trim();
  if (!raw) return '';
  const max = 160;
  return raw.length > max ? raw.slice(0, max - 1) + '…' : raw;
}

function chunkLines(lines: string[], max: number): string[] {
  const chunks: string[] = [];
  let cur = '';
  for (const line of lines) {
    const add = (cur ? '\n' : '') + line;
    if ((cur + add).length > max) {
      if (cur) chunks.push(cur);
      cur = line.slice(0, max);
    } else {
      cur += add;
    }
  }
  if (cur) chunks.push(cur);
  return chunks.length ? chunks : [''];
}
