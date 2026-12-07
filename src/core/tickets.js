const {
  ChannelType, PermissionFlagsBits: P, ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder, StringSelectMenuBuilder,
} = require('discord.js');
const { db, kv } = require('./db');
const { UserError } = require('./context');
const { can } = require('./perms');
const { ts, truncate, mergeDeep } = require('./util');
const { buildCustomEmbed } = require('./embedUtil');
const theme = require('./theme');
const ui = require('./ui');

const COLOR = theme.get().primary;
const defaults = {
  staffRole: null, category: null, logChannel: null, panelChannel: null,
  blacklist: [], max: 1, panelEmbed: null, openEmbed: null,
  channelPrefix: 'ticket-', formEnabled: true,
  formTitle: 'Open a ticket',
  formQuestions: [{ label: 'What do you need help with?', placeholder: 'Describe your issue...', style: 'paragraph', required: false }],
  categories: [], // [{ id, label, emoji, description, channelCategoryId, staffRoleId }]
  categoryMode: 'single', // 'single' | 'per_category'
  buttonLabel: 'Create ticket', buttonEmoji: '🎫', buttonStyle: ButtonStyle.Primary,
};
const cfg = (gid) => kv.obj(gid, 'ticket', defaults);
const saveCfg = (gid, patch) => kv.set(gid, 'ticket', mergeDeep(cfg(gid), patch));

const byChannel = (channelId) => db.prepare('SELECT * FROM tickets WHERE channel_id = ?').get(channelId) || null;
const openOf = (gid, userId) => db.prepare("SELECT * FROM tickets WHERE guild_id = ? AND opener_id = ? AND status = 'open'").all(gid, userId);
const openAll = (gid) => db.prepare("SELECT * FROM tickets WHERE guild_id = ? AND status IN ('open','closed') ORDER BY num").all(gid);
const setStatus = (id, status) => db.prepare('UPDATE tickets SET status = ?, closed_at = ? WHERE id = ?').run(status, status === 'open' ? null : Date.now(), id);
const setClaim = (id, userId) => db.prepare('UPDATE tickets SET claimed_by = ? WHERE id = ?').run(userId, id);

const isStaff = (member, c) => Boolean(member && ((c.staffRole && member.roles.cache.has(c.staffRole)) || can(member, ['ManageChannels'])));

function panelMessage(title, description, guildId = null) {
  const c = guildId ? cfg(guildId) : defaults;
  let embed;
  if (c.panelEmbed && !title && !description) {
    embed = buildCustomEmbed(c.panelEmbed, {
      title: '🎫 Need help?',
      description: 'Press the button below and a private channel will open just for you and our staff.',
      color: theme.get(guildId).primary,
      footer: 'One open ticket at a time, please.',
    }, {}, guildId);
  } else {
    embed = ui.card({
      icon: '🎫', title: title || 'Need help?', token: 'primary', guildId,
      desc: description || 'Press the button below and a private channel will open just for you and our staff.',
      hint: 'One open ticket at a time, please.',
    });
  }
  const components = [];
  if (Array.isArray(c.categories) && c.categories.length > 0) {
    components.push(new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId('ticket:cat_open')
        .setPlaceholder('Select a ticket category...')
        .addOptions(c.categories.slice(0, 25).map((cat) => {
          const opt = { label: String(cat.label || 'Support').slice(0, 100), value: String(cat.id) };
          if (cat.description) opt.description = String(cat.description).slice(0, 100);
          if (cat.emoji) opt.emoji = cat.emoji;
          return opt;
        }))
    ));
  } else {
    const btn = new ButtonBuilder()
      .setCustomId('ticket:open')
      .setLabel(c.buttonLabel || 'Create ticket')
      .setStyle(c.buttonStyle || ButtonStyle.Primary);
    if (c.buttonEmoji) btn.setEmoji(c.buttonEmoji);
    components.push(new ActionRowBuilder().addComponents(btn));
  }
  return { embeds: [embed], components };
}

const controlRow = (ticket) => new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId('ticket:close').setLabel('Close').setEmoji('🔒').setStyle(ButtonStyle.Danger),
  new ButtonBuilder().setCustomId('ticket:claim').setLabel(ticket?.claimed_by ? 'Claimed' : 'Claim').setEmoji('🙋').setStyle(ButtonStyle.Secondary).setDisabled(Boolean(ticket?.claimed_by))
);
const closedRow = () => new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId('ticket:reopen').setLabel('Reopen').setEmoji('🔓').setStyle(ButtonStyle.Success),
  new ButtonBuilder().setCustomId('ticket:transcript').setLabel('Transcript').setEmoji('📄').setStyle(ButtonStyle.Secondary),
  new ButtonBuilder().setCustomId('ticket:delete').setLabel('Delete').setEmoji('🗑️').setStyle(ButtonStyle.Danger)
);

