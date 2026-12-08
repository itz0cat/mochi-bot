const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { db, kv } = require('./db');
const { buildCustomEmbed } = require('./embedUtil');
const { mergeDeep } = require('./util');
const theme = require('./theme');
const ui = require('./ui');

const COLOR = theme.get().soft;
const defaults = {
  enabled: true,
  channelId: null,
  roleId: null,
  unverifiedRoleId: null,
  logChannelId: null,
  mode: 'role', // 'role' | 'default'
  embed: null,
  buttonLabel: 'Verify Account',
  buttonEmoji: '🛡️',
};

const cfg = (gid) => kv.obj(gid, 'verification', defaults);
const saveCfg = (gid, patch) => kv.set(gid, 'verification', mergeDeep(cfg(gid), patch));

function getPort() {
  return Number(process.env.OAUTH_PORT || process.env.PORT || 2039);
}

function getBaseUrl() {
  if (process.env.OAUTH_BASE_URL) return process.env.OAUTH_BASE_URL.replace(/\/+$/, '');
  return `http://free-ash.heavencloud.in:${getPort()}`;
}

function getRedirectUri() {
  return process.env.OAUTH_REDIRECT_URI || `${getBaseUrl()}/verify/callback`;
}

function getAuthUrl(guildId) {
  return `${getBaseUrl()}/verify/start?guild=${encodeURIComponent(guildId)}`;
}

function panelMessage(guildId) {
  const c = cfg(guildId);
  const embed = buildCustomEmbed(c.embed, {
    title: '🛡️ Server Verification',
    description: [
      'Click the button below to verify your Discord account and unlock full access to the server.',
      '',
      '• Quick one-click Discord OAuth2 verification',
      '• Automatically grants your access once completed',
    ].join('\n'),
    color: theme.get(guildId).soft,
    footer: 'Powered by Kat Verification',
  }, {}, guildId);

  const btn = new ButtonBuilder()
    .setLabel(c.buttonLabel || 'Verify Account')
    .setStyle(ButtonStyle.Link)
    .setURL(getAuthUrl(guildId));
  if (c.buttonEmoji) btn.setEmoji(c.buttonEmoji);

  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(btn)] };
}

const saveVerifiedStmt = db.prepare(`
  INSERT INTO verified_users (guild_id, user_id, username, email, access_token, refresh_token, expires_at, verified_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT (guild_id, user_id) DO UPDATE SET
    username = excluded.username,
    email = excluded.email,
    access_token = excluded.access_token,
    refresh_token = excluded.refresh_token,
    expires_at = excluded.expires_at,
    verified_at = excluded.verified_at
`);

async function grantAccess(client, guildId, user, tokens) {
  const guild = client.guilds.cache.get(guildId) || (await client.guilds.fetch(guildId).catch(() => null));
  if (!guild) throw new Error('Server not found');

  saveVerifiedStmt.run(
    guildId,
    user.id,
    user.username || user.id,
    user.email || null,
    tokens.access_token,
    tokens.refresh_token || null,
    tokens.expires_in ? Date.now() + tokens.expires_in * 1000 : null,
    Date.now()
  );

  const c = cfg(guildId);
  let member = await guild.members.fetch(user.id).catch(() => null);
  if (!member) {
    // Use guilds.join scope to add the user to the server if they aren't in it yet
    await fetch(`https://discord.com/api/v10/guilds/${guildId}/members/${user.id}`, {
      method: 'PUT',
      headers: {
        Authorization: `Bot ${process.env.TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ access_token: tokens.access_token }),
    }).catch(() => null);
    member = await guild.members.fetch(user.id).catch(() => null);
  }

  let grantedRole = null;
  if (member) {
    if (c.unverifiedRoleId && member.roles.cache.has(c.unverifiedRoleId)) {
      await member.roles.remove(c.unverifiedRoleId, 'OAuth2 verification completed').catch(() => {});
    }
    if (c.mode === 'role' || c.roleId) {
      let role = c.roleId && guild.roles.cache.get(c.roleId);
      if (!role && c.mode === 'role') {
        role = guild.roles.cache.find((r) => r.name.toLowerCase() === 'verified') ||
          (await guild.roles.create({ name: 'Verified', color: theme.get(guildId).soft, reason: 'Kat OAuth2 Verification' }).catch(() => null));
        if (role) saveCfg(guildId, { roleId: role.id });
      }
      if (role) {
        await member.roles.add(role, 'OAuth2 verification completed').catch(() => {});
        grantedRole = role;
      }
    } else if (c.mode === 'default') {
      // Default access mode: ensure Verified role if no unverified role exists, or remove unverified role
      if (!c.unverifiedRoleId) {
        let role = guild.roles.cache.find((r) => r.name.toLowerCase() === 'verified');
        if (!role) {
          role = await guild.roles.create({ name: 'Verified', color: theme.get(guildId).soft, reason: 'Kat OAuth2 Verification (Default)' }).catch(() => null);
        }
        if (role) {
          await member.roles.add(role, 'OAuth2 default verification completed').catch(() => {});
          grantedRole = role;
        }
      }
    }
  }

  if (c.logChannelId) {
    const logCh = guild.channels.cache.get(c.logChannelId) || (await guild.channels.fetch(c.logChannelId).catch(() => null));
    if (logCh?.isTextBased()) {
      await logCh.send({
        embeds: [ui.card({
          icon: '🛡️',
          title: 'Member Verified (OAuth2)',
          color: COLOR,
          desc: ui.kv([
            ['User', `<@${user.id}> (${user.username})`],
            ['User ID', `\`${user.id}\``],
            ['Email', user.email ? `\`${user.email}\`` : '*Not provided*'],
            ['Access', grantedRole ? `${grantedRole}` : 'Default access granted'],
          ]),
        })],
      }).catch(() => {});
    }
  }

  return { guildName: guild.name, grantedRole: grantedRole?.name || null };
}

module.exports = {
  COLOR,
  defaults,
  cfg,
  saveCfg,
  getPort,
  getBaseUrl,
  getRedirectUri,
  getAuthUrl,
  panelMessage,
  grantAccess,
};
