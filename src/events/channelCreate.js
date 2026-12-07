const { Events } = require('discord.js');
const logger = require('../core/logger');
const automod = require('../core/automod');
const ui = require('../core/ui');

module.exports = {
  name: Events.ChannelCreate,
  async run(client, thing) {
    const guild = thing.guild;
    if (!guild) return;
    automod.nukeCheck(guild, automod.NUKE_EVENTS.channelCreate).catch(() => {});
    const label = thing.name ? '**' + thing.name + '**' : 'Unnamed';
    await logger.sendLog(guild, 'channelCreate', ui.card({ icon: '#️⃣', title: 'Channel created', color: ui.colors.matcha, desc: label + '\nID: ' + thing.id }));
  },
};
