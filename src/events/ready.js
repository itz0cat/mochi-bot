const { Events, ActivityType } = require('discord.js');
const scheduler = require('../core/scheduler');
const invites = require('../core/invites');
const { brand, defaultPrefix } = require('../config');

const TYPE_MAP = {
  Playing: ActivityType.Playing,
  Streaming: ActivityType.Streaming,
  Listening: ActivityType.Listening,
  Watching: ActivityType.Watching,
  Competing: ActivityType.Competing,
};

module.exports = {
  name: Events.ClientReady, once: true,
  async run(client) {
    const guildCount = () => client.guilds.cache.size;
    const memberCount = () => client.guilds.cache.reduce((n, g) => n + (g.memberCount || 0), 0);
    const fill = (str) => String(str || '')
      .replaceAll('{servers}', String(guildCount()))
      .replaceAll('{members}', memberCount().toLocaleString())
      .replaceAll('{prefix}', defaultPrefix)
      .replaceAll('{name}', brand.name);

    console.log(`[kat] Logged in as ${client.user.tag} in ${guildCount()} servers`);

    // Sync bot username / avatar if changed in config.js or .env
    if (brand.name && client.user.username !== brand.name) {
      client.user.setUsername(brand.name).catch(() => {});
    }
    if (brand.avatar) {
      client.user.setAvatar(brand.avatar).catch(() => {});
    }

    const updatePresence = () => {
      if (brand.maintenance) {
        client.user.setPresence({
          status: 'dnd',
          activities: [{ name: 'Under Maintenance', type: ActivityType.Playing }],
        });
        return;
      }
      const states = brand.statuses?.length ? brand.statuses : [{ text: `${defaultPrefix}help • {servers} servers`, type: 'Listening' }];
      const pick = states[Math.floor(Date.now() / 20_000) % states.length];
      client.user.setActivity(fill(pick.text), { type: TYPE_MAP[pick.type] ?? ActivityType.Listening });
    };
    updatePresence();
    setInterval(updatePresence, 20_000).unref();

    // Update bot application bio/description on Discord
    if (process.env.TOKEN && brand.bio) {
      fetch('https://discord.com/api/v10/applications/@me', {
        method: 'PATCH',
        headers: { Authorization: `Bot ${process.env.TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: fill(brand.bio).slice(0, 400) }),
      }).catch(() => {});
    }

    scheduler.start(client);
    for (const g of client.guilds.cache.values()) await invites.snapshot(g, { diffOffline: true }).catch(() => {});
  },
};