async function logTo(guild, payload) {
  const id = cfg(guild.id).logChannel;
  if (!id) return;
  const ch = guild.channels.cache.get(id) || (await guild.channels.fetch(id).catch(() => null));
  if (ch?.isTextBased()) await ch.send({ allowedMentions: { parse: [] }, ...payload }).catch(() => {});
}

const openingLocks = new Set();

async function openTicket(client, guild, user, reason, catObj = null) {
  const lockKey = `${guild.id}:${user.id}`;
  if (openingLocks.has(lockKey)) {
    throw new UserError('Please wait', 'Your ticket is already being created.');
  }
  openingLocks.add(lockKey);
  try {
    const c = cfg(guild.id);
    if (c.blacklist.includes(user.id)) throw new UserError('You cannot open tickets', 'You have been blocked from opening tickets here.', 'Ask a moderator if you think this is a mistake.');
    const mine = openOf(guild.id, user.id);
    if (mine.length >= c.max) {
      throw new UserError('You already have a ticket', `Your open ticket is <#${mine[0].channel_id}>.`, 'Close it before opening another one.');
    }
    const me = guild.members.me;
    if (!me.permissions.has(P.ManageChannels)) throw new UserError('I need more permissions', 'I need **Manage Channels** to create tickets.');

    const num = db.prepare('SELECT COALESCE(MAX(num), 0) + 1 AS n FROM tickets WHERE guild_id = ?').get(guild.id).n;
    const rawParent = (c.categoryMode === 'per_category' && catObj?.channelCategoryId) ? catObj.channelCategoryId : c.category;
    const parentObj = rawParent ? (guild.channels.cache.get(rawParent) || (await guild.channels.fetch(rawParent).catch(() => null))) : null;
    const parent = parentObj?.type === ChannelType.GuildCategory ? parentObj.id : null;
    const rawStaff = (catObj?.staffRoleId) || c.staffRole;
    const staffRoleObj = rawStaff ? (guild.roles.cache.get(rawStaff) || (await guild.roles.fetch(rawStaff).catch(() => null))) : null;
    const activeStaffRole = staffRoleObj ? staffRoleObj.id : null;
    const base = [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles, P.EmbedLinks];
    const overwrites = [
      { id: guild.roles.everyone, deny: [P.ViewChannel] },
      { id: user.id, allow: base },
      { id: client.user.id, allow: [...base, P.ManageChannels, P.ManageMessages] },
    ];
    if (activeStaffRole) overwrites.push({ id: activeStaffRole, allow: [...base, P.ManageMessages] });

  const prefix = (c.channelPrefix || 'ticket-').toLowerCase().replace(/[^a-z0-9-_]/g, '').slice(0, 20) || 'ticket-';
  const channel = await guild.channels.create({
    name: `${prefix}${String(num).padStart(4, '0')}`,
    type: ChannelType.GuildText,
    parent,
    topic: `Ticket ${num} opened by ${user.tag} (${user.id})`,
    permissionOverwrites: overwrites,
    reason: `Ticket opened by ${user.tag}`,
  });

  db.prepare('INSERT INTO tickets (guild_id, num, channel_id, opener_id, reason, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(guild.id, num, channel.id, user.id, reason || null, 'open', Date.now());
  const ticket = byChannel(channel.id);

  const openEmbed = c.openEmbed
    ? buildCustomEmbed(c.openEmbed, {
        title: `🎫 Ticket ${num}`,
        description: `Hi {user}! Tell us what you need and someone will be with you soon.{note}`,
        color: theme.get(guild.id).primary,
        footer: 'Press Close when you are done.',
      }, {
        user: `<@${user.id}>`,
        username: user.username,
        num,
        note: reason ? `\n\n${truncate(reason, 1200)}` : '',
      }, guild.id)
    : ui.card({
        icon: '🎫', title: `Ticket ${num}`, token: 'primary', guild,
        desc: `Hi ${user.username}! Tell us what you need and someone will be with you soon.${reason ? `\n\n${truncate(reason, 1200)}` : ''}`,
        hint: 'Press Close when you are done.',
      });

  await channel.send({
    content: `<@${user.id}>${activeStaffRole ? ` <@&${activeStaffRole}>` : ''}`,
    allowedMentions: { users: [user.id], roles: activeStaffRole ? [activeStaffRole] : [] },
    embeds: [openEmbed],
    components: [controlRow(ticket)],
  });
  await logTo(guild, { embeds: [ui.card({ icon: '🎫', title: `Ticket ${num} opened`, desc: ui.kv([['By', `<@${user.id}>`], ['Channel', `<#${channel.id}>`], ['Note', reason ? truncate(reason, 200) : null]]), token: 'primary', guild })] });
  return { channel, ticket };
  } finally {
    openingLocks.delete(lockKey);
  }
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function buildTranscript(channel) {
  let all = [];
  let before;
  for (let i = 0; i < 10; i++) {
    const batch = await channel.messages.fetch({ limit: 100, before }).catch(() => null);
    if (!batch || !batch.size) break;
    all = all.concat([...batch.values()]);
    before = batch.last().id;
    if (batch.size < 100) break;
  }
  all.sort((a, b) => a.createdTimestamp - b.createdTimestamp);
  const rows = all.map((m) => {
    const files = [...m.attachments.values()].map((a) => `<a href="${esc(a.url)}">${esc(a.name)}</a>`).join(' ');
    const embeds = m.embeds.length ? `<em>[${m.embeds.length} embed]</em>` : '';
    return `<div class="m"><b>${esc(m.author.tag)}</b> <span>${new Date(m.createdTimestamp).toISOString().replace('T', ' ').slice(0, 19)} UTC</span><p>${esc(m.content).replace(/\n/g, '<br>')} ${embeds} ${files}</p></div>`;
  });
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(channel.name)}</title><style>
body{background:#fff7fb;font-family:system-ui,sans-serif;color:#4a3f55;max-width:760px;margin:24px auto;padding:0 16px}
h1{font-size:20px}.m{background:#fff;border-left:4px solid #aed9f7;border-radius:8px;padding:8px 12px;margin:8px 0}
.m span{color:#9a8fa8;font-size:12px;margin-left:6px}.m p{margin:4px 0 0}a{color:#7a6bd6}</style></head>
<body><h1>Transcript of #${esc(channel.name)}</h1><p>${all.length} messages</p>${rows.join('\n')}</body></html>`;
  return { file: new AttachmentBuilder(Buffer.from(html, 'utf8'), { name: `transcript-${channel.name}.html` }), count: all.length };
}

async function closeTicket(guild, ticket, closer, reason) {
  const channel = guild.channels.cache.get(ticket.channel_id);
  setStatus(ticket.id, 'closed');
  if (channel) await channel.permissionOverwrites.edit(ticket.opener_id, { SendMessages: false }).catch(() => {});
  await logTo(guild, { embeds: [ui.card({ icon: '🔒', title: `Ticket ${ticket.num} closed`, desc: ui.kv([['By', `<@${closer.id}>`], ['Opened by', `<@${ticket.opener_id}>`], ['Reason', reason]]), token: 'highlight', guild })] });
  return {
    embeds: [ui.card({ icon: '🔒', title: 'Ticket closed', desc: `Closed by <@${closer.id}>.${reason ? `\n**Reason:** ${truncate(reason, 300)}` : ''}`, hint: 'Reopen it, save a transcript, or delete the channel.', token: 'highlight', guild })],
    components: [closedRow()],
  };
}

async function reopenTicket(guild, ticket, by) {
  const channel = guild.channels.cache.get(ticket.channel_id);
  setStatus(ticket.id, 'open');
  if (channel) await channel.permissionOverwrites.edit(ticket.opener_id, { SendMessages: true }).catch(() => {});
  await logTo(guild, { embeds: [ui.card({ icon: '🔓', title: `Ticket ${ticket.num} reopened`, desc: `By <@${by.id}>.`, token: 'soft', guild })] });
  return { embeds: [ui.card({ icon: '🔓', title: 'Ticket reopened', desc: `<@${ticket.opener_id}> can chat again.`, token: 'soft', guild })], components: [controlRow(byChannel(ticket.channel_id))] };
}

/** Saves a transcript to the log channel, DMs the opener, then deletes the channel after a short delay. */
async function deleteTicket(client, guild, ticket, by) {
  const channel = guild.channels.cache.get(ticket.channel_id);
  if (channel) {
    const { file, count } = await buildTranscript(channel);
    await logTo(guild, { embeds: [ui.card({ icon: '🗑️', title: `Ticket ${ticket.num} deleted`, desc: ui.kv([['By', `<@${by.id}>`], ['Opened by', `<@${ticket.opener_id}>`], ['Messages saved', count]]), token: 'error', guild })], files: [file] });
    const opener = await client.users.fetch(ticket.opener_id).catch(() => null);
    if (opener) {
      const copy = await buildTranscript(channel);
      await opener.send({ embeds: [ui.card({ icon: '🎫', title: `Your ticket in ${guild.name} was closed`, desc: 'A copy of the conversation is attached.', token: 'primary', guild })], files: [copy.file] }).catch(() => {});
    }
  }
  setStatus(ticket.id, 'deleted');
  setTimeout(() => channel?.delete(`Ticket deleted by ${by.tag}`).catch(() => {}), 5000);
}

module.exports = {
  cfg, saveCfg, byChannel, openOf, openAll, setClaim, isStaff, panelMessage, controlRow, closedRow,
  openTicket, closeTicket, reopenTicket, deleteTicket, buildTranscript, logTo, defaults,
};
