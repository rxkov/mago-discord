import 'dotenv/config';

function req(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`Missing env: ${name}`);
  return v;
}

function opt(name: string, fallback = ''): string {
  return process.env[name]?.trim() || fallback;
}

export const config = {
  port: Number(process.env.PORT || 3000),
  discordAppId: req('DISCORD_APPLICATION_ID'),
  discordPublicKey: req('DISCORD_PUBLIC_KEY'),
  discordBotToken: opt('DISCORD_BOT_TOKEN'),
  discordGuildId: opt('DISCORD_GUILD_ID'),
  magoApiBase: opt('MAGO_API_BASE', 'https://api.mago.team').replace(/\/$/, ''),
  magoApiKey: req('MAGO_API_KEY'),
};
