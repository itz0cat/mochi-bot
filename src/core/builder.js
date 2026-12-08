const { ChannelType, PermissionFlagsBits: P, EmbedBuilder } = require('discord.js');
const { db, kv } = require('./db');
const { sleep } = require('./util');
const { DANGEROUS_PERMS, validateBuildLayout, DEFAULT_CAPS } = require('./ai/buildSchema');
const masterConfig = require('./masterConfig');
const theme = require('./theme');

const CHANNEL_TYPE_MAP = {
  text: ChannelType.GuildText,
  voice: ChannelType.GuildVoice,
  announcement: ChannelType.GuildAnnouncement,
  forum: ChannelType.GuildForum,
  stage: ChannelType.GuildStageVoice,
};

const userCooldowns = new Map(); // `${guildId}:${userId}` -> timestamp
let activeAiCalls = 0;

function sanitizeName(name, maxLen = 100) {
  return String(name || 'unnamed')
    .replace(/@(everyone|here)/gi, '')
    .replace(/<[@#][!&]?\d+>/g, '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/(?:discord\.gg|dsc\.gg)\/\S+/gi, '')
    .replace(/[\x00-\x1F\x7F]/g, '')
    .trim()
    .slice(0, maxLen) || 'channel';
}

function stripDangerousPerms(layout, allowElevated = false) {
  const stripped = [];
  const cloned = JSON.parse(JSON.stringify(layout));
  for (const r of cloned.roles || []) {
    r.name = sanitizeName(r.name, 100);
    if (Array.isArray(r.permissions) && !allowElevated) {
      const kept = [];
      for (const p of r.permissions) {
        if (DANGEROUS_PERMS.has(p)) stripped.push(`${r.name}: ${p}`);
        else kept.push(p);
      }
      r.permissions = kept;
    }
  }
  for (const cat of cloned.categories || []) {
    cat.name = sanitizeName(cat.name, 100);
    for (const ch of cat.channels || []) {
      ch.name = sanitizeName(ch.name, 100);
      if (ch.topic) ch.topic = String(ch.topic).slice(0, 1024);
    }
  }
  return { layout: cloned, stripped };
}

function resolvePlaceholders(value, maps) {
  if (typeof value === 'string') {
    return value
      .replace(/\{role:([a-zA-Z0-9_-]+)\}/g, (_, k) => maps.roles.get(k) || '')
      .replace(/\{channel:([a-zA-Z0-9_-]+)\}/g, (_, k) => maps.channels.get(k) || '')
      .replace(/\{category:([a-zA-Z0-9_-]+)\}/g, (_, k) => maps.categories.get(k) || '');
  }
  if (Array.isArray(value)) return value.map((v) => resolvePlaceholders(v, maps));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = resolvePlaceholders(v, maps);
    return out;
  }
  return value;
}

function getBuildCfg(guildId) {
  const defaults = {
    enabled: true,
    cooldownMinutes: 5,
    dailyCap: 10,
    defaultStyle: 'clean',
    maxRoles: 25,
    maxCategories: 8,
    maxChannels: 40,
    allowElevatedPermissions: false,
  };
  return kv.obj(guildId, 'build', defaults);
}

function checkRateLimit(guildId, userId, isAi = true, { isOwner = false } = {}) {
  const ownerBypass = isOwner || Boolean(process.env.OWNER_ID && userId === process.env.OWNER_ID);
  const c = getBuildCfg(guildId);
  if (!c.enabled && !ownerBypass) return 'AI server builder is disabled in this server.';

  if (isAi && !ownerBypass) {
    if (activeAiCalls >= 3) return 'Too many AI builds are running globally right now. Please try again in a few seconds.';
    const uKey = `${guildId}:${userId}`;
    const lastU = userCooldowns.get(uKey) || 0;
    if (Date.now() - lastU < 90_000) {
      const wait = Math.ceil((90_000 - (Date.now() - lastU)) / 1000);
      return `Please wait ${wait}s before generating another layout.`;
    }
    const lastRun = db.prepare("SELECT created_at FROM build_runs WHERE guild_id = ? AND prompt != '[template]' ORDER BY id DESC LIMIT 1").get(guildId);
    const cdMs = (c.cooldownMinutes ?? 5) * 60_000;
    if (lastRun && Date.now() - lastRun.created_at < cdMs) {
      const mins = Math.ceil((cdMs - (Date.now() - lastRun.created_at)) / 60_000);
      return `Server build cooldown active. Try again in about ${mins} minute(s).`;
    }
    const dayAgo = Date.now() - 86_400_000;
    const daily = db.prepare("SELECT COUNT(*) AS n FROM build_runs WHERE guild_id = ? AND prompt != '[template]' AND created_at > ?").get(guildId, dayAgo).n;
    if (daily >= (c.dailyCap ?? 10)) {
      return `Daily AI build limit (${c.dailyCap}) reached for this server.`;
    }
  }
  return null;
}

function mapOverwrites(overwrites, guild, roleMap) {
  if (!Array.isArray(overwrites)) return [];
  const out = [];
  for (const ow of overwrites) {
    let id = null;
    if (ow.target === '@everyone') id = guild.roles.everyone.id;
    else {
      const m = String(ow.target || '').match(/^role:([a-zA-Z0-9_-]+)$/);
      if (m) id = roleMap.get(m[1]);
    }
    if (!id) continue;
    const allow = (ow.allow || []).map((p) => P[p]).filter(Boolean);
    const deny = (ow.deny || []).map((p) => P[p]).filter(Boolean);
    out.push({ id, allow, deny });
  }
  return out;
}

async function executeBuild({
  client,
  guild,
  userId,
  prompt = '[template]',
  style = 'clean',
  mode = 'add',
  layout: rawLayout,
  allowElevated = false,
  originChannelId = null,
  delayMs = 250,
  onProgress = null,
}) {
  const me = guild.members.me;
  if (!me?.permissions.has(P.ManageRoles) || !me?.permissions.has(P.ManageChannels)) {
    throw new Error('I need both **Manage Roles** and **Manage Channels** permissions to build this server.');
  }
  const isOwner = userId === guild.ownerId || Boolean(process.env.OWNER_ID && userId === process.env.OWNER_ID);
  if (mode === 'overwrite' && !isOwner) {
    throw new Error('Only the server owner can use overwrite mode.');
  }

  const c = getBuildCfg(guild.id);
  const caps = {
    maxRoles: c.maxRoles || DEFAULT_CAPS.maxRoles,
    maxCategories: c.maxCategories || DEFAULT_CAPS.maxCategories,
    maxChannels: c.maxChannels || DEFAULT_CAPS.maxChannels,
  };
  const check = validateBuildLayout(rawLayout, caps);
  if (!check.ok) throw new Error(`Invalid layout: ${check.errors.slice(0, 5).join('; ')}`);

  const { layout, stripped } = stripDangerousPerms(rawLayout, allowElevated && c.allowElevatedPermissions !== false);
  const now = Date.now();
  const createdIds = { roles: [], categories: [], channels: [] };
  const maps = { roles: new Map(), categories: new Map(), channels: new Map() };
  const reused = [];

  const runRow = db.prepare(`
    INSERT INTO build_runs (guild_id, user_id, prompt, style, layout_json, created_ids, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 'running', ?, ?)
  `).run(guild.id, userId, prompt, style, JSON.stringify(layout), JSON.stringify(createdIds), now, now);
  const runId = Number(runRow.lastInsertRowid);

  let katError = null;
  let wiped = null;
  let firstTextChannelId = null;
  try {
    // 0. Optional whole-server wipe (owner-only overwrite mode)
    if (mode === 'overwrite') {
      let delCh = 0;
      let delRoles = 0;
      const allCh = [...guild.channels.cache.values()];
      const nonCats = allCh.filter((x) => x.type !== ChannelType.GuildCategory && x.id !== originChannelId);
      const cats = allCh.filter((x) => x.type === ChannelType.GuildCategory);
      for (const ch of [...nonCats, ...cats]) {
        const ok = await ch.delete(`Kat server overwrite #${runId}`).then(() => true).catch(() => false);
        if (ok) delCh++;
        if (delayMs > 0) await sleep(Math.min(delayMs, 150));
      }
      const myTop = me.roles.highest?.position ?? 0;
      const deletableRoles = [...guild.roles.cache.values()].filter(
        (r) => !r.managed && r.id !== guild.roles.everyone.id && r.position < myTop
      );
      for (const r of deletableRoles) {
        const ok = await r.delete(`Kat server overwrite #${runId}`).then(() => true).catch(() => false);
        if (ok) delRoles++;
        if (delayMs > 0) await sleep(Math.min(delayMs, 150));
      }
      wiped = { channels: delCh, roles: delRoles };
      if (onProgress) await onProgress(`Cleared ${delCh} old channels and ${delRoles} roles...`);
    }

    // 1. Roles (create bottom-up so the first role in layout.roles lands highest in Discord hierarchy)
    for (const r of [...(layout.roles || [])].reverse()) {
      const existing = mode === 'add' ? guild.roles.cache.find((x) => x.name.toLowerCase() === r.name.toLowerCase()) : null;
      if (existing) {
        maps.roles.set(r.key, existing.id);
        reused.push(`role:${r.name}`);
      } else {
        const perms = (r.permissions || []).map((p) => P[p]).filter(Boolean);
        const created = await guild.roles.create({
          name: r.name,
          color: r.color ? theme.parseHex(r.color) ?? undefined : undefined,
          hoist: Boolean(r.hoist),
          mentionable: Boolean(r.mentionable),
          permissions: perms,
          reason: `Kat server build #${runId}`,
        });
        maps.roles.set(r.key, created.id);
        createdIds.roles.push(created.id);
        if (delayMs > 0) await sleep(delayMs);
      }
    }
    if (onProgress) await onProgress(`Created/mapped ${maps.roles.size} roles...`);

    // 2. Categories & Channels
    for (const cat of layout.categories || []) {
      let catObj = mode === 'add' ? guild.channels.cache.find((x) => x.type === ChannelType.GuildCategory && x.name.toLowerCase() === cat.name.toLowerCase()) : null;
      if (catObj) {
        maps.categories.set(cat.key, catObj.id);
        reused.push(`category:${cat.name}`);
      } else {
        catObj = await guild.channels.create({
          name: cat.name,
          type: ChannelType.GuildCategory,
          permissionOverwrites: mapOverwrites(cat.overwrites, guild, maps.roles),
          reason: `Kat server build #${runId}`,
        });
        maps.categories.set(cat.key, catObj.id);
        createdIds.categories.push(catObj.id);
        if (delayMs > 0) await sleep(delayMs);
      }

      const hasCommunity = Boolean(guild.features?.includes('COMMUNITY') || guild.features?.includes('NEWS'));
      for (const ch of cat.channels || []) {
        let chType = CHANNEL_TYPE_MAP[ch.type || 'text'] ?? ChannelType.GuildText;
        if (chType === ChannelType.GuildAnnouncement && !hasCommunity) {
          chType = ChannelType.GuildText;
        }
        const existingCh = mode === 'add'
          ? guild.channels.cache.find((x) => x.parentId === catObj.id && x.type === chType && x.name.toLowerCase() === ch.name.toLowerCase())
          : null;
        if (existingCh) {
          maps.channels.set(ch.key, existingCh.id);
          reused.push(`channel:${ch.name}`);
        } else {
          const chPayload = {
            name: ch.name,
            type: chType,
            parent: catObj.id,
            permissionOverwrites: mapOverwrites(ch.overwrites, guild, maps.roles),
            reason: `Kat server build #${runId}`,
          };
          if (ch.topic && (chType === ChannelType.GuildText || chType === ChannelType.GuildAnnouncement || chType === ChannelType.GuildForum)) {
            chPayload.topic = ch.topic;
          }
          if (ch.nsfw !== undefined) chPayload.nsfw = Boolean(ch.nsfw);
          if (ch.slowmode != null) chPayload.rateLimitPerUser = Math.min(21600, Math.max(0, Number(ch.slowmode) || 0));
          if (ch.userLimit != null && chType === ChannelType.GuildVoice) chPayload.userLimit = Math.min(99, Math.max(0, Number(ch.userLimit) || 0));

          let createdCh;
          try {
            createdCh = await guild.channels.create(chPayload);
          } catch (chErr) {
            if (chPayload.type !== ChannelType.GuildText && String(chErr?.message || '').includes('BASE_TYPE_CHOICES')) {
              const fallbackPayload = { ...chPayload, type: ChannelType.GuildText };
              delete fallbackPayload.userLimit;
              createdCh = await guild.channels.create(fallbackPayload);
            } else {
              throw chErr;
            }
          }
          maps.channels.set(ch.key, createdCh.id);
          createdIds.channels.push(createdCh.id);
          if (!firstTextChannelId && (chType === ChannelType.GuildText || chType === ChannelType.GuildAnnouncement)) {
            firstTextChannelId = createdCh.id;
          }
          if (delayMs > 0) await sleep(delayMs);
        }
      }
      if (onProgress) await onProgress(`Built category **${cat.name}**...`);
    }

    // 3. Messages
    for (const msgSpec of layout.messages || []) {
      const chId = maps.channels.get(msgSpec.channel);
      const targetCh = chId ? (guild.channels.cache.get(chId) || (await guild.channels.fetch(chId).catch(() => null))) : null;
      if (targetCh?.isTextBased?.()) {
        const em = new EmbedBuilder().setColor(theme.parseHex(msgSpec.embed.color) ?? theme.get(guild.id).primary);
        if (msgSpec.embed.title) em.setTitle(String(msgSpec.embed.title).slice(0, 256));
        if (msgSpec.embed.description) em.setDescription(String(msgSpec.embed.description).slice(0, 4000));
        await targetCh.send({ embeds: [em] }).catch(() => {});
      }
    }

    // 4. Kat Master Config
    if (layout.kat && Object.keys(layout.kat).length) {
      try {
        const resolvedKat = resolvePlaceholders(layout.kat, maps);
        masterConfig.importConfig(guild.id, resolvedKat, {
          actorId: userId,
          guildOwnerId: guild.ownerId,
          mode: 'merge',
        });
      } catch (err) {
        katError = err.message;
      }
    }

    db.prepare("UPDATE build_runs SET created_ids = ?, status = 'completed', updated_at = ? WHERE id = ?")
      .run(JSON.stringify(createdIds), Date.now(), runId);

    return { runId, createdIds, reused, stripped, katError, wiped, firstTextChannelId };
  } catch (err) {
    db.prepare("UPDATE build_runs SET created_ids = ?, status = 'failed', updated_at = ? WHERE id = ?")
      .run(JSON.stringify(createdIds), Date.now(), runId);
    err.runId = runId;
    err.createdIds = createdIds;
    throw err;
  }
}

async function undoLastBuild(guild, delayMs = 200) {
  const row = db.prepare("SELECT * FROM build_runs WHERE guild_id = ? AND status IN ('completed', 'failed') ORDER BY id DESC LIMIT 1").get(guild.id);
  if (!row) return null;
  const ids = JSON.parse(row.created_ids || '{"roles":[],"categories":[],"channels":[]}');
  const stats = { channels: 0, categories: 0, roles: 0, skipped: 0 };

  for (const chId of [...(ids.channels || [])].reverse()) {
    const ch = guild.channels.cache.get(chId) || (await guild.channels.fetch(chId).catch(() => null));
    if (ch) { await ch.delete(`Kat build #${row.id} undo`).catch(() => {}); stats.channels++; if (delayMs > 0) await sleep(delayMs); }
    else stats.skipped++;
  }
  for (const catId of [...(ids.categories || [])].reverse()) {
    const cat = guild.channels.cache.get(catId) || (await guild.channels.fetch(catId).catch(() => null));
    if (cat) { await cat.delete(`Kat build #${row.id} undo`).catch(() => {}); stats.categories++; if (delayMs > 0) await sleep(delayMs); }
    else stats.skipped++;
  }
  for (const roleId of [...(ids.roles || [])].reverse()) {
    const r = guild.roles.cache.get(roleId) || (await guild.roles.fetch(roleId).catch(() => null));
    if (r) { await r.delete(`Kat build #${row.id} undo`).catch(() => {}); stats.roles++; if (delayMs > 0) await sleep(delayMs); }
    else stats.skipped++;
  }

  db.prepare("UPDATE build_runs SET status = 'undone', updated_at = ? WHERE id = ?").run(Date.now(), row.id);
  return { runId: row.id, stats };
}

function trackAiCall(guildId, userId) {
  userCooldowns.set(`${guildId}:${userId}`, Date.now());
  activeAiCalls++;
  return () => { activeAiCalls = Math.max(0, activeAiCalls - 1); };
}

module.exports = {
  sanitizeName,
  stripDangerousPerms,
  resolvePlaceholders,
  getBuildCfg,
  checkRateLimit,
  executeBuild,
  undoLastBuild,
  trackAiCall,
};
