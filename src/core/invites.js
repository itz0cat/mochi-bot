const { PermissionFlagsBits: P } = require('discord.js');
const { db, kv } = require('./db');
const { ts, mergeDeep } = require('./util');
const theme = require('./theme');
const ui = require('./ui');

const COLOR = theme.get().soft;
const defaults = { channel: null, log: true, minAge: 0, blacklist: [], ranks: [], countBots: false, countRejoins: false, countFake: false };
const cfg = (gid) => kv.obj(gid, 'invites', defaults);
const saveCfg = (gid, patch) => kv.set(gid, 'invites', mergeDeep(cfg(gid), patch));

// guildId -> Map(code -> { uses, inviterId, maxUses })
const cache = new Map();
const lastSnapshotAt = new Map();
const missingPermWarned = new Set();
const joinLocks = new Map(); // guildId -> Promise chain

function serializeGuild(guildId, fn) {
  const prev = joinLocks.get(guildId) || Promise.resolve();
  const next = prev.then(fn, fn);
  joinLocks.set(guildId, next.catch(() => {}));
  return next;
}

// One-time safe migration for invite_stats rows where fake joins previously lacked regular++
function migrateInviteStats() {
  if (kv.get('__global', 'invites_migrated_v2', false)) return;
  try {
    const rows = db.prepare('SELECT guild_id, inviter_id, COUNT(*) AS joins, SUM(fake) AS fakes, SUM(left) AS leaves FROM invite_members WHERE inviter_id IS NOT NULL GROUP BY guild_id, inviter_id').all();
    const upd = db.prepare(`
      INSERT INTO invite_stats (guild_id, user_id, regular, fake, leaves, bonus)
      VALUES (?, ?, ?, ?, ?, 0)
      ON CONFLICT (guild_id, user_id) DO UPDATE SET
        regular = MAX(regular, excluded.regular),
        fake = excluded.fake,
        leaves = excluded.leaves
    `);
    for (const r of rows) {
      upd.run(r.guild_id, r.inviter_id, r.joins || 0, r.fakes || 0, r.leaves || 0);
    }
    kv.set('__global', 'invites_migrated_v2', true);
  } catch (err) {
    console.error('[invites migration]', err);
  }
}
migrateInviteStats();

const statsOf = (gid, uid) => {
  const s = db.prepare('SELECT * FROM invite_stats WHERE guild_id = ? AND user_id = ?').get(gid, uid) || { regular: 0, fake: 0, leaves: 0, bonus: 0 };
  return { regular: s.regular, fake: s.fake, leaves: s.leaves, bonus: s.bonus, total: s.regular + s.bonus - s.leaves - s.fake };
};

const bump = (gid, uid, field, n = 1) => {
  db.prepare(`INSERT INTO invite_stats (guild_id, user_id, ${field}) VALUES (?, ?, ?)
              ON CONFLICT (guild_id, user_id) DO UPDATE SET ${field} = MAX(0, ${field} + ?)`).run(gid, uid, Math.max(0, n), n);
};

