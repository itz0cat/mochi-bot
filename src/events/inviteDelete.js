const { Events } = require('discord.js');
const invites = require('../core/invites');

module.exports = {
  name: Events.InviteDelete,
  async run(client, invite) {
    if (!invite.guild) return;
    const map = invites.cache.get(invite.guild.id);
    if (!map) return;
    const entry = map.get(invite.code);
    // Keep only potential 1-use codes for vanish detection; remove expired/unused multi-use codes so they don't cause false positives
    if (entry && entry.maxUses !== 1) {
      map.delete(invite.code);
    }
  },
};
