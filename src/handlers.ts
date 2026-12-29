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
function immediate(content: string) { return { type: 4, data: { content: content.slice(0, 1900) } }; }
function deferred() { return { type: 5 }; }

export async function handleCommand(interaction: DiscordInteraction): Promise<object> {
  const name = interaction.data?.name;
  const opts = interaction.data?.options;
  try {
    if (name === 'ping') {
      const credits = await getCredits();
      return immediate(`MAGO online. Credits: ${credits.total}`);
    }
    if (name === 'scan') {
      const target = optStr(opts, 'target', 'alvo');
      if (!target) return immediate('Usage: `/scan mago.team`');
      runScan(interaction, target).catch(async (err) => {
        await editOriginalResponse(config.discordAppId, interaction.token, `Error: ${formatMagoError(err)}`).catch(() => {});
      });
      return deferred();
    }
    return immediate('Usage: `/scan mago.team`');
  } catch (err) {
    return immediate(`Error: ${formatMagoError(err)}`);
  }
}

const STATUS: Record<string, string> = {
  pending: 'queued', queued: 'queued', created: 'created',
  running: 'running', processing: 'processing',
  building: 'building report', building_report: 'building report', reporting: 'building report',
  done: 'done', completed: 'done', failed: 'failed', error: 'failed',
};
const statusLabel = (s: string) => STATUS[s.toLowerCase()] || s.toLowerCase();
const elapsed = (started: number) => {
  const sec = Math.max(0, Math.floor((Date.now() - started) / 1000));
  if (sec < 60) return `${sec}s`;
  return `${Math.floor(sec / 60)}m${String(sec % 60).padStart(2, '0')}s`;
};

function requesterLabel(interaction: DiscordInteraction): string {
  const u = (interaction.member as any)?.user || (interaction as any).user;
  const name = u?.global_name || u?.username || 'unknown';
  const id = u?.id || 'unknown';
  return `${name} (discord_id:${id})`;
}

function progressLine(target: string, status: string, progress: any, started: number, who: string): string {
  const st = statusLabel(status);
  const done = Number(progress?.done ?? 0);
  const total = Number(progress?.total ?? 0);
  const running = Number(progress?.running ?? 0);
  const err = Number((progress as any)?.error ?? 0);
  const parts: string[] = [];
  if (total > 0) { parts.push(`${done}/${total} modules`); if (running > 0) parts.push(`${running} running`); if (err > 0) parts.push(`${err} errors`); }
  parts.push(elapsed(started));
  const icon = st === 'building report' ? '🧾' : st === 'queued' ? '🕒' : '⚙️';
  return `${icon} \`${target}\` — ${st} (${parts.join(' · ')})\nRequested by: ${who}`;
}

async function runScan(interaction: DiscordInteraction, target: string) {
  const appId = config.discordAppId;
  const token = interaction.token;
  const edit = (msg: string) => editOriginalResponse(appId, token, msg);
  const who = requesterLabel(interaction);
  const started = Date.now();

  await edit(`🔎 \`${target}\` — starting scan\nRequested by: ${who}`);
  const scan = await createScan(target, { passiveOnly: false, ai: false });
  await edit(`🕒 \`${target}\` — queued\nRequested by: ${who}`);

  let lastKey = '';
  while (Date.now() - started < 15 * 60 * 1000) {
    await sleep(4000);
    let s;
    try { s = await getScan(scan.order_id); } catch { continue; }
    const status = String(s.status || 'running').toLowerCase();
    const p = s.progress || {};
    const key = `${status}|${(p as any).done ?? ''}|${(p as any).total ?? ''}|${(p as any).running ?? ''}|${(p as any).error ?? ''}`;
    if (key !== lastKey) {
      lastKey = key;
      if (!['done', 'completed', 'failed', 'error'].includes(status)) {
        await edit(progressLine(target, status, p, started, who));
      }
    }
    if (status === 'done' || status === 'completed') {
      await edit(`🧾 \`${target}\` — building report (${elapsed(started)})\nRequested by: ${who}`);
      const report = await fetchReportWithRetry(scan.order_id);
      await sendReport(appId, token, target, report, started, who);
      return;
    }
    if (status === 'failed' || status === 'error') {
      await edit(`❌ \`${target}\` — scan failed (${elapsed(started)})\nRequested by: ${who}`);
      return;
    }
  }
  await edit(`⏱️ \`${target}\` — still running after ${elapsed(started)}\nRequested by: ${who}`);
}

async function fetchReportWithRetry(orderId: string): Promise<unknown> {
  for (let i = 0; i < 6; i++) {
    try { return await getReport(orderId); } catch { await sleep(3000); }
  }
  return null;
}

async function sendReport(appId: string, token: string, target: string, report: unknown, started: number, who: string) {
  const chunks = formatReport(target, report, started, who);
  if (chunks.length === 0) {
    await editOriginalResponse(appId, token, `✅ \`${target}\` — scan complete (${elapsed(started)})\nRequested by: ${who}\nNo report data.`);
    return;
  }
  await editOriginalResponse(appId, token, chunks[0]);
  for (const chunk of chunks.slice(1)) {
    await postFollowup(appId, token, chunk).catch(() => {});
    await sleep(350);
  }
}

