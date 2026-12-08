const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  PermissionFlagsBits: P,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');
const { categories, commands, aliases, hint } = require('../core/registry');
const { respond, UserError } = require('../core/context');
const { can } = require('../core/perms');
const { truncate, chunk } = require('../core/util');
const { kv, db } = require('../core/db');
const { defaultPrefix } = require('../config');
const theme = require('../core/theme');
const ui = require('../core/ui');

const PAGE_SIZE = 7;
const SESSION_TTL = 15 * 60_000;
const sessions = new Map(); // id -> { userId, guildId, prefix, showAll, catKey, page, createdAt }

setInterval(() => {
  const cut = Date.now() - SESSION_TTL;
  for (const [k, s] of sessions) if (s.createdAt < cut) sessions.delete(k);
}, 300_000).unref();

function isStaff(member) {
  if (!member) return false;
  return Boolean(
    member.permissions?.has(P.ManageGuild) ||
    member.permissions?.has(P.ModerateMembers) ||
    member.permissions?.has(P.Administrator)
  );
}

function canRunEntry(member, def, sub) {
  if (def.hidden) return false;
  const perms = sub?.perms ?? def.perms ?? [];
  if (!perms.length) return true;
  if (!member) return false;
  return can(member, perms);
}

function visibleEntries(member, catKey, showAll = false) {
  const cat = categories.get(catKey);
  if (!cat) return [];
  const out = [];
  for (const def of commands.values()) {
    if (def.hidden || def.cat?.key !== catKey) continue;
    if (def.subs) {
      for (const s of def.subs) {
        if (!showAll && !canRunEntry(member, def, s)) continue;
        out.push({ usage: s.usage, args: hint(s.options), description: s.description, def, sub: s });
      }
    } else {
      if (!showAll && !canRunEntry(member, def, null)) continue;
      out.push({ usage: def.usage, args: hint(def.options), description: def.description, def, sub: null });
    }
  }
  return out;
}

function createSession({ userId, guild, prefix = defaultPrefix }) {
  const sid = Math.random().toString(36).slice(2, 9);
  sessions.set(sid, {
    userId,
    guildId: guild?.id || null,
    prefix,
    showAll: false,
    catKey: 'overview',
    page: 0,
    createdAt: Date.now(),
  });
  return sid;
}

function navComponents(sid, s, member) {
  const staff = isStaff(member);
  const btns = [];
  if (staff) {
    btns.push(new ButtonBuilder().setCustomId(`help:started:${sid}`).setLabel('Get started').setStyle(ButtonStyle.Success));
  }
  btns.push(new ButtonBuilder().setCustomId(`help:cat:moderation:${sid}`).setLabel('Moderation').setStyle(ButtonStyle.Secondary));
  btns.push(new ButtonBuilder().setCustomId(`help:cat:ticket:${sid}`).setLabel('Tickets').setStyle(ButtonStyle.Secondary));
  btns.push(new ButtonBuilder().setCustomId(`help:all:${sid}`).setLabel('Browse all').setStyle(ButtonStyle.Primary));
  btns.push(new ButtonBuilder().setCustomId(`help:search:${sid}`).setLabel('Search').setStyle(ButtonStyle.Secondary));

  const cats = [...categories.values()].filter((c) => visibleEntries(member, c.key, s.showAll).length > 0);
  const options = [
    { label: 'Home', value: 'overview', description: 'Main help menu', default: s.catKey === 'overview' },
    ...cats.map((c) => ({
      label: c.label,
      value: c.key,
      emoji: c.emoji,
      description: truncate(c.desc, 100),
      default: s.catKey === c.key,
    })),
  ].slice(0, 25);

  const rows = [
    new ActionRowBuilder().addComponents(...btns.slice(0, 5)),
    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder().setCustomId(`help:menu:${sid}`).setPlaceholder('Pick a category').addOptions(options)
    ),
  ];

  if (s.catKey !== 'overview' && s.catKey !== 'started' && s.catKey !== 'all') {
    const entries = visibleEntries(member, s.catKey, s.showAll);
    const totalPages = Math.max(1, Math.ceil(entries.length / PAGE_SIZE));
    const pageRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`help:prev:${sid}`).setLabel('Prev').setStyle(ButtonStyle.Secondary).setDisabled(s.page <= 0),
      new ButtonBuilder().setCustomId(`help:page:${sid}`).setLabel(`Page ${s.page + 1} / ${totalPages}`).setStyle(ButtonStyle.Secondary).setDisabled(true),
      new ButtonBuilder().setCustomId(`help:next:${sid}`).setLabel('Next').setStyle(ButtonStyle.Secondary).setDisabled(s.page >= totalPages - 1)
    );
    if (staff) {
      pageRow.addComponents(
        new ButtonBuilder()
          .setCustomId(`help:showall:${sid}`)
          .setLabel(s.showAll ? 'Hide admin cmds' : 'Show all')
          .setStyle(s.showAll ? ButtonStyle.Primary : ButtonStyle.Secondary)
      );
    }
    rows.push(pageRow);
  } else if (s.catKey === 'all') {
    const all = [...categories.values()].flatMap((c) => visibleEntries(member, c.key, s.showAll));
    const totalPages = Math.max(1, Math.ceil(all.length / PAGE_SIZE));
    const pageRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`help:prev:${sid}`).setLabel('Prev').setStyle(ButtonStyle.Secondary).setDisabled(s.page <= 0),
      new ButtonBuilder().setCustomId(`help:page:${sid}`).setLabel(`Page ${s.page + 1} / ${totalPages}`).setStyle(ButtonStyle.Secondary).setDisabled(true),
      new ButtonBuilder().setCustomId(`help:next:${sid}`).setLabel('Next').setStyle(ButtonStyle.Secondary).setDisabled(s.page >= totalPages - 1)
    );
    if (staff) {
      pageRow.addComponents(
        new ButtonBuilder()
          .setCustomId(`help:showall:${sid}`)
          .setLabel(s.showAll ? 'Hide admin cmds' : 'Show all')
          .setStyle(s.showAll ? ButtonStyle.Primary : ButtonStyle.Secondary)
      );
    }
    rows.push(pageRow);
  }

  return rows;
}

