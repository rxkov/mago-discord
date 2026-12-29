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

async function runScan(interaction: DiscordInteraction, target: string) {
  const appId = config.discordAppId;
  const token = interaction.token;
  const edit = (msg: string) => editOriginalResponse(appId, token, msg);

  await edit(`🔎 \`${target}\` — iniciando scan...`);
  const scan = await createScan(target, { passiveOnly: true, ai: false });
  const orderId = scan.order_id;
  await edit(`🔎 \`${target}\` — rodando...`);

  const started = Date.now();
  let last = '';
  while (Date.now() - started < 10 * 60 * 1000) {
    await sleep(5000);
    let s;
    try { s = await getScan(orderId); } catch { continue; }
    const status = String(s.status || '').toLowerCase();
    const p = s.progress;
    const prog = p && p.total ? ` (${p.done ?? 0}/${p.total})` : '';

    if (status !== last) {
      last = status;
      if (!['done', 'completed', 'failed', 'error'].includes(status)) {
        await edit(`⏳ \`${target}\` — ${status}${prog}`);
      }
    }
    if (status === 'done' || status === 'completed') {
      const report = await getReport(orderId).catch(() => null);
      await sendReport(appId, token, target, report);
      return;
    }
    if (status === 'failed' || status === 'error') {
      await edit(`❌ \`${target}\` — scan falhou.`);
      return;
    }
  }
  await edit(`⏱️ \`${target}\` — ainda rodando, tenta de novo em alguns minutos.`);
}

async function sendReport(appId: string, token: string, target: string, report: unknown) {
  const chunks = formatReport(target, report);
  if (chunks.length === 0) {
    await editOriginalResponse(appId, token, `✅ \`${target}\` — scan concluído (sem dados de relatório).`);
    return;
  }
  await editOriginalResponse(appId, token, chunks[0]);
  for (const chunk of chunks.slice(1)) {
    await postFollowup(appId, token, chunk).catch(() => {});
  }
}

function formatReport(target: string, report: unknown): string[] {
  if (!report || typeof report !== 'object') {
    return [`✅ \`${target}\` — scan concluído (relatório indisponível).`];
  }
  const r = report as any;
  const lines: string[] = [`✅ **${target}** — scan concluído`];

  const findings = Array.isArray(r.findings) ? r.findings : [];
  const risk = r.score?.numeric ?? r.risk_score ?? r.summary?.risk_score ?? r.score;
  const grade = r.score?.grade ?? r.grade ?? r.summary?.grade;
  const tier = r.score?.tier ?? r.tier;
  const count = r.executive_summary?.key_findings_count ?? r.findings_count ?? r.summary?.findings_count ?? findings.length;

  const meta: string[] = [];
  if (grade !== undefined) meta.push(`grade ${grade}`);
  if (risk !== undefined) meta.push(`risco ${risk}${typeof risk === 'number' ? '/100' : ''}`);
  if (tier !== undefined) meta.push(`tier ${tier}`);
  if (count !== undefined) meta.push(`${count} achados`);
  if (meta.length) lines.push(meta.join(' · '));

  const exec = r.executive_summary?.text || r.summary?.text || r.executive_summary || r.summary;
  if (typeof exec === 'string' && exec.trim() && exec.length < 800) {
    lines.push('', exec.trim());
  }

  if (findings.length) {
    lines.push('', '**Achados:**');
    for (const f of findings.slice(0, 20)) {
      const sev = f?.severity ? `[${String(f.severity).toUpperCase()}] ` : '';
      const title = f?.title || f?.name || f?.type || 'achado';
      const desc = pickDesc(f);
      lines.push(`- ${sev}${title}${desc ? ` — ${desc}` : ''}`);
    }
    if (findings.length > 20) lines.push(`- +${findings.length - 20} mais`);
  } else {
    lines.push('', 'Nenhum achado reportado.');
  }

  return chunkLines(lines, 1800);
}

function pickDesc(f: any): string {
  const raw = String(f?.description || f?.summary || f?.detail || '').replace(/\s+/g, ' ').trim();
  if (!raw) return '';
  const max = 140;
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
