const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  PermissionFlagsBits: P,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  UserSelectMenuBuilder,
} = require('discord.js');
const { respond, UserError } = require('../core/context');
const A = require('../core/automod');
const theme = require('../core/theme');
const ui = require('../core/ui');

const PUNISHMENTS = ['ban', 'quarantine', 'kick'];
const PUNISH_LABELS = { ban: '🔨 Ban', quarantine: '🔒 Quarantine (Strip Roles)', kick: '👢 Kick' };

function render(guild) {
  const c = A.cfg(guild.id);
  const an = c.antinuke;
  const trusted = an.trusted?.length ? an.trusted.map((id) => `<@${id}>`).join(', ') : '*None (only Server Owner)*';

  const embed = ui.card({
    icon: '🛡️',
    title: 'Anti-Nuke Setup Wizard',
    desc: 'Protect your server from rogue admins, mass channel/role deletions, mass bans/kicks, and unauthorized bot additions.',
    color: theme.get(guild.id).error,
    fields: [
      { name: '⚡ Anti-Nuke Status', value: an.on ? '🟢 `Active`' : '🔴 `Disabled`', inline: true },
      { name: '⚖️ Punishment', value: `\`${PUNISH_LABELS[an.punishment || 'ban']}\``, inline: true },
      { name: '⏱️ Threshold', value: `\`${an.limit}\` actions in \`${an.window}s\``, inline: true },
      { name: '🤖 Anti-Bot Add', value: an.antiBot !== false ? '🟢 `Blocking unknown bots`' : '⚪ `Off`', inline: true },
      { name: '🚨 Panic Mode', value: c.panic ? '🔴 `LOCKED DOWN`' : '🟢 `Normal`', inline: true },
      { name: '👑 Trusted Whitelist', value: trusted.slice(0, 1000), inline: false },
    ],
    hint: 'Select trusted admins below or use the buttons to configure Anti-Nuke.',
  });

  const userRow = new ActionRowBuilder().addComponents(
    new UserSelectMenuBuilder().setCustomId('anwizard:trust').setPlaceholder('Add / Remove Trusted User (Whitelist)')
  );

  const btnRow1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('anwizard:toggle').setLabel(an.on ? 'Disable Anti-Nuke' : 'Enable Anti-Nuke').setEmoji('⚡').setStyle(an.on ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId('anwizard:punish').setLabel('Cycle Punishment').setEmoji('⚖️').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('anwizard:limits').setLabel('Set Threshold').setEmoji('⏱️').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('anwizard:antibot').setLabel(an.antiBot !== false ? 'Anti-Bot: ON' : 'Anti-Bot: OFF').setEmoji('🤖').setStyle(ButtonStyle.Secondary)
  );

  const btnRow2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('anwizard:preset').setLabel('Recommended Preset').setEmoji('✨').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('anwizard:panic').setLabel(c.panic ? 'Disable Panic Mode' : '🚨 PANIC MODE').setStyle(c.panic ? ButtonStyle.Success : ButtonStyle.Danger),
    new ButtonBuilder().setCustomId('anwizard:to_am').setLabel('AutoMod Wizard').setEmoji('🛡️').setStyle(ButtonStyle.Secondary)
  );

  return { embeds: [embed], components: [userRow, btnRow1, btnRow2] };
}

module.exports = {
  id: 'anwizard',
  render,
  async run(client, i) {
    try {
      if (!i.memberPermissions?.has(P.Administrator)) {
        throw new UserError('Administrator required', 'Only server administrators can configure Anti-Nuke.');
      }
      const action = i.customId.split(':')[1];
      const g = i.guild;

      if (action === 'toggle') {
        A.update(g.id, (c) => { c.antinuke.on = !c.antinuke.on; });
        return i.update(render(g));
      }
      if (action === 'antibot') {
        A.update(g.id, (c) => { c.antinuke.antiBot = c.antinuke.antiBot === false; });
        return i.update(render(g));
      }
      if (action === 'punish') {
        A.update(g.id, (c) => {
          const idx = PUNISHMENTS.indexOf(c.antinuke.punishment || 'ban');
          c.antinuke.punishment = PUNISHMENTS[(idx + 1) % PUNISHMENTS.length];
        });
        return i.update(render(g));
      }
      if (action === 'trust') {
        const uid = i.values[0];
        A.update(g.id, (c) => {
          const list = c.antinuke.trusted || [];
          c.antinuke.trusted = list.includes(uid) ? list.filter((x) => x !== uid) : [...list, uid];
        });
        return i.update(render(g));
      }
      if (action === 'preset') {
        A.update(g.id, (c) => {
          c.antinuke.on = true;
          c.antinuke.limit = 3;
          c.antinuke.window = 30;
          c.antinuke.punishment = 'quarantine';
          c.antinuke.antiBot = true;
        });
        return i.update(render(g));
      }
      if (action === 'panic') {
        const cur = A.cfg(g.id);
        await A.setPanic(g, !cur.panic, i.user.tag);
        return i.update(render(g));
      }
      if (action === 'limits') {
        const cur = A.cfg(g.id).antinuke;
        const modal = new ModalBuilder().setCustomId('anwizard:limits_m').setTitle('Anti-Nuke Thresholds').addComponents(
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('limit').setLabel('Max Destructive Actions (1-20)').setStyle(TextInputStyle.Short).setValue(String(cur.limit || 3)).setRequired(true)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('window').setLabel('Time Window in Seconds (5-300)').setStyle(TextInputStyle.Short).setValue(String(cur.window || 30)).setRequired(true))
        );
        return i.showModal(modal);
      }
      if (action === 'limits_m') {
        const limit = Math.min(20, Math.max(1, parseInt(i.fields.getTextInputValue('limit'), 10) || 3));
        const window = Math.min(300, Math.max(5, parseInt(i.fields.getTextInputValue('window'), 10) || 30));
        A.update(g.id, (c) => { c.antinuke.limit = limit; c.antinuke.window = window; });
        return i.update(render(g));
      }
      if (action === 'to_am') {
        const amwizard = require('./automodWizard');
        return i.update(amwizard.render(g));
      }
    } catch (err) {
      if (err instanceof UserError) return respond(i, ui.err(err.title, err.desc, err.hint));
      console.error('[anwizard]', err);
      return respond(i, ui.err('Wizard error', err.message || 'Could not update Anti-Nuke wizard.'));
    }
  },
};