async function postLog(guild, embed) {
  const c = cfg(guild.id);
  if (!c.log || !c.channel) return;
  const ch = guild.channels.cache.get(c.channel) || (await guild.channels.fetch(c.channel).catch(() => null));
  if (ch?.isTextBased()) await ch.send({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => {});
}

async function warnMissingManageGuild(guild) {
  if (missingPermWarned.has(guild.id)) return;
  missingPermWarned.add(guild.id);
  await postLog(guild, ui.warn('Invite tracking paused', 'I need the **Manage Server** permission to see invite links and who invited new members.', { guild, hint: 'Give me Manage Server in Server Settings > Roles.' }));
}

async function snapshot(guild, { diffOffline = false } = {}) {
  if (!guild.members.me?.permissions.has(P.ManageGuild)) {
    await warnMissingManageGuild(guild);
    return null;
  }
  const invites = await guild.invites.fetch().catch(() => null);
  if (!invites) return null;

  const map = new Map();
  for (const inv of invites.values()) {
    map.set(inv.code, {
      uses: inv.uses ?? 0,
      inviterId: inv.inviterId ?? null,
      maxUses: inv.maxUses ?? 0,
    });
  }
  if (guild.vanityURLCode) {
    const v = await guild.fetchVanityData().catch(() => null);
    if (v) map.set('__vanity', { uses: v.uses ?? 0, inviterId: null, maxUses: 0 });
  }

  if (diffOffline) {
    const prevRows = db.prepare('SELECT code, uses, inviter_id FROM invite_codes WHERE guild_id = ?').all(guild.id);
    if (prevRows.length) {
      let offlineJoins = 0;
      const details = [];
      for (const prev of prevRows) {
        const cur = map.get(prev.code);
        if (cur && cur.uses > prev.uses) {
          const delta = cur.uses - prev.uses;
          offlineJoins += delta;
          details.push(`\`${prev.code}\`: +${delta}`);
        }
      }
      if (offlineJoins > 0) {
        await postLog(guild, ui.info('Offline invite summary', `**${offlineJoins}** join(s) occurred while offline (${details.slice(0, 8).join(', ')}).`, { guild }));
      }
    }
  }

  const now = Date.now();
  const upsertCode = db.prepare(`
    INSERT INTO invite_codes (guild_id, code, uses, inviter_id, max_uses, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (guild_id, code) DO UPDATE SET uses = excluded.uses, inviter_id = excluded.inviter_id, max_uses = excluded.max_uses, updated_at = excluded.updated_at
  `);
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM invite_codes WHERE guild_id = ?').run(guild.id);
    for (const [code, info] of map.entries()) {
      upsertCode.run(guild.id, code, info.uses, info.inviterId, info.maxUses, now);
    }
  });
  tx();

  cache.set(guild.id, map);
  lastSnapshotAt.set(guild.id, now);
  return { map, invites };
}

async function applyRanks(guild, inviterId) {
  const ranks = cfg(guild.id).ranks;
  if (!ranks.length) return;
  const { total } = statsOf(guild.id, inviterId);
  const member = await guild.members.fetch(inviterId).catch(() => null);
  if (!member) return;
  for (const r of ranks) {
    if (total >= r.count && !member.roles.cache.has(r.role) && guild.roles.cache.has(r.role)) {
      await member.roles.add(r.role, `Reached ${r.count} invites`).catch(() => {});
    }
  }
}

function recordJoinInDb({ guildId, memberId, accountCreatedAt, inviterId, code, usedVanity = false, isBot = false, now = Date.now() }) {
  const c = cfg(guildId);
  if (isBot && !c.countBots) {
    return { inviterId: null, code, fake: false, young: false, rejoin: false, blocked: false, skippedBot: true, why: 'bot ignored' };
  }
  const prior = db.prepare('SELECT * FROM invite_members WHERE guild_id = ? AND member_id = ?').get(guildId, memberId);
  const young = !c.countFake && c.minAge > 0 && now - accountCreatedAt < c.minAge * 86400000;
  const blocked = Boolean(inviterId && c.blacklist.includes(inviterId));
  const rejoin = Boolean(!c.countRejoins && prior && prior.left && prior.inviter_id && prior.inviter_id === inviterId);
  const fake = young || rejoin;

  db.prepare(`INSERT INTO invite_members (guild_id, member_id, inviter_id, code, joined_at, fake, left, young) VALUES (?, ?, ?, ?, ?, ?, 0, ?)
              ON CONFLICT (guild_id, member_id) DO UPDATE SET inviter_id = excluded.inviter_id, code = excluded.code, joined_at = excluded.joined_at, fake = excluded.fake, left = 0, young = excluded.young`)
    .run(guildId, memberId, inviterId, code || (usedVanity ? 'vanity' : null), now, fake ? 1 : 0, young ? 1 : 0);

  if (inviterId && !blocked) {
    bump(guildId, inviterId, 'regular', 1);
    if (young) bump(guildId, inviterId, 'fake', 1);
    else if (rejoin) {
      bump(guildId, inviterId, 'fake', 1);
      bump(guildId, inviterId, 'leaves', -1);
    }
  }
  const why = blocked ? 'blacklisted inviter' : young ? 'young account' : rejoin ? 'rejoin' : inviterId ? 'normal' : usedVanity ? 'vanity link' : 'unknown source';
  return { inviterId, code, fake, young, rejoin, blocked, why };
}