function renderHome(client, sid, s, member) {
  const t = theme.get(s.guildId);
  const embed = ui.card({
    title: `${client.user.username} Help`,
    desc: [
      `Use \`/help\` or \`${s.prefix}help\`. Run \`/help command:<name>\` for details.`,
      `Only commands you can run are shown${isStaff(member) ? ' (toggle **Show all** inside any category).' : '.'}`,
    ].join('\n'),
    color: t.primary,
    footer: 'Pick a category below or search by keyword',
  });
  return { embeds: [embed], components: navComponents(sid, s, member) };
}

function renderCategory(client, sid, s, member) {
  const cat = categories.get(s.catKey);
  if (!cat) return renderHome(client, sid, { ...s, catKey: 'overview' }, member);
  const entries = visibleEntries(member, s.catKey, s.showAll);
  const pages = chunk(entries, PAGE_SIZE);
  const totalPages = Math.max(1, pages.length);
  s.page = Math.min(Math.max(0, s.page), totalPages - 1);
  const slice = pages[s.page] || [];

  const lines = slice.length
    ? slice.map((e) => `**${e.usage}**${e.args ? ` \`${e.args}\`` : ''} — ${truncate(e.description, 85)}`)
    : ['No commands available for your permissions in this category.'];

  const embed = ui.card({
    icon: cat.emoji,
    title: `${cat.label} (${entries.length})`,
    desc: lines.join('\n'),
    color: theme.get(s.guildId).categoryColor(cat.key),
    footer: `Page ${s.page + 1} of ${totalPages} • <required> [optional]`,
  });
  return { embeds: [embed], components: navComponents(sid, s, member) };
}

function renderAll(client, sid, s, member) {
  const entries = [...categories.values()].flatMap((c) => visibleEntries(member, c.key, s.showAll));
  const pages = chunk(entries, PAGE_SIZE);
  const totalPages = Math.max(1, pages.length);
  s.page = Math.min(Math.max(0, s.page), totalPages - 1);
  const slice = pages[s.page] || [];

  const lines = slice.map((e) => `**${e.usage}** — ${truncate(e.description, 80)}`);
  const embed = ui.card({
    icon: '📚',
    title: `All Available Commands (${entries.length})`,
    desc: lines.join('\n') || 'No commands available.',
    color: theme.get(s.guildId).primary,
    footer: `Page ${s.page + 1} of ${totalPages}`,
  });
  return { embeds: [embed], components: navComponents(sid, s, member) };
}

function renderChecklist(guild, sid, s, member) {
  if (!guild) return renderHome(member.client, sid, { ...s, catKey: 'overview' }, member);
  const gid = guild.id;
  const ticketCfg = kv.get(gid, 'ticket', {});
  const logsCfg = kv.get(gid, 'logs', {});
  const automodCfg = kv.get(gid, 'automod', {});
  const welcomeCfg = kv.get(gid, 'welcome', {});
  const verifyCfg = kv.get(gid, 'verification', {});
  const themeCfg = kv.get(gid, 'theme', null);

  const hasFilters = Object.values(automodCfg?.filters || {}).some((f) => f?.on);
  let hasBuild = false;
  try {
    hasBuild = Boolean(db.prepare("SELECT 1 FROM build_runs WHERE guild_id = ? AND status = 'applied' LIMIT 1").get(gid));
  } catch {}
  const items = [
    { done: hasBuild, label: 'AI server build', fix: '/build prompt' },
    { done: Boolean(ticketCfg?.panelChannel && ticketCfg?.staffRole), label: 'Ticket panel', fix: '/ticket wizard' },
    { done: Boolean(logsCfg?.channel || Object.keys(logsCfg?.routes || {}).length), label: 'Log channel', fix: '/log setup' },
    { done: Boolean(hasFilters || automodCfg?.antinuke?.on), label: 'AutoMod & Anti-Nuke', fix: '/automod wizard' },
    { done: Boolean(welcomeCfg?.on && welcomeCfg?.channel), label: 'Welcome messages', fix: '/config welcome' },
    { done: Boolean(verifyCfg?.channelId && (verifyCfg?.roleId || verifyCfg?.mode === 'default')), label: 'Verification', fix: '/verification wizard' },
    { done: Boolean(themeCfg), label: 'Server theme', fix: '/theme set' },
  ];

  const doneCount = items.filter((x) => x.done).length;
  const desc = items.map((x) => `${x.done ? '[x]' : '[ ]'} **${x.label}** — \`${x.fix}\``).join('\n');

  const embed = ui.card({
    title: `Get Started (${doneCount}/${items.length} ready)`,
    desc,
    color: theme.get(gid).soft,
    footer: 'Run any command above to configure that module',
  });
  return { embeds: [embed], components: navComponents(sid, s, member) };
}

