const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits: P,
  StringSelectMenuBuilder,
} = require('discord.js');
const { respond, UserError } = require('../core/context');
const A = require('../core/automod');
const theme = require('../core/theme');
const ui = require('../core/ui');

const ACTIONS = ['delete', 'timeout', 'warn', 'kick', 'ban'];
const FILTER_META = [
  { key: 'spam', label: 'Spam Filter', desc: 'Block rapid message flooding' },
  { key: 'flood', label: 'Repeat / Flood Filter', desc: 'Block repeated identical messages' },
  { key: 'caps', label: 'Caps Filter', desc: 'Block excessive ALL-CAPS messages' },
  { key: 'invite', label: 'Discord Invite Filter', desc: 'Block external Discord invites' },
  { key: 'link', label: 'Link Filter', desc: 'Block external URLs' },
  { key: 'massmention', label: 'Mass Mention Filter', desc: 'Block mention spam & @everyone' },
  { key: 'zalgo', label: 'Zalgo / Glitch Text', desc: 'Block corrupted zalgo characters' },
  { key: 'ghostping', label: 'Ghost Ping Alerts', desc: 'Alert when a ping is deleted' },
  { key: 'alt', label: 'New Account / Alt Filter', desc: 'Kick brand-new accounts' },
  { key: 'raid', label: 'Anti-Raid Join Gate', desc: 'Auto-lockdown on join raids' },
  { key: 'words', label: 'Blocked Words Filter', desc: 'Block custom banned words' },
];

function render(guild) {
  const c = A.cfg(guild.id);
  const dot = (on) => (on ? '🟢' : '⚪');
  const filterList = FILTER_META.map((f) => `${dot(c.filters[f.key]?.on)} **${f.label}**`).join('\n');

  const embed = ui.card({
    icon: '🛡️',
    title: 'AutoMod Setup Wizard',
    desc: `${filterList}`,
    color: theme.get(guild.id).error,
    fields: [
      { name: '⚖️ Punishment', value: `\`${c.action === 'timeout' ? `timeout ${c.timeoutMins}m` : c.action}\``, inline: true },
      { name: '🚨 Raid Mode', value: c.raidmode ? '🔴 `ON`' : '🟢 `OFF`', inline: true },
      { name: '🛡️ Anti-Nuke', value: c.antinuke.on ? '🟢 `ON`' : '⚪ `OFF`', inline: true },
    ],
    hint: 'Pick a preset or toggle individual filters with the dropdowns below.',
  });

  const filterMenu = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('amwizard:toggle')
      .setPlaceholder('Toggle an AutoMod Filter ON/OFF')
      .addOptions(FILTER_META.map((f) => ({
        label: `${c.filters[f.key]?.on ? 'Disable' : 'Enable'} ${f.label}`,
        value: f.key,
        description: f.desc,
        emoji: c.filters[f.key]?.on ? '🟢' : '⚪',
      })))
  );

  const presetMenu = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('amwizard:preset')
      .setPlaceholder('Apply a Protection Preset')
      .addOptions([
        { label: 'Light Protection', value: 'light', emoji: '🌿', description: 'Spam, Mass Mention, Ghost Ping (Delete)' },
        { label: 'Standard Protection', value: 'standard', emoji: '🛡️', description: 'Spam, Flood, Caps, Invites, Mentions, Zalgo, Raid (Timeout 10m)' },
        { label: 'Strict Lockdown', value: 'strict', emoji: '🔒', description: 'All filters ON including Links & Alt Accounts (Timeout 30m)' },
        { label: 'Turn All Filters Off', value: 'off', emoji: '⚪', description: 'Disable every AutoMod filter' },
      ])
  );

  const btnRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('amwizard:action').setLabel(`Punishment: ${c.action}`).setEmoji('⚖️').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('amwizard:raid').setLabel(c.raidmode ? 'Raid Mode: ON' : 'Raid Mode: OFF').setEmoji('🚨').setStyle(c.raidmode ? ButtonStyle.Danger : ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('amwizard:to_an').setLabel('Anti-Nuke Wizard').setEmoji('🛡️').setStyle(ButtonStyle.Success)
  );

  return { embeds: [embed], components: [filterMenu, presetMenu, btnRow] };
}

module.exports = {
  id: 'amwizard',
  render,
  async run(client, i) {
    try {
      if (!i.memberPermissions?.has(P.ManageGuild)) {
        throw new UserError('Permission denied', 'You need Manage Server to configure AutoMod.');
      }
      const action = i.customId.split(':')[1];
      const g = i.guild;

      if (action === 'toggle') {
        const key = i.values[0];
        A.update(g.id, (c) => { if (c.filters[key]) c.filters[key].on = !c.filters[key].on; });
        return i.update(render(g));
      }
      if (action === 'preset') {
        const p = i.values[0];
        A.update(g.id, (c) => {
          for (const k of Object.keys(c.filters)) c.filters[k].on = false;
          if (p === 'light') {
            c.filters.spam.on = true; c.filters.massmention.on = true; c.filters.ghostping.on = true;
            c.action = 'delete';
          } else if (p === 'standard' || p === 'wick') {
            for (const k of ['spam', 'flood', 'caps', 'invite', 'massmention', 'zalgo', 'ghostping', 'raid']) c.filters[k].on = true;
            c.action = 'timeout'; c.timeoutMins = 10;
          } else if (p === 'strict') {
            for (const k of Object.keys(c.filters)) c.filters[k].on = true;
            c.action = 'timeout'; c.timeoutMins = 30;
          }
        });
        return i.update(render(g));
      }
      if (action === 'action') {
        A.update(g.id, (c) => {
          const idx = ACTIONS.indexOf(c.action || 'delete');
          c.action = ACTIONS[(idx + 1) % ACTIONS.length];
        });
        return i.update(render(g));
      }
      if (action === 'raid') {
        A.update(g.id, (c) => { c.raidmode = !c.raidmode; });
        return i.update(render(g));
      }
      if (action === 'to_an') {
        const anwizard = require('./antinukeWizard');
        return i.update(anwizard.render(g));
      }
    } catch (err) {
      if (err instanceof UserError) return respond(i, ui.err(err.title, err.desc, err.hint));
      console.error('[amwizard]', err);
      return respond(i, ui.err('Wizard error', err.message || 'Could not update AutoMod wizard.'));
    }
  },
};
