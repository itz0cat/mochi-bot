const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
  ModalBuilder,
  RoleSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');
const { respond, UserError } = require('../core/context');
const { parseDuration, parseColor, truncate } = require('../core/util');
const { parseEmbedJson } = require('../core/embedUtil');
const G = require('../core/giveaways');
const theme = require('../core/theme');
const ui = require('../core/ui');

const drafts = new Map(); // `${guildId}:${userId}` -> draft

function createDraft(guildId, userId, channelId) {
  const c = G.cfg(guildId);
  const d = {
    kind: 'normal',
    prize: 'Nitro Classic',
    duration: '1d',
    winners: 1,
    channelId: c.channel || channelId,
    roleId: c.role || null,
    invites: c.invites || 0,
    messages: c.messages || 0,
    voiceMinutes: c.voiceMinutes || 0,
    embedCfg: null,
  };
  drafts.set(`${guildId}:${userId}`, d);
  return d;
}

function getDraft(guildId, userId) {
  return drafts.get(`${guildId}:${userId}`) || createDraft(guildId, userId, null);
}

function render(guild, d) {
  const reqs = [];
  if (d.roleId) reqs.push(`Role: <@&${d.roleId}>`);
  if (d.invites > 0) reqs.push(`Invites: **${d.invites}**`);
  if (d.messages > 0) reqs.push(`Messages: **${d.messages}**`);
  if (d.voiceMinutes > 0) reqs.push(`Voice: **${d.voiceMinutes}m**`);

  const embed = ui.card({
    icon: d.kind === 'drop' ? '⚡' : '🎉',
    title: 'Events & Giveaway Wizard',
    desc: 'Configure your giveaway or instant drop below, customize the embed, and launch it when ready.',
    color: theme.get(guild.id).highlight,
    fields: [
      { name: 'Type', value: d.kind === 'drop' ? '`⚡ Instant Drop`' : '`🎁 Timed Giveaway`', inline: true },
      { name: 'Prize', value: `**${truncate(d.prize, 80)}**`, inline: true },
      { name: 'Channel', value: d.channelId ? `<#${d.channelId}>` : '*Not set*', inline: true },
      { name: 'Duration', value: d.kind === 'drop' ? '`10m (until claimed)`' : `\`${d.duration}\``, inline: true },
      { name: 'Winners', value: d.kind === 'drop' ? '`1`' : `\`${d.winners}\``, inline: true },
      { name: 'Custom Embed', value: d.embedCfg ? '`✅ Configured`' : '`Default`', inline: true },
      { name: 'Requirements', value: reqs.join(' • ') || '*None*', inline: false },
    ],
    hint: 'Tip: You can also upload a .json embed file directly via /giveaway start embed_file.',
  });

  const chRow = new ActionRowBuilder().addComponents(
    new ChannelSelectMenuBuilder()
      .setCustomId('gwizard:channel')
      .setPlaceholder('Select channel to post in')
      .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
  );

  const roleRow = new ActionRowBuilder().addComponents(
    new RoleSelectMenuBuilder()
      .setCustomId('gwizard:role')
      .setPlaceholder('Optional: select required role (or clear via Requirements)')
  );

  const btnRow1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('gwizard:basics').setLabel('Prize & Time').setEmoji('✏️').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('gwizard:reqs').setLabel('Requirements').setEmoji('📋').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('gwizard:embed').setLabel('Custom Embed').setEmoji('🎨').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('gwizard:json').setLabel('Paste JSON').setEmoji('📄').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('gwizard:kind').setLabel(d.kind === 'drop' ? 'Mode: Drop' : 'Mode: Giveaway').setEmoji('⚡').setStyle(ButtonStyle.Secondary)
  );

  const btnRow2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('gwizard:launch').setLabel('Launch Event').setEmoji('🚀').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('gwizard:clearreq').setLabel('Clear Requirements').setStyle(ButtonStyle.Danger)
  );

  return { embeds: [embed], components: [chRow, roleRow, btnRow1, btnRow2] };
}