function commandDetail(client, query, guild, prefix = defaultPrefix) {
  const q = String(query || '').toLowerCase().replace(/^[/.!]/, '').trim();
  const parts = q.split(/\s+/);
  const def = commands.get(parts[0]) || aliases.get(parts[0]);
  if (!def || def.hidden) {
    return ui.err('Command not found', `No command named \`${truncate(q, 32)}\` was found.`, `Use \`${prefix}help\` to browse all commands.`);
  }
  const sub = parts[1] && def.subs ? def.subs.find((s) => s.name === parts[1] || (s.group && `${s.group} ${s.name}` === parts.slice(1).join(' '))) : null;
  const target = sub || def;
  const usage = sub ? sub.usage : (def.subs ? `/${def.name} <subcommand>` : `/${def.name}`);
  const optsHint = hint(target.options || []);
  const ex1 = `${prefix}${usage.slice(1)}${optsHint ? ` ${optsHint}` : ''}`;
  const ex2 = `${usage}${optsHint ? ` ${optsHint}` : ''}`;
  const perms = (target.perms ?? def.perms ?? []).join(', ') || 'Everyone';
  const aliasList = (def.aliases || []).map((a) => `\`${prefix}${a}\``).join(', ') || 'None';
  const cooldown = target.cooldown ? `${target.cooldown}s` : 'None';
  const related = [...commands.values()]
    .filter((c) => !c.hidden && c.cat?.key === def.cat?.key && c.name !== def.name)
    .slice(0, 4)
    .map((c) => `\`/${c.name}\``)
    .join(', ') || 'None';

  return ui.card({
    icon: def.cat?.emoji || 'ℹ️',
    title: `${usage}`,
    desc: target.description || def.description,
    color: theme.get(guild?.id).categoryColor(def.cat?.key),
    fields: [
      { name: 'Usage', value: `\`${usage}${optsHint ? ` ${optsHint}` : ''}\``, inline: false },
      { name: 'Examples', value: `• \`${ex1}\`\n• \`${ex2}\``, inline: false },
      { name: 'Permissions', value: perms, inline: true },
      { name: 'Cooldown', value: cooldown, inline: true },
      { name: 'Aliases', value: aliasList, inline: true },
      { name: 'Related', value: related, inline: false },
    ],
    footer: '<required> [optional]',
  });
}

function overview(client, userId, prefix = defaultPrefix, guild = null, member = null) {
  const sid = createSession({ userId, guild, prefix });
  const s = sessions.get(sid);
  return renderHome(client, sid, s, member);
}

