const { Events, AuditLogEvent } = require('discord.js');
const automod = require('../core/automod');

module.exports = {
  name: Events.WebhooksUpdate,
  async run(client, channel) {
    if (!channel?.guild) return;
    await automod.nukeCheck(channel.guild, AuditLogEvent.WebhookCreate).catch(() => {});
  },
};
