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

export async function editOriginalResponse(appId: string, interactionToken: string, content: string): Promise<void> {
  const url = `https://discord.com/api/v10/webhooks/${appId}/${interactionToken}/messages/@original`;
  await fetch(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content: content.slice(0, 1900) }),
  });
}

export async function postFollowup(appId: string, interactionToken: string, content: string): Promise<void> {
  const url = `https://discord.com/api/v10/webhooks/${appId}/${interactionToken}`;
  await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content: content.slice(0, 1900) }),
  });
}