const SEV: Record<string, string> = { critical: 'CRITICAL', high: 'HIGH', medium: 'MEDIUM', low: 'LOW', info: 'INFO', informational: 'INFO' };
const sev = (v: unknown) => { const k = String(v || '').toLowerCase(); return SEV[k] || (k ? k.toUpperCase() : 'INFO'); };
const clean = (v: unknown): string => String(v ?? '').replace(/\s+/g, ' ').trim();
const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);

function formatReport(target: string, report: unknown, started: number, who: string): string[] {
  if (!isObj(report)) {
    return [`**OSINT Report**\nTarget: \`${target}\`\nStatus: complete (${elapsed(started)})\nRequested by: ${who}\n\nReport unavailable.`];
  }
  const r = report as any;
  const lines: string[] = [];
  lines.push('**OSINT Report**');
  lines.push(`Target: \`${target}\``);
  lines.push(`Status: complete (${elapsed(started)})`);
  lines.push(`Requested by: ${who}`);

  const risk = r.score?.numeric ?? r.risk_score ?? r.summary?.risk_score;
  const grade = r.score?.grade ?? r.grade ?? r.summary?.grade;
  const findings = Array.isArray(r.findings) ? r.findings : [];
  const count = r.executive_summary?.key_findings_count ?? r.findings_count ?? r.summary?.findings_count ?? findings.length;
  const meta: string[] = [];
  if (grade !== undefined && grade !== null && grade !== '') meta.push(`Grade: ${grade}`);
  if (risk !== undefined && risk !== null && risk !== '') meta.push(`Risk: ${risk}/100`);
  if (count !== undefined && count !== null) meta.push(`Findings: ${count}`);
  if (meta.length) lines.push(meta.join(' | '));

  const exec = pickText(r?.executive_summary?.text, r?.summary?.text, typeof r?.executive_summary === 'string' ? r.executive_summary : null, typeof r?.summary === 'string' ? r.summary : null);
  if (exec) { lines.push('', '**Summary**', exec); }

  const modules = extractModules(r);
  if (modules.length) {
    lines.push('', `**Modules (${modules.length})**`);
    lines.push(modules.join(', '));
  }

  const pivots = extractPivots(r);
  if (pivots.length) {
    lines.push('', `**Pivots (${pivots.length})**`);
    for (const p of pivots) lines.push(`- ${p}`);
  }

  const groups = groupFindings(findings);
  if (findings.length) {
    lines.push('', `**Findings (${findings.length})**`);
    let n = 1;
    for (const g of groups) {
      if (g.kind === 'single') {
        lines.push(...formatFinding(g.finding, n++));
      } else {
        lines.push(...formatGroup(g, n));
        n += g.items.length;
      }
    }
  } else {
    lines.push('', '**Findings**', 'No findings reported.');
  }

  return chunkLines(lines, 1900);
}

function pickText(...candidates: any[]): string {
  for (const c of candidates) {
    if (typeof c === 'string') {
      const t = c.replace(/\s+/g, ' ').trim();
      if (t) return t;
    }
  }
  return '';
}

function extractModules(r: any): string[] {
  const out: string[] = [];
  const cov = r.spell_coverage;
  if (isObj(cov)) {
    for (const key of ['executed', 'spells', 'modules', 'ran', 'completed', 'planned']) {
      const v = (cov as any)[key];
      if (Array.isArray(v)) for (const item of v) {
        const name = typeof item === 'string' ? item : clean(item?.spell || item?.name || item?.slug || item?.id);
        if (name) out.push(name);
      }
    }
  }
  const meth = r.methodology;
  if (isObj(meth) && Array.isArray(meth.tools)) for (const t of meth.tools) { const name = clean(t); if (name) out.push(name); }
  if (Array.isArray(r.modules)) for (const m of r.modules) { const name = typeof m === 'string' ? m : clean(m?.name || m?.slug); if (name) out.push(name); }
  if (Array.isArray(r.jobs)) for (const j of r.jobs) { const name = clean(j?.spell || j?.module || j?.name); if (name) out.push(name); }
  return [...new Set(out.filter(Boolean))];
}

function extractPivots(r: any): string[] {
  const out: string[] = [];
  const pivots = Array.isArray(r?.canvas?.pivots) ? r.canvas.pivots : Array.isArray(r?.pivots) ? r.pivots : [];
  for (const p of pivots) {
    if (!isObj(p)) { const s = clean(p); if (s) out.push(s); continue; }
    const spell = clean(p.spell || p.module || p.name || p.type);
    const target = clean(p.target || p.value || p.input);
    const status = clean(p.status || p.state);
    const reason = clean(p.reason || p.why || p.summary);
    const bits = [spell || 'pivot', target ? `-> ${target}` : '', status ? `[${status}]` : '', reason ? `- ${reason}` : ''].filter(Boolean);
    if (bits.length) out.push(bits.join(' '));
  }
  return out;
}

type Group = { kind: 'single'; finding: any } | { kind: 'group'; label: string; severity: string; items: any[] };

