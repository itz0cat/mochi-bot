const { ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits: P } = require('discord.js');
const { UserError } = require('../core/context');
const { chunk, ts, ID_RE } = require('../core/util');
const { paginate } = require('../core/pager');
const { db, kv } = require('../core/db');
const { owners } = require('../config');
const I = require('../core/invites');
const invitesImport = require('../components/invitesImport');
const theme = require('../core/theme');
const ui = require('../core/ui');

const COLOR = theme.get().soft;
const USER = { name: 'user', type: 'user', description: 'Defaults to you' };
const pub = (name, description, options, run) => ({ name, description, perms: [], options, run });
const adm = (name, group, description, options, run) => ({ name, group, description, perms: ['ManageGuild'], options, run });
const AMOUNT = { name: 'amount', type: 'int', required: true, min: 1, max: 10000, description: 'How many' };

module.exports = {
  category: { key: 'invites', label: 'Invites', emoji: '📨', desc: 'Invite tracking, leaderboard and reward roles', color: COLOR },
  commands: [{
    name: 'invites', description: 'Invite tracker',
    defaultSub: 'view',
    aliases: ['inv'],
    groups: { manage: 'Add or remove invites', rank: 'Reward roles for reaching invite counts', blacklist: 'Ignore invites from certain members', setup: 'Invite tracker setup' },
    subs: [
      pub('view', "See someone's invites", [USER], async (ctx) => {
        const u = ctx.user('user') || ctx.author;
        const s = I.statsOf(ctx.guild.id, u.id);
        await ctx.reply(ui.card({
          icon: '📨', title: `${u.username} has ${s.total} ${s.total === 1 ? 'invite' : 'invites'}`, color: COLOR, thumb: u.displayAvatarURL(),
          desc: ui.kv([['Joined', s.regular], ['Left', s.leaves], ['Fake', s.fake], ['Bonus', s.bonus]]),
        }));
      }),
      pub('inviter', 'See who invited a member', [USER], async (ctx) => {
        const u = ctx.user('user') || ctx.author;
        const row = db.prepare('SELECT * FROM invite_members WHERE guild_id = ? AND member_id = ?').get(ctx.guild.id, u.id);
        if (!row) throw new UserError('No record', `I do not know who invited ${u.username}.`, 'I only track people who joined after I was added.');
        await ctx.reply(ui.card({ icon: '📨', title: `${u.username} was invited by ${row.inviter_id ? '' : 'someone unknown'}`.trim(), desc: ui.kv([['Inviter', row.inviter_id ? `<@${row.inviter_id}>` : null], ['Link', row.code ? `\`${row.code}\`` : null], ['Joined', ts(row.joined_at)]]), color: COLOR }));
      }),
      pub('invited', 'See who a member invited', [USER], async (ctx) => {
        const u = ctx.user('user') || ctx.author;
        const rows = db.prepare('SELECT * FROM invite_members WHERE guild_id = ? AND inviter_id = ? ORDER BY joined_at DESC').all(ctx.guild.id, u.id);
        if (!rows.length) return ctx.reply(ui.card({ icon: '🌷', title: `${u.username} has not invited anyone yet`, desc: 'Share an invite link to get started.', color: COLOR }));
        await paginate(ctx, chunk(rows, 12).map((part) => ui.card({ icon: '📨', title: `People ${u.username} invited (${rows.length})`, desc: part.map((r) => `<@${r.member_id}> ${r.left ? '(left)' : ''}${r.fake ? ' (fake)' : ''}`).join('\n'), color: COLOR })));
      }),
      pub('leaderboard', 'The top inviters', [], async (ctx) => {
        const rows = db.prepare('SELECT *, (regular + bonus - leaves - fake) AS total FROM invite_stats WHERE guild_id = ? AND (regular + bonus - leaves - fake) > 0 ORDER BY total DESC LIMIT 50').all(ctx.guild.id);
        if (!rows.length) return ctx.reply(ui.card({ icon: '🌷', title: 'Nobody has invites yet', desc: 'Invite friends to claim the first spot!', color: COLOR }));
        const medals = ['🥇', '🥈', '🥉'];
        let n = 0;
        await paginate(ctx, chunk(rows, 10).map((part) => ui.card({ icon: '🏆', title: 'Invite leaderboard', desc: part.map((r) => `${medals[n] || `**${n + 1}.**`} <@${r.user_id}> with **${r.total}** ${(n++, '')}`).join('\n'), color: COLOR })));
      }),
      pub('codes', 'See the invite links someone created', [USER], async (ctx) => {
        const u = ctx.user('user') || ctx.author;
        const all = await ctx.guild.invites.fetch().catch(() => null);
        if (!all) throw new UserError('I cannot see invites', 'I need the **Manage Server** permission to list invite links.');
        const mine = [...all.values()].filter((i) => i.inviterId === u.id);
        await ctx.reply(ui.card({ icon: '🔗', title: `${u.username}'s links`, color: COLOR, desc: mine.length ? mine.slice(0, 15).map((i) => `\`${i.code}\` in <#${i.channelId}> with ${i.uses ?? 0} uses`).join('\n') : 'No active invite links.' }));
      }),
      pub('stats', 'Server-wide invite numbers', [], async (ctx) => {
        const t = db.prepare('SELECT COUNT(*) AS inviters, COALESCE(SUM(regular),0) AS regular, COALESCE(SUM(fake),0) AS fake, COALESCE(SUM(leaves),0) AS leaves FROM invite_stats WHERE guild_id = ?').get(ctx.guild.id);
        await ctx.reply(ui.card({ icon: '📊', title: 'Invite stats', color: COLOR, desc: ui.kv([['Inviters', t.inviters], ['Joins tracked', t.regular], ['Left since', t.leaves], ['Fake', t.fake]]) }));
      }),
      { ...pub('vanity', 'See how often the vanity link was used', [], async (ctx) => {
        const v = await ctx.guild.fetchVanityData().catch(() => null);
        if (!v?.code) throw new UserError('No vanity link', 'This server does not have a vanity URL.');
        await ctx.reply(ui.card({ icon: '✨', title: `discord.gg/${v.code}`, desc: `Used **${v.uses}** times.`, color: COLOR }));
      }) },
      adm('sync', null, 'Import existing invite uses as bonus (once per server)', [{ name: 'confirm', type: 'bool', description: 'Set true to add existing invite uses as bonus' }], async (ctx) => {
        const snap = await I.snapshot(ctx.guild);
        if (!snap) throw new UserError('I cannot see invites', 'I need the **Manage Server** permission to track invites.', 'Give me Manage Server, then run this again.');
        if (!ctx.bool('confirm')) {
          return ctx.reply(ui.info('Invite cache refreshed', `Tracking **${snap.map.size}** links.\n\nTo import existing invite uses as bonus invites, run \`/invites sync confirm:true\`.\n-# Note: Discord does not expose past leaves, so synced counts reflect total historical uses.`, { guild: ctx.guild }));
        }
        if (kv.get(ctx.guild.id, 'invites_synced_v1', false)) {
          throw new UserError('Already synced', 'Existing invite uses were already imported once for this server.', 'Use /invites import to adjust counts manually.');
        }
        const byInviter = new Map();
        for (const info of snap.map.values()) {
          if (!info.inviterId || !info.uses) continue;
          byInviter.set(info.inviterId, (byInviter.get(info.inviterId) || 0) + info.uses);
        }
        for (const [uid, uses] of byInviter) I.bump(ctx.guild.id, uid, 'bonus', uses);
        kv.set(ctx.guild.id, 'invites_synced_v1', true);
        await ctx.reply(ui.ok('Invite history synced', `Added existing invite uses as bonus for **${byInviter.size}** inviter(s).\n-# Note: past leaves cannot be known retroactively.`, { guild: ctx.guild }));
      }),
      adm('import', null, 'Import invite counts from CSV or JSON (user_id,count)', [{ name: 'file', type: 'file', required: true, description: 'CSV or JSON file (max 256 KB)' }], async (ctx) => {
        if (!ctx.me.permissions.has(P.Administrator)) throw new UserError('Administrator required', 'Only server administrators can import invite counts.');
        const file = ctx.interaction?.options?.getAttachment?.('file') || ctx.message?.attachments?.first();
        if (!file) throw new UserError('Missing file', 'Attach a `.csv` or `.json` file.');
        if (file.size > 262_144) throw new UserError('File too large', 'Import file must be 256 KB or smaller.');
        const res = await fetch(file.url).catch(() => null);
        if (!res || !res.ok) throw new UserError('Download failed', 'Could not download the uploaded file.');
        const raw = await res.text();
        const entries = [];
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            for (const row of parsed) {
              const uid = String(row.user_id || row.userId || row.id || '').trim();
              const cnt = Number(row.count ?? row.invites ?? row.total);
              if (ID_RE.test(uid) && Number.isFinite(cnt)) entries.push({ userId: uid, targetTotal: Math.trunc(cnt) });
            }
          } else if (parsed && typeof parsed === 'object') {
            for (const [k, v] of Object.entries(parsed)) {
              if (ID_RE.test(k) && Number.isFinite(Number(v))) entries.push({ userId: k, targetTotal: Math.trunc(Number(v)) });
            }
          }
        } catch {
          for (const line of raw.split(/\r?\n/)) {
            const clean = line.trim();
            if (!clean || /^user_?id/i.test(clean)) continue;
            const [uidRaw, cntRaw] = clean.split(/[,;\t]/).map((s) => s.trim().replace(/^"|"$/g, ''));
            if (ID_RE.test(uidRaw || '') && Number.isFinite(Number(cntRaw))) {
              entries.push({ userId: uidRaw, targetTotal: Math.trunc(Number(cntRaw)) });
            }
          }
        }
        if (!entries.length) throw new UserError('No valid rows found', 'Expected `user_id,count` CSV lines or JSON with valid Discord user IDs.');
        const items = entries.map((e) => {
          const cur = I.statsOf(ctx.guild.id, e.userId).total;
          return { userId: e.userId, targetTotal: e.targetTotal, curTotal: cur, delta: e.targetTotal - cur };
        });
        const jobId = invitesImport.createPending(ctx.guild.id, ctx.author.id, items);
        const preview = items.slice(0, 10).map((x) => `• <@${x.userId}>: **${x.curTotal}** → **${x.targetTotal}** (${x.delta >= 0 ? `+${x.delta}` : x.delta})`).join('\n');
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId(`invites_import:confirm:${jobId}`).setLabel(`Confirm Import (${items.length})`).setStyle(ButtonStyle.Success)
        );
        await ctx.reply({
          embeds: [ui.info('Invite Import Preview', `${preview}${items.length > 10 ? `\n...and **${items.length - 10}** more.` : ''}`, { guild: ctx.guild })],
          components: [row],
        }, { ephemeral: true });
      }),
      adm('compare', null, 'Compare Kat top 10 inviters against a pasted list', [{ name: 'list', type: 'string', required: true, rest: true, description: 'Paste lines like "user_id,count" or "@user 12"' }], async (ctx) => {
        const pasted = ctx.str('list');
        const other = new Map();
        for (const line of pasted.split(/\r?\n|;/)) {
          const m = line.match(/(\d{15,22})\D+(-?\d+)/);
          if (m) other.set(m[1], Number(m[2]));
        }
        const top = db.prepare('SELECT user_id, (regular + bonus - leaves - fake) AS total FROM invite_stats WHERE guild_id = ? ORDER BY total DESC LIMIT 10').all(ctx.guild.id);
        const lines = top.length
          ? top.map((r, i) => `**${i + 1}.** <@${r.user_id}> — Kat: **${r.total}** | Pasted: **${other.has(r.user_id) ? other.get(r.user_id) : 'n/a'}**`)
          : ['No invite stats recorded yet.'];
        await ctx.reply(ui.card({ icon: '📊', title: 'Invite Comparison (Top 10)', desc: lines.join('\n'), token: 'soft', guild: ctx.guild }));
      }),
      adm('status', null, 'Check invite tracking health in this server', [], async (ctx) => {
        const hasPerm = ctx.guild.members.me?.permissions.has(P.ManageGuild);
        const cached = I.cache.get(ctx.guild.id)?.size ?? 0;
        const lastSnap = I.lastSnapshotAt.get(ctx.guild.id);
        const totalJoins = db.prepare('SELECT COUNT(*) AS n FROM invite_members WHERE guild_id = ?').get(ctx.guild.id).n;
        const unknownJoins = db.prepare('SELECT COUNT(*) AS n FROM invite_members WHERE guild_id = ? AND inviter_id IS NULL').get(ctx.guild.id).n;
        await ctx.reply(ui.card({
          icon: '🩺',
          title: 'Invite Tracker Status',
          token: hasPerm ? 'soft' : 'warn',
          guild: ctx.guild,
          desc: ui.kv([
            ['Manage Server permission', hasPerm ? '✅ Yes' : '❌ Missing (tracking paused)'],
            ['Cached invites', cached],
            ['Last snapshot', lastSnap ? ts(lastSnap) : 'Not yet'],
            ['Tracked joins', totalJoins],
            ['Unknown-source joins', unknownJoins],
          ]),
        }));
      }),
      adm('debug', null, 'Show last 10 join attributions (owner only)', [], async (ctx) => {
        if (ctx.guild.ownerId !== ctx.author.id && !owners.includes(ctx.author.id)) {
          throw new UserError('Owner only', 'Only the server owner or bot owner can run `/invites debug`.');
        }
        const rows = db.prepare('SELECT * FROM invite_members WHERE guild_id = ? ORDER BY joined_at DESC LIMIT 10').all(ctx.guild.id);
        const lines = rows.length
          ? rows.map((r) => `• <@${r.member_id}> | code: \`${r.code || 'none'}\` | inviter: ${r.inviter_id ? `<@${r.inviter_id}>` : 'unknown'} | fake: **${r.fake ? 'yes' : 'no'}** (${r.young ? 'young' : r.fake ? 'rejoin' : 'normal'})`)
          : ['No join records yet.'];
        await ctx.reply(ui.card({ icon: '🔍', title: 'Last 10 Join Attributions', desc: lines.join('\n'), token: 'primary', guild: ctx.guild }), { ephemeral: true });
      }),
      adm('settings', null, 'See invite tracker settings', [], async (ctx) => {
        const c = I.cfg(ctx.guild.id);
        await ctx.reply(ui.card({ icon: '📨', title: 'Invite tracker settings', color: COLOR, desc: ui.kv([['Log channel', c.channel ? `<#${c.channel}>` : 'Not set'], ['Join and leave messages', c.log ? 'On' : 'Off'], ['Fake after', c.minAge ? `accounts younger than ${c.minAge} days` : 'Off'], ['Reward roles', c.ranks.length], ['Ignored inviters', c.blacklist.length]]) }));
      }),

      adm('add', 'manage', 'Give someone bonus invites', [{ name: 'user', type: 'user', required: true, description: 'Who' }, AMOUNT], async (ctx) => {
        I.bump(ctx.guild.id, ctx.user('user').id, 'bonus', ctx.int('amount'));
        await I.applyRanks(ctx.guild, ctx.user('user').id);
        await ctx.reply(ui.ok('Bonus invites added', `${ctx.user('user')} now has **${I.statsOf(ctx.guild.id, ctx.user('user').id).total}** invites.`));
      }),
      adm('remove', 'manage', 'Take bonus invites away', [{ name: 'user', type: 'user', required: true, description: 'Who' }, AMOUNT], async (ctx) => {
        I.bump(ctx.guild.id, ctx.user('user').id, 'bonus', -ctx.int('amount'));
        await ctx.reply(ui.ok('Bonus invites removed', `${ctx.user('user')} now has **${I.statsOf(ctx.guild.id, ctx.user('user').id).total}** invites.`));
      }),
      adm('reset', 'manage', "Reset one member's invites to zero", [{ name: 'user', type: 'user', required: true, description: 'Who' }], async (ctx) => {
        db.prepare('DELETE FROM invite_stats WHERE guild_id = ? AND user_id = ?').run(ctx.guild.id, ctx.user('user').id);
        await ctx.reply(ui.ok('Invites reset', `${ctx.user('user')} is back to zero.`));
      }),
      adm('resetall', 'manage', 'Reset everyone to zero', [{ name: 'confirm', type: 'bool', required: true, description: 'Set to true to confirm' }], async (ctx) => {
        if (!ctx.bool('confirm')) throw new UserError('Cancelled', 'Nothing was reset.', 'Run it again with confirm set to true.');
        db.prepare('DELETE FROM invite_stats WHERE guild_id = ?').run(ctx.guild.id);
        await ctx.reply(ui.ok('All invites reset', 'The leaderboard is clean.'));
      }),

      adm('set', 'rank', 'Give a role when someone reaches an invite count', [{ name: 'role', type: 'role', required: true, description: 'The reward role' }, { name: 'count', type: 'int', required: true, min: 1, max: 10000, description: 'Invites needed' }], async (ctx) => {
        const c = I.cfg(ctx.guild.id);
        I.saveCfg(ctx.guild.id, { ranks: c.ranks.filter((r) => r.role !== ctx.role('role').id).concat({ role: ctx.role('role').id, count: ctx.int('count') }).sort((a, b) => a.count - b.count) });
        await ctx.reply(ui.ok('Reward role saved', `${ctx.role('role')} is given at **${ctx.int('count')}** invites.`));
      }),
      adm('remove', 'rank', 'Stop rewarding a role', [{ name: 'role', type: 'role', required: true, description: 'The reward role' }], async (ctx) => {
        const c = I.cfg(ctx.guild.id);
        if (!c.ranks.some((r) => r.role === ctx.role('role').id)) throw new UserError('Not a reward role', `${ctx.role('role')} is not an invite reward.`);
        I.saveCfg(ctx.guild.id, { ranks: c.ranks.filter((r) => r.role !== ctx.role('role').id) });
        await ctx.reply(ui.ok('Reward role removed', `${ctx.role('role')} is no longer given.`));
      }),
      adm('list', 'rank', 'See invite reward roles', [], async (ctx) => {
        const c = I.cfg(ctx.guild.id);
        await ctx.reply(ui.card({ icon: '🎖️', title: 'Invite rewards', color: COLOR, desc: c.ranks.length ? c.ranks.map((r) => `**${r.count}** invites: <@&${r.role}>`).join('\n') : 'No reward roles yet.', hint: 'Add one with /invites rank set.' }));
      }),

      adm('add', 'blacklist', "Stop counting a member's invites", [{ name: 'user', type: 'user', required: true, description: 'Who' }], async (ctx) => {
        const c = I.cfg(ctx.guild.id);
        if (!c.blacklist.includes(ctx.user('user').id)) c.blacklist.push(ctx.user('user').id);
        I.saveCfg(ctx.guild.id, { blacklist: c.blacklist });
        await ctx.reply(ui.ok('Invites ignored', `${ctx.user('user')} will not earn invites from now on.`));
      }),
      adm('remove', 'blacklist', 'Count a member\'s invites again', [{ name: 'user', type: 'user', required: true, description: 'Who' }], async (ctx) => {
        const c = I.cfg(ctx.guild.id);
        I.saveCfg(ctx.guild.id, { blacklist: c.blacklist.filter((x) => x !== ctx.user('user').id) });
        await ctx.reply(ui.ok('Invites counted again', `${ctx.user('user')} earns invites again.`));
      }),
      adm('list', 'blacklist', 'See ignored inviters', [], async (ctx) => {
        const c = I.cfg(ctx.guild.id);
        await ctx.reply(ui.card({ icon: '🚫', title: 'Ignored inviters', desc: c.blacklist.length ? c.blacklist.map((id) => `<@${id}>`).join('\n') : 'Nobody is ignored.', color: COLOR }));
      }),

      adm('channel', 'setup', 'Choose where join and leave messages go', [{ name: 'channel', type: 'channel', channelTypes: ['text', 'news'], description: 'Leave empty to turn off' }], async (ctx) => {
        const ch = ctx.chan('channel');
        I.saveCfg(ctx.guild.id, { channel: ch ? ch.id : null, log: Boolean(ch) });
        await ctx.reply(ch ? ui.ok('Invite log set', `I will post who invited each member in ${ch}.`, 'Make sure I have Manage Server so I can track links.') : ui.ok('Invite log turned off'));
      }),
      adm('log', 'setup', 'Turn join and leave messages on or off', [{ name: 'enabled', type: 'bool', required: true, description: 'On or off' }], async (ctx) => {
        I.saveCfg(ctx.guild.id, { log: ctx.bool('enabled') });
        await ctx.reply(ui.ok(ctx.bool('enabled') ? 'Join messages on' : 'Join messages off', ctx.bool('enabled') && !I.cfg(ctx.guild.id).channel ? 'Pick a channel with /invites setup channel.' : undefined));
      }),
      adm('minage', 'setup', 'Count accounts younger than N days as fake', [{ name: 'days', type: 'int', required: true, min: 0, max: 365, description: '0 turns it off' }], async (ctx) => {
        I.saveCfg(ctx.guild.id, { minAge: ctx.int('days') });
        await ctx.reply(ui.ok(ctx.int('days') ? 'Fake detection on' : 'Fake detection off', ctx.int('days') ? `Accounts younger than **${ctx.int('days')}** days count as fake invites.` : undefined));
      }),
    ],
  }],
};
