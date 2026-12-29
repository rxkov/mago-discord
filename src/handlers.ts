import { getCredits, createQuote, createScan, getScan, getReport, formatMagoError } from './mago.js';
import type { DiscordInteraction, DiscordOption } from './types.js';

function opt(options: DiscordOption[] | undefined, name: string): DiscordOption | undefined {
  return options?.find((o) => o.name === name);
}
function optStr(options: DiscordOption[] | undefined, name: string): string | undefined {
  const v = opt(options, name)?.value;
  return typeof v === 'string' ? v : undefined;
}
function optBool(options: DiscordOption[] | undefined, name: string): boolean | undefined {
  const v = opt(options, name)?.value;
  return typeof v === 'boolean' ? v : undefined;
}

function content(text: string) {
  return { type: 4, data: { content: text.slice(0, 1900) } };
}

function reportUrl(orderId: string): string {
  return `https://mago.team/report/${orderId}/`;
}

export async function handleCommand(interaction: DiscordInteraction) {
  const name = interaction.data?.name;
  if (name !== 'mago') return content('Unknown command.');
  const sub = interaction.data?.options?.[0];
  const subName = sub?.name;
  const args = sub?.options;

  try {
    switch (subName) {
      case 'ping': {
        const credits = await getCredits();
        return content(`pong 🧙  MAGO API ok. credits: ${credits.total} (monthly ${credits.monthly} / permanent ${credits.permanent})`);
      }
      case 'credits': {
        const c = await getCredits();
        return content(`MAGO credits — total: **${c.total}** (monthly ${c.monthly} / permanent ${c.permanent})`);
      }
      case 'quote': {
        const target = optStr(args, 'target');
        if (!target) return content('target is required');
        const q = await createQuote(target, { ai: optBool(args, 'ai'), passiveOnly: optBool(args, 'passive_only') });
        return content(
          `Quote for \`${target}\`\n` +
          `- offer: ${q.offer_id}\n- spells: ${q.spells.length}\n- est. credits: ${q.estimated_credits} (modules ${q.module_credits} + tokens ${q.token_credits})\n` +
          `Use \`/mago scan target:${target}\` to run (charges credits).`
        );
      }
      case 'scan': {
        const target = optStr(args, 'target');
        if (!target) return content('target is required');
        const s = await createScan(target, { ai: optBool(args, 'ai'), passiveOnly: optBool(args, 'passive_only') });
        return content(
          `Scan started for \`${target}\`\n` +
          `- order: \`${s.order_id}\`\n- status: ${s.status}\n- reserved: ${s.credits_reserved} credits\n` +
          `- report: ${reportUrl(s.order_id)}\n` +
          `Check: \`/mago status order_id:${s.order_id}\``
        );
      }
      case 'status': {
        const orderId = optStr(args, 'order_id');
        if (!orderId) return content('order_id is required');
        const s = await getScan(orderId);
        const p = s.progress;
        const prog = p ? ` (${p.done ?? 0}/${p.total ?? 0} done, ${p.running ?? 0} running)` : '';
        return content(`Order \`${s.order_id}\`\n- status: **${s.status}**${prog}\n- target: ${s.target ?? '?'}\n- report: ${reportUrl(s.order_id)}`);
      }
      case 'report': {
        const orderId = optStr(args, 'order_id');
        if (!orderId) return content('order_id is required');
        const [s, r] = await Promise.all([getScan(orderId), getReport(orderId).catch(() => null)]);
        const summary = summarizeReport(r);
        return content(`Report \`${orderId}\` (${s.status})\n${summary}\n${reportUrl(orderId)}`);
      }
      default:
        return content(`Unknown subcommand: ${subName ?? '(none)'}`);
    }
  } catch (err) {
    return content(`⚠️ ${formatMagoError(err)}`);
  }
}

function summarizeReport(report: unknown): string {
  if (!report || typeof report !== 'object') return '- report not ready yet (try again after scan completes)';
  const r = report as any;
  const parts: string[] = [];
  const findings = r.findings_count ?? r.summary?.findings_count ?? (Array.isArray(r.findings) ? r.findings.length : undefined);
  const risk = r.risk_score ?? r.summary?.risk_score ?? r.score;
  const grade = r.grade ?? r.summary?.grade;
  if (findings !== undefined) parts.push(`- findings: ${findings}`);
  if (risk !== undefined) parts.push(`- risk: ${risk}`);
  if (grade !== undefined) parts.push(`- grade: ${grade}`);
  const top = Array.isArray(r.findings) ? r.findings.slice(0, 3) : [];
  for (const f of top) {
    const title = f?.title || f?.name || f?.type || 'finding';
    const sev = f?.severity ? ` [${f.severity}]` : '';
    parts.push(`- ${title}${sev}`);
  }
  return parts.length ? parts.join('\n') : '- report ready (open link for full details)';
}
