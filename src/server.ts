import { createApp } from './app';
import { loadConfig } from './config';
import { createDb } from './db';
import { memberDirectory } from './discord/members';
import { ensurePanelMessage } from './discord/panelMessage';
import { discordClient } from './discord/rest';

function main() {
  const config = loadConfig();
  const discord = discordClient(config.DISCORD_BOT_TOKEN);
  const members = memberDirectory(discord, {
    guild: config.DISCORD_GUILD_ID,
    owner: config.DISCORD_OWNER_ROLE_ID,
    attendant: config.DISCORD_ATTENDANT_ROLE_ID,
  });
  const app = createApp({ config, db: createDb(config), discord, members });

  app.listen(config.PORT, '0.0.0.0', () => {
    console.log(`EB do VicRed no ar na porta ${config.PORT}`);
    // Não derruba o site se o Discord estiver fora ou o canal sem permissão.
    ensurePanelMessage(discord, config.DISCORD_RANK_CHANNEL_ID, config.DISCORD_CLIENT_ID)
      .then((r) => console.log(`[bot] mensagem do botão: ${r}`))
      .catch((e) => console.error('[bot] não consegui publicar o botão:', e instanceof Error ? e.message : e));
  });
}

try {
  main();
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