module.exports = {
  id: 'gwizard',
  createDraft,
  render,
  async run(client, i) {
    try {
      const action = i.customId.split(':')[1];
      const d = getDraft(i.guild.id, i.user.id);

      if (action === 'channel') {
        d.channelId = i.values[0];
        return i.update(render(i.guild, d));
      }
      if (action === 'role') {
        d.roleId = i.values[0];
        return i.update(render(i.guild, d));
      }
      if (action === 'kind') {
        d.kind = d.kind === 'drop' ? 'normal' : 'drop';
        return i.update(render(i.guild, d));
      }
      if (action === 'clearreq') {
        d.roleId = null; d.invites = 0; d.messages = 0; d.voiceMinutes = 0;
        return i.update(render(i.guild, d));
      }
      if (action === 'basics') {
        const modal = new ModalBuilder().setCustomId('gwizard:basics_m').setTitle('Prize, Duration & Winners').addComponents(
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('prize').setLabel('Prize').setStyle(TextInputStyle.Short).setValue(d.prize).setRequired(true).setMaxLength(200)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('duration').setLabel('Duration (e.g. 30m, 6h, 2d)').setStyle(TextInputStyle.Short).setValue(d.duration).setRequired(true).setMaxLength(20)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('winners').setLabel('Number of Winners (1-20)').setStyle(TextInputStyle.Short).setValue(String(d.winners)).setRequired(true).setMaxLength(2))
        );
        return i.showModal(modal);
      }
      if (action === 'basics_m') {
        const durMs = parseDuration(i.fields.getTextInputValue('duration').trim());
        if (!durMs || durMs < 10_000) throw new UserError('Invalid duration', 'Use a valid duration like 30m, 6h, or 2d (min 10s).');
        const w = Math.min(20, Math.max(1, parseInt(i.fields.getTextInputValue('winners'), 10) || 1));
        d.prize = i.fields.getTextInputValue('prize').trim();
        d.duration = i.fields.getTextInputValue('duration').trim();
        d.winners = w;
        return i.update(render(i.guild, d));
      }
      if (action === 'reqs') {
        const modal = new ModalBuilder().setCustomId('gwizard:reqs_m').setTitle('Entry Requirements (0 = none)').addComponents(
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('invites').setLabel('Minimum Invites').setStyle(TextInputStyle.Short).setValue(String(d.invites)).setRequired(false)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('messages').setLabel('Minimum Messages').setStyle(TextInputStyle.Short).setValue(String(d.messages)).setRequired(false)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('voice').setLabel('Minimum Voice Minutes').setStyle(TextInputStyle.Short).setValue(String(d.voiceMinutes)).setRequired(false))
        );
        return i.showModal(modal);
      }
      if (action === 'reqs_m') {
        d.invites = Math.max(0, parseInt(i.fields.getTextInputValue('invites'), 10) || 0);
        d.messages = Math.max(0, parseInt(i.fields.getTextInputValue('messages'), 10) || 0);
        d.voiceMinutes = Math.max(0, parseInt(i.fields.getTextInputValue('voice'), 10) || 0);
        return i.update(render(i.guild, d));
      }
      if (action === 'embed') {
        const cur = d.embedCfg || {};
        const modal = new ModalBuilder().setCustomId('gwizard:embed_m').setTitle('Customize Giveaway Embed').addComponents(
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('title').setLabel('Title (supports {prize})').setStyle(TextInputStyle.Short).setValue(cur.title || '').setRequired(false).setMaxLength(200)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('desc').setLabel('Description ({ends}, {host}, {winners})').setStyle(TextInputStyle.Paragraph).setValue(cur.description || '').setRequired(false).setMaxLength(1500)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('color').setLabel('Hex Color (e.g. #ffb7d5)').setStyle(TextInputStyle.Short).setValue(cur.color ? `#${cur.color.toString(16).padStart(6, '0')}` : '').setRequired(false).setMaxLength(10)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('image').setLabel('Image URL (optional)').setStyle(TextInputStyle.Short).setValue(cur.image || '').setRequired(false).setMaxLength(300)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('footer').setLabel('Footer text (optional)').setStyle(TextInputStyle.Short).setValue(cur.footer || '').setRequired(false).setMaxLength(200))
        );
        return i.showModal(modal);
      }
      if (action === 'embed_m') {
        const title = i.fields.getTextInputValue('title').trim();
        const description = i.fields.getTextInputValue('desc').trim();
        const colorRaw = i.fields.getTextInputValue('color').trim();
        const image = i.fields.getTextInputValue('image').trim();
        const footer = i.fields.getTextInputValue('footer').trim();
        const next = {};
        if (title) next.title = title;
        if (description) next.description = description;
        if (colorRaw) {
          const c = parseColor(colorRaw);
          if (c != null) next.color = c;
        }
        if (image && /^https?:\/\//i.test(image)) next.image = image;
        if (footer) next.footer = footer;
        d.embedCfg = Object.keys(next).length ? next : null;
        return i.update(render(i.guild, d));
      }
      if (action === 'json') {
        const modal = new ModalBuilder().setCustomId('gwizard:json_m').setTitle('Paste Embed JSON').addComponents(
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('json').setLabel('Discord Embed JSON').setStyle(TextInputStyle.Paragraph).setPlaceholder('{"title":"...","description":"...","color":"#ffb7d5"}').setRequired(true).setMaxLength(3900))
        );
        return i.showModal(modal);
      }
      if (action === 'json_m') {
        d.embedCfg = parseEmbedJson(i.fields.getTextInputValue('json'));
        return i.update(render(i.guild, d));
      }
      if (action === 'launch') {
        const ch = (d.channelId && i.guild.channels.cache.get(d.channelId)) || i.channel;
        if (d.kind === 'drop') {
          const { g, msg } = await G.start(client, i.guild, { channel: ch, host: i.user, prize: d.prize, winners: 1, durationMs: 10 * 60_000, req: { kind: 'drop' }, embedCfg: d.embedCfg });
          await msg.edit({
            embeds: [d.embedCfg ? G.buildEmbed(g, 0) : ui.card({ icon: '⚡', title: `Drop: ${truncate(g.prize, 200)}`, desc: 'Be the first to press the button to win!', hint: `Giveaway ${g.id}`, token: 'highlight', guild: i.guild })],
            components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('giveaway:claim').setLabel('Claim').setEmoji('⚡').setStyle(ButtonStyle.Success))],
          });
          return i.update({ embeds: [ui.ok('Drop launched!', `Posted in ${ch}. [Jump](${msg.url})`)], components: [] });
        }
        const durationMs = parseDuration(d.duration) || 86_400_000;
        const { g, msg } = await G.start(client, i.guild, {
          channel: ch, host: i.user, prize: d.prize, winners: d.winners, durationMs,
          req: { role: d.roleId, invites: d.invites, messages: d.messages, voiceMinutes: d.voiceMinutes },
          embedCfg: d.embedCfg,
        });
        return i.update({ embeds: [ui.ok('Giveaway launched!', `**${truncate(g.prize, 80)}** is live in ${ch}. [Jump](${msg.url})`)], components: [] });
      }
    } catch (err) {
      if (err instanceof UserError) return respond(i, ui.err(err.title, err.desc, err.hint));
      console.error('[gwizard]', err);
      return respond(i, ui.err('Wizard error', err.message || 'Could not update wizard.'));
    }
  },
};
