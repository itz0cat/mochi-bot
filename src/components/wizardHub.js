const { ActionRowBuilder, StringSelectMenuBuilder, PermissionFlagsBits: P } = require('discord.js');
const { respond, UserError } = require('../core/context');
const { brand } = require('../config');
const theme = require('../core/theme');
const ui = require('../core/ui');

function render(guild) {
  const embed = ui.card({
    icon: '🪄',
    title: `${brand.name} Setup Wizard Hub`,
    desc: 'Pick any module below to launch its interactive setup wizard right here.',
    color: theme.get(guild?.id).primary,
    fields: [
      { name: '🎉 Events & Giveaways', value: 'Create giveaways/drops with custom embeds & reqs', inline: true },
      { name: '🎫 Ticket System', value: 'Custom panel embed, roles, forms & categories', inline: true },
      { name: '🛡️ OAuth2 Verification', value: 'Custom embed + Discord OAuth2 role access', inline: true },
      { name: '📺 YouTube SubVerify', value: 'Screenshot OCR verification + sticky guide', inline: true },
      { name: '🚨 Anti-Nuke', value: 'Protect against rogue admins & bot raids', inline: true },
      { name: '🛡️ AutoMod', value: 'Spam, flood, caps, links & raid presets', inline: true },
    ],
    hint: 'You can also open each wizard directly with /giveaway wizard, /ticket wizard, /verification, /antinuke, /automod wizard, or .subverify.',
  });

  const menu = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('whub:pick')
      .setPlaceholder('Choose a Setup Wizard to launch...')
      .addOptions([
        { label: 'Events & Giveaway Wizard', value: 'gwizard', emoji: '🎉', description: 'Start a giveaway or drop with custom embed & reqs' },
        { label: 'Ticket Setup Wizard', value: 'twizard', emoji: '🎫', description: 'Configure ticket roles, channels & custom panel embed' },
        { label: 'OAuth2 Verification Wizard', value: 'vwizard', emoji: '🛡️', description: 'Setup OAuth2 verify button, scopes & access mode' },
        { label: 'YouTube SubVerify Wizard', value: 'subverify', emoji: '📺', description: 'Setup screenshot subscription verification' },
        { label: 'Anti-Nuke Wizard', value: 'anwizard', emoji: '🚨', description: 'Configure anti-nuke thresholds, quarantine & whitelist' },
        { label: 'AutoMod Wizard', value: 'amwizard', emoji: '🛡️', description: 'Configure spam, invite, raid filters & presets' },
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