function recordLeaveInDb({ guildId, memberId }) {
  const row = db.prepare('SELECT * FROM invite_members WHERE guild_id = ? AND member_id = ?').get(guildId, memberId);
  if (!row || row.left) return null;
  db.prepare('UPDATE invite_members SET left = 1 WHERE guild_id = ? AND member_id = ?').run(guildId, memberId);
  const c = cfg(guildId);
  if (row.inviter_id && !c.blacklist.includes(row.inviter_id)) {
    bump(guildId, row.inviter_id, 'leaves', 1);
    if (row.young) {
      // Young joins were offset by fake=1 on join; offset on leave so total doesn't go negative.
      bump(guildId, row.inviter_id, 'fake', -1);
    }
  }
  return row;
}

async function onJoin(member) {
  const guild = member.guild;
  return serializeGuild(guild.id, async () => {
    const before = cache.get(guild.id) || new Map();
    const snap = await snapshot(guild);
    let code = null;
    let inviterId = null;
    let usedVanity = false;

    if (snap) {
      const { map: after, invites } = snap;
      for (const [c, info] of after) {
        if (c === '__vanity') {
          const prevUses = before.get('__vanity')?.uses ?? info.uses;
          if (info.uses > prevUses) usedVanity = true;
          continue;
        }
        const prevUses = before.get(c)?.uses ?? 0;
        if (info.uses > prevUses) {
          code = c;
          inviterId = info.inviterId || invites?.get(c)?.inviterId || null;
          break;
        }
      }
      // Only credit a vanished code if it had maxUses === 1 (or 1 use remaining)
      if (!code && !usedVanity) {
        for (const [c, prevInfo] of before.entries()) {
          if (c === '__vanity' || after.has(c)) continue;
          const isOneUse = prevInfo.maxUses === 1 || (prevInfo.maxUses > 0 && prevInfo.uses + 1 === prevInfo.maxUses);
          if (isOneUse) {
            code = c;
            inviterId = prevInfo.inviterId || null;
            break;
          }
        }
      }
      if (code && !inviterId) {
        const prev = db.prepare('SELECT inviter_id FROM invite_members WHERE guild_id = ? AND code = ? AND inviter_id IS NOT NULL LIMIT 1').get(guild.id, code);
        inviterId = prev?.inviter_id ?? null;
      }
    }

    const res = recordJoinInDb({
      guildId: guild.id,
      memberId: member.id,
      accountCreatedAt: member.user.createdTimestamp,
      inviterId,
      code,
      usedVanity,
      isBot: member.user.bot,
    });
    if (res.skippedBot) return res;

    if (inviterId && !res.blocked && (!res.young || res.rejoin)) {
      await applyRanks(guild, inviterId);
    }

    const who = inviterId
      ? `<@${inviterId}> (${statsOf(guild.id, inviterId).total} invites)`
      : usedVanity
        ? 'the vanity link'
        : 'unknown source';
    await postLog(guild, ui.card({
      icon: '📨', title: `${member.user.username} joined`, token: 'soft', guild,
      desc: `Invited by ${who}.${res.young ? '\n-# Counted as fake: the account is very new.' : ''}${res.rejoin ? '\n-# Rejoined member.' : ''}`,
      thumb: member.user.displayAvatarURL(),
    }));
    return res;
  });
}

async function onLeave(member) {
  const guild = member.guild;
  const row = recordLeaveInDb({ guildId: guild.id, memberId: member.id });
  if (!row) return;
  await postLog(guild, ui.card({
    icon: '👋', title: `${member.user.username} left`, token: 'highlight', guild,
    desc: row.inviter_id ? `They were invited by <@${row.inviter_id}>, who now has ${statsOf(guild.id, row.inviter_id).total} invites.` : 'Unknown inviter.',
    hint: `Joined ${ts(row.joined_at)}`,
  }));
}

module.exports = {
  cfg, saveCfg, statsOf, bump, snapshot, onJoin, onLeave, applyRanks,
  recordJoinInDb, recordLeaveInDb, cache, lastSnapshotAt, COLOR, defaults,
};
