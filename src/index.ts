import express from 'express';
import crypto from 'node:crypto';
import { verifyKeyMiddleware, InteractionType, InteractionResponseType } from 'discord-interactions';
import { config } from './config.js';
import { handleCommand } from './handlers.js';
import type { DiscordInteraction } from './types.js';

const app = express();

const keyFp = crypto.createHash('sha256').update(config.magoApiKey).digest('hex').slice(0, 12);
console.log(`mago-discord config: magoApiBase=${config.magoApiBase} magoApiKey.len=${config.magoApiKey.length} magoApiKey.fp=${keyFp}`);

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'mago-discord' });
});

// Discord interactions endpoint MUST verify signature with raw body.
app.post('/interactions', verifyKeyMiddleware(config.discordPublicKey), async (req, res) => {
  const interaction = req.body as DiscordInteraction;

  if (interaction.type === InteractionType.PING) {
    return res.json({ type: InteractionResponseType.PONG });
  }

  if (interaction.type === InteractionType.APPLICATION_COMMAND) {
    const response = await handleCommand(interaction);
    return res.json(response);
  }

  return res.status(400).json({ error: 'unknown interaction type' });
});

app.listen(config.port, () => {
  console.log(`mago-discord listening on :${config.port}`);
});
