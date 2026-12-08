const { PermissionFlagsBits: P } = require('discord.js');
const { respond, UserError } = require('../core/context');
const I = require('../core/invites');
const ui = require('../core/ui');

const pending = new Map(); // id -> { guildId, userId, items: [{ userId, targetTotal, curTotal, delta }] }

function createPending(guildId, userId, items) {
  const id = Math.random().toString(36).slice(2, 9);
  pending.set(id, { guildId, userId, items, at: Date.now() });
  return id;
}

module.exports = {
  id: 'invites_import',
  createPending,
  async run(client, i) {
    try {
      if (!i.memberPermissions?.has(P.Administrator)) {
        throw new UserError('Administrator required', 'Only administrators can confirm invite imports.');
      }
      const id = i.customId.split(':')[2];
      const job = pending.get(id);
      if (!job || Date.now() - job.at > 15 * 60_000) {
        return respond(i, ui.warn('Import preview expired', 'Run `/invites import` again.', { guild: i.guild }));
      }
      if (i.user.id !== job.userId) {
        return respond(i, ui.warn('Not your import', 'Only the admin who ran `/invites import` can confirm it.', { guild: i.guild }));
      }
      pending.delete(id);
      for (const item of job.items) {
        if (item.delta !== 0) I.bump(job.guildId, item.userId, 'bonus', item.delta);
      }
      return i.update({
        embeds: [ui.ok('Invites imported!', `Updated bonus invites for **${job.items.length}** user(s).`, { guild: i.guild })],
        components: [],
      });
    } catch (err) {
      if (err instanceof UserError) return respond(i, ui.err(err.title, err.desc, err.hint, { guild: i.guild }));
      return respond(i, ui.err('Import failed', err.message, undefined, { guild: i.guild }));
    }
  },
};