function search(client, query, userId, guild = null, member = null, prefix = defaultPrefix) {
  const q = query.toLowerCase().replace(/^[/.!]/, '').trim();
  const direct = [...categories.values()].find((c) => c.key === q || c.label.toLowerCase() === q);
  const sid = createSession({ userId, guild, prefix });
  const s = sessions.get(sid);
  if (direct) {
    s.catKey = direct.key;
    return renderCategory(client, sid, s, member);
  }
  const cmdHit = commands.get(q.split(/\s+/)[0]) || aliases.get(q.split(/\s+/)[0]);
  if (cmdHit && !cmdHit.hidden) {
    return { embeds: [commandDetail(client, q, guild, prefix)], components: navComponents(sid, s, member) };
  }
  const hits = [...categories.values()]
    .flatMap((c) => visibleEntries(member, c.key, isStaff(member)))
    .filter((e) => e.usage.includes(q) || e.description.toLowerCase().includes(q));
  if (!hits.length) {
    return {
      embeds: [ui.err('No match', `Nothing matches "${truncate(query, 40)}".`, 'Try another keyword or pick a category below.', { guild })],
      components: navComponents(sid, s, member),
    };
  }
  const lines = hits.slice(0, 8).map((e) => `**${e.usage}** — ${truncate(e.description, 80)}`);
  return {
    embeds: [ui.card({ icon: '🔎', title: `Results for "${truncate(query, 30)}"`, desc: lines.join('\n'), token: 'primary', guild })],
    components: navComponents(sid, s, member),
  };
}

module.exports = {
  id: 'help',
  overview,
  search,
  commandDetail,
  async run(client, i) {
    try {
      const parts = i.customId.split(':');
      const action = parts[1];
      const sid = parts[parts.length - 1];
      const s = sessions.get(sid);

      if (!s || Date.now() - s.createdAt > SESSION_TTL) {
        return respond(i, ui.warn('This menu expired, run /help again.', 'Help menus expire after 15 minutes.', { guild: i.guild }));
      }
      if (i.user.id !== s.userId) {
        return respond(i, ui.warn('That menu is not yours', 'Run /help to open your own menu.', { guild: i.guild }));
      }

      if (action === 'menu') {
        const val = i.values?.[0] || 'overview';
        s.catKey = val;
        s.page = 0;
        return i.update(val === 'overview' ? renderHome(client, sid, s, i.member) : renderCategory(client, sid, s, i.member));
      }
      if (action === 'cat') {
        s.catKey = parts[2];
        s.page = 0;
        return i.update(renderCategory(client, sid, s, i.member));
      }
      if (action === 'all') {
        s.catKey = 'all';
        s.page = 0;
        return i.update(renderAll(client, sid, s, i.member));
      }
      if (action === 'started') {
        s.catKey = 'started';
        return i.update(renderChecklist(i.guild, sid, s, i.member));
      }
      if (action === 'prev') {
        s.page = Math.max(0, s.page - 1);
        return i.update(s.catKey === 'all' ? renderAll(client, sid, s, i.member) : renderCategory(client, sid, s, i.member));
      }
      if (action === 'next') {
        s.page += 1;
        return i.update(s.catKey === 'all' ? renderAll(client, sid, s, i.member) : renderCategory(client, sid, s, i.member));
      }
      if (action === 'showall') {
        if (!isStaff(i.member)) throw new UserError('Staff only', 'Only staff members can toggle hidden admin commands.');
        s.showAll = !s.showAll;
        s.page = 0;
        return i.update(s.catKey === 'all' ? renderAll(client, sid, s, i.member) : renderCategory(client, sid, s, i.member));
      }
      if (action === 'search') {
        const modal = new ModalBuilder().setCustomId(`help:search_m:${sid}`).setTitle('Search Commands').addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder().setCustomId('q').setLabel('Command name or keyword').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(50)
          )
        );
        return i.showModal(modal);
      }
      if (action === 'search_m') {
        const q = i.fields.getTextInputValue('q').trim();
        return i.update(search(client, q, i.user.id, i.guild, i.member, s.prefix));
      }
    } catch (err) {
      if (err instanceof UserError) return respond(i, ui.err(err.title, err.desc, err.hint, { guild: i.guild }));
      console.error('[help component]', err);
      return respond(i, ui.warn('This menu expired, run /help again.', 'Something went wrong updating the menu.', { guild: i.guild }));
    }
  },
};