function groupFindings(findings: any[]): Group[] {
  const groups: Group[] = [];
  const handleMatches: any[] = [];
  for (const f of findings) {
    if (!isObj(f)) { groups.push({ kind: 'single', finding: f }); continue; }
    const title = clean(f.title || f.name || '').toLowerCase();
    const type = clean(f.type || '').toLowerCase();
    const isHandle = (title.includes('handle match') || title.includes('username match') || type.includes('handle') || type.includes('username')) && (title.includes('unconfirmed') || clean(f.description).toLowerCase().includes('not proof'));
    if (isHandle) { handleMatches.push(f); continue; }
    groups.push({ kind: 'single', finding: f });
  }
  if (handleMatches.length > 0) {
    groups.push({ kind: 'group', label: 'Unconfirmed public handle matches', severity: 'INFO', items: handleMatches });
  }
  return groups;
}

function formatGroup(g: Extract<Group, { kind: 'group' }>, start: number): string[] {
  const lines: string[] = [];
  lines.push(`${start}. [${g.severity}] ${g.label} (${g.items.length})`);
  for (const f of g.items) {
    const title = clean(f.title || f.name || f.type || 'Match');
    const evidence = formatEvidence(f.evidence);
    const desc = clean(f.description || f.summary || '');
    const url = evidence.find(e => e.startsWith('http')) || extractUrl(desc);
    lines.push(`   - ${title}${url ? `: ${url}` : ''}`);
    const note = desc && !url ? truncate(desc, 180) : '';
    if (note) lines.push(`     ${note}`);
  }
  return lines;
}

function formatFinding(f: any, n: number): string[] {
  if (!isObj(f)) return [`${n}. ${clean(f)}`];
  const lines: string[] = [];
  const s = sev(f.severity);
  const title = clean(f.title || f.name || f.type || 'Finding');
  lines.push(`${n}. [${s}] ${title}`);
  const desc = clean(f.description || f.summary || f.detail);
  if (desc) lines.push(`   ${desc}`);
  const meta: string[] = [];
  if (clean(f.source)) meta.push(`source: ${clean(f.source)}`);
  if (clean(f.module) || clean(f.spell)) meta.push(`module: ${clean(f.module || f.spell)}`);
  if (clean((f as any).confidence)) meta.push(`confidence: ${clean((f as any).confidence)}`);
  if (meta.length) lines.push(`   ${meta.join(' | ')}`);
  const evidence = formatEvidence(f.evidence);
  if (evidence.length) {
    lines.push('   Evidence:');
    for (const e of evidence) lines.push(`   - ${truncate(e, 300)}`);
  }
  const refs = formatRefs((f as any).references);
  if (refs.length) {
    lines.push('   References:');
    for (const ref of refs) lines.push(`   - ${truncate(ref, 300)}`);
  }
  return lines;
}

function extractUrl(s: string): string {
  const m = s.match(/https?:\/\/[^\s)]+/);
  return m ? m[0] : '';
}

function truncate(s: string, max: number): string {
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

function formatEvidence(evidence: any): string[] {
  if (!evidence) return [];
  const items = Array.isArray(evidence) ? evidence : [evidence];
  const out: string[] = [];
  for (const it of items) {
    if (typeof it === 'string') { const t = clean(it); if (t) out.push(t); continue; }
    if (isObj(it)) {
      const label = clean(it.label || it.field || it.key || it.name || '');
      const val = clean(it.value || it.result || it.url || it.host || it.ip || it.text || it.path || '');
      if (label && val) out.push(`${label}: ${val}`);
      else if (val) out.push(val);
      else {
        const flat = Object.entries(it).slice(0, 8).map(([k, v]) => `${k}=${clean(v)}`).filter(x => !x.endsWith('=')).join(', ');
        if (flat) out.push(flat);
      }
    }
  }
  return out;
}

function formatRefs(refs: any): string[] {
  if (!Array.isArray(refs)) return [];
  const out: string[] = [];
  for (const r of refs) {
    if (typeof r === 'string') { const t = clean(r); if (t) out.push(t); continue; }
    if (isObj(r)) {
      const u = clean(r.url || r.link || r.href || '');
      const name = clean(r.name || r.title || r.source || '');
      if (name && u) out.push(`${name}: ${u}`);
      else out.push(u || name);
    }
  }
  return out.filter(Boolean);
}

function chunkLines(lines: string[], max: number): string[] {
  const chunks: string[] = [];
  let cur = '';
  for (const line of lines) {
    const parts = splitLong(line, max);
    for (const part of parts) {
      const add = (cur ? '\n' : '') + part;
      if ((cur + add).length > max) {
        if (cur) chunks.push(cur);
        cur = part;
      } else {
        cur += add;
      }
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}

function splitLong(s: string, max: number): string[] {
  if (s.length <= max) return [s];
  const out: string[] = [];
  let rest = s;
  while (rest.length > max) {
    let cut = rest.lastIndexOf(' ', max);
    if (cut < max * 0.5) cut = max;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut).trimStart();
  }
  if (rest) out.push(rest);
  return out;
}
