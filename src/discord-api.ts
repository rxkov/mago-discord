import { config } from './config.js';

export async function discordApi(path: string, init: RequestInit = {}): Promise<Response> {
  if (!config.discordBotToken) throw new Error('DISCORD_BOT_TOKEN missing');
  return fetch(`https://discord.com/api/v10${path}`, {
    ...init,
    headers: {
      Authorization: `Bot ${config.discordBotToken}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
}

export async function upsertCommands(): Promise<unknown> {
  const { commands } = await import('./commands.js');
  const route = config.discordGuildId
    ? `/applications/${config.discordAppId}/guilds/${config.discordGuildId}/commands`
    : `/applications/${config.discordAppId}/commands`;
  const res = await discordApi(route, { method: 'PUT', body: JSON.stringify(commands) });
  const text = await res.text();
  if (!res.ok) throw new Error(`Command register failed ${res.status}: ${text}`);
  return text ? JSON.parse(text) : null;
}
