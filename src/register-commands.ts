import { upsertCommands } from './discord-api.js';

upsertCommands()
  .then((r) => {
    console.log('commands registered:', JSON.stringify(r));
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
