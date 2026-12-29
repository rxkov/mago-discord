import { getCredits, createScan, getScan, getReport, formatMagoError } from './mago.js';
import { editOriginalResponse } from './discord-api.js';
import { config } from './config.js';
import type { DiscordInteraction, DiscordOption } from './types.js';

function opt(options: DiscordOption[] | undefined, name: string): DiscordOption | undefined {
  return options?.find((o) => o.name === name);
}
function optStr(options: DiscordOption[] | undefined, ...names: string[]): string | undefined {
  for (const name of names) {
    const v = opt(options, name)?.value;
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return undefined;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const reportUrl = (orderId: string) => `https://mago.team/report/${orderId}/`;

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
      const target = optStr(opts, 'alvo', 'target');
      if (!target) return immediate('Uso: `/scan alvo:mago.team`');
      runScan(interaction, target).catch(async (err) => {
        await editOriginalResponse(config.discordAppId, interaction.token, `⚠️ ${formatMagoError(err)}`).catch(() => {});
      });
      return deferred();
    }

    return immediate(`Usa: \`/scan alvo:mago.team\``);
  } catch (err) {
    return immediate(`⚠️ ${formatMagoError(err)}`);
  }
}

async function runScan(interaction: DiscordInteraction, target: string) {
  const appId = config.discordAppId;
  const token = interaction.token;
  const edit = (msg: string) => editOriginalResponse(appId, token, msg);

  await edit(`🔎 Scan em \`${target}\` iniciando...`);

  const scan = await createScan(target, { passiveOnly: true, ai: false });
  const orderId = scan.order_id;
  await edit(`🔎 Scan em \`${target}\` rodando...\nhttps://mago.team/report/${orderId}/`);

  const started = Date.now();
  const timeoutMs = 10 * 60 * 1000;
  let last = '';

  while (Date.now() - started < timeoutMs) {
    await sleep(5000);
    let s;
    try { s = await getScan(orderId); } catch { continue; }

    const status = String(s.status || '').toLowerCase();
    const p = s.progress;
    const prog = p && p.total ? ` (${p.done ?? 0}/${p.total} módulos)` : '';

    if (status !== last) {
      last = status;
      if (!['done', 'completed', 'failed', 'error'].includes(status)) {
        await edit(`⏳ \`${target}\` — ${status}${prog}\n${reportUrl(orderId)}`);
      }
    }

    if (status === 'done' || status === 'completed') {
      const report = await getReport(orderId).catch(() => null);
      await edit(formatDone(target, orderId, report));
      return;
    }
    if (status === 'failed' || status === 'error') {
      await edit(`❌ Scan \`${target}\` falhou.\n${reportUrl(orderId)}`);
      return;
    }
  }

  await edit(`⏱️ \`${target}\` ainda rodando. Acompanha:\n${reportUrl(orderId)}`);
}

function formatDone(target: string, orderId: string, report: unknown): string {
  const lines: string[] = [`✅ \`${target}\` — scan concluído`];
  if (report && typeof report === 'object') {
    const r = report as any;
    const findings = r.findings_count ?? r.summary?.findings_count ?? (Array.isArray(r.findings) ? r.findings.length : undefined);
    const risk = r.risk_score ?? r.summary?.risk_score ?? r.score;
    const grade = r.grade ?? r.summary?.grade;
    const meta: string[] = [];
    if (grade !== undefined) meta.push(`grade ${grade}`);
    if (risk !== undefined) meta.push(`risco ${risk}`);
    if (findings !== undefined) meta.push(`${findings} achados`);
    if (meta.length) lines.push(meta.join(' · '));

    const items = Array.isArray(r.findings) ? r.findings : [];
    for (const f of items.slice(0, 6)) {
      const sev = f?.severity ? `[${String(f.severity).toUpperCase()}] ` : '';
      const title = f?.title || f?.name || f?.type || f?.category || 'achado';
      lines.push(`- ${sev}${title}`);
    }
    if (items.length > 6) lines.push(`- +${items.length - 6} mais`);
  }
  lines.push(reportUrl(orderId));
  return lines.join('\n');
}
