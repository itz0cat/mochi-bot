const { ActionRowBuilder, StringSelectMenuBuilder, PermissionFlagsBits: P } = require('discord.js');
const { respond, UserError } = require('../core/context');
const { brand } = require('../config');
const theme = require('../core/theme');
const ui = require('../core/ui');

function render(guild) {
  const embed = ui.card({
    title: `${brand.name} Setup`,
    desc: 'Pick a module below to open its setup menu.',
    color: theme.get(guild?.id).primary,
    fields: [
      { name: 'Giveaways', value: 'Timed giveaways or instant drops', inline: true },
      { name: 'Tickets', value: 'Support panels, forms, and categories', inline: true },
      { name: 'Verification', value: 'OAuth2 verification and role access', inline: true },
      { name: 'SubVerify', value: 'Screenshot subscription checks', inline: true },
      { name: 'Anti-Nuke', value: 'Admin action limits and panic mode', inline: true },
      { name: 'AutoMod', value: 'Spam, invite, and raid protection', inline: true },
    ],
    hint: 'Need a full server layout built from scratch? Run /build.',
  });

  const menu = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('whub:pick')
      .setPlaceholder('Choose a module to configure...')
      .addOptions([
        { label: 'Giveaways', value: 'gwizard', description: 'Start a giveaway or drop' },
        { label: 'Ticket System', value: 'twizard', description: 'Step-by-step ticket panel setup' },
        { label: 'OAuth2 Verification', value: 'vwizard', description: 'Configure verify button and role access' },
        { label: 'YouTube SubVerify', value: 'subverify', description: 'Configure screenshot subscription checks' },
        { label: 'Anti-Nuke', value: 'anwizard', description: 'Thresholds, quarantine, and whitelist' },
        { label: 'AutoMod', value: 'amwizard', description: 'Spam, invite, and raid filters' },
      ])
  );

  return { embeds: [embed], components: [menu] };
}

module.exports = {
  id: 'whub',
  render,
  async run(client, i) {
    try {
      if (!i.memberPermissions?.has(P.ManageGuild)) {
        throw new UserError('Permission denied', 'You need Manage Server to use setup wizards.');
      }
      const pick = i.values?.[0];
      if (pick === 'gwizard') {
        const w = require('./giveawayWizard');
        return i.update(w.render(i.guild, w.createDraft(i.guild.id, i.user.id, i.channelId)));
      }
      if (pick === 'twizard') return i.update(require('./ticketWizard').render(i.guild));
      if (pick === 'vwizard') return i.update(require('./verification').render(i.guild));
      if (pick === 'subverify') {
        const sv = require('../core/subverify');
        return i.update(sv.buildSetupPayload(i.guild, sv.cfg(i.guild.id)));
      }
      if (pick === 'anwizard') return i.update(require('./antinukeWizard').render(i.guild));
      if (pick === 'amwizard') return i.update(require('./automodWizard').render(i.guild));
    } catch (err) {
      if (err instanceof UserError) return respond(i, ui.err(err.title, err.desc, err.hint));
      console.error('[whub]', err);
      return respond(i, ui.err('Wizard error', 'Could not open that wizard.'));
    }
  },
};
