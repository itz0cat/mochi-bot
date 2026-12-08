const { Events, PermissionFlagsBits: P } = require('discord.js');
const invites = require('../core/invites');
const ui = require('../core/ui');
const { brand } = require('../config');
const theme = require('../core/theme');

module.exports = {
  name: Events.GuildCreate,
  async run(client, guild) {
    invites.snapshot(guild).catch(() => {});
    const ch = guild.systemChannel?.permissionsFor(guild.members.me)?.has(P.SendMessages)
      ? guild.systemChannel
      : guild.channels.cache.find((c) => c.isTextBased() && c.permissionsFor(guild.members.me)?.has(P.SendMessages));
    if (!ch) return;
    const missing = [P.ManageRoles, P.ManageChannels, P.ManageMessages, P.ModerateMembers, P.BanMembers, P.KickMembers, P.ViewAuditLog]
      .filter((perm) => !guild.members.me?.permissions.has(perm));
    const permNote = missing.length
      ? `\n\n⚠️ **Permissions needed:** Some features need extra permissions in Server Settings > Roles > **${client.user.username}** (such as Manage Roles, Manage Channels, Moderate Members, or View Audit Log).`
      : '';
    await ch.send({
      embeds: [ui.card({
        icon: brand.emoji, title: `Thanks for adding ${client.user.username}!`, color: theme.get(guild.id).primary,
        desc: `Start with \`/wizard\` for interactive setup, or \`/help\` (click **Get started**) for your server checklist.\n\n• \`/ticket wizard\` — Support tickets & forms\n• \`/log setup\` — Server & moderation logs\n• \`/automod wizard\` — Spam, raid & anti-nuke\n• \`/theme set\` — Customize server theme (owner only)${permNote}`,
        hint: 'Admins only for setup commands; /theme is server owner only.',
      })],
    }).catch(() => {});
  },
};
