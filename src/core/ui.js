const { EmbedBuilder } = require('discord.js');
const theme = require('./theme');

const KIND = {
  ok: { token: 'soft', iconKey: 'ok' },
  err: { token: 'error', iconKey: 'err' },
  warn: { token: 'highlight', iconKey: 'warn' },
  info: { token: 'primary', iconKey: 'info' },
};

function resolveGuildId(opts = {}) {
  return opts.guildId || opts.guild?.id || opts.ctx?.guild?.id || null;
}

function build({ icon, iconKey, title, desc, hint, color, token, guild, guildId, ctx, fields, thumb, image, author, footer, ts: stamp, url }) {
  const gid = resolveGuildId({ guild, guildId, ctx });
  const t = theme.get(gid);
  const resolvedIcon = icon !== undefined ? icon : (iconKey ? t.emoji[iconKey] : '');
  const resolvedColor = color !== undefined ? color : (token ? t[token] : t.primary);

  const lines = [];
  if (title) lines.push(`### ${resolvedIcon ? `${resolvedIcon} ` : ''}${title}`);
  if (desc) lines.push(desc);
  if (hint) lines.push(`-# ${hint}`);

  const embed = new EmbedBuilder().setColor(resolvedColor);
  if (lines.length) embed.setDescription(lines.join('\n').slice(0, 4096));
  if (fields?.length) {
    embed.addFields(
      fields.filter(Boolean).slice(0, 25).map((f) => ({
        name: String(f.name).slice(0, 256) || '\u200b',
        value: String(f.value ?? '\u200b').slice(0, 1024) || '\u200b',
        inline: f.inline ?? true,
      }))
    );
  }
  if (thumb) embed.setThumbnail(thumb);
  if (image) embed.setImage(image);
  if (author) embed.setAuthor(typeof author === 'string' ? { name: author } : author);
  if (footer) embed.setFooter(typeof footer === 'string' ? { text: footer } : footer);
  if (stamp) embed.setTimestamp(stamp === true ? new Date() : stamp);
  if (url) embed.setURL(url);

  // Store metadata so ctx.reply/respond can re-bind guild theme if guild wasn't passed at build time
  Object.defineProperty(embed, '_katMeta', {
    value: {
      token: token || (color === undefined ? 'primary' : null),
      iconKey: icon === undefined ? iconKey : null,
      hasGuild: Boolean(gid),
      title,
      desc,
      hint,
    },
    enumerable: false,
  });

  return embed;
}

const withOpts = (kind) => (title, desc, opts = {}) => {
  const o = typeof opts === 'string' ? { hint: opts } : opts;
  return build({ iconKey: kind.iconKey, token: kind.token, ...o, title, desc });
};

/** Apply a guild's theme to an embed if it was created without a guild context. */
function applyGuildTheme(embed, guildId) {
  const meta = embed?._katMeta;
  if (!meta || meta.hasGuild || !guildId) return embed;
  const t = theme.get(guildId);
  if (meta.token && t[meta.token] !== undefined) {
    embed.setColor(t[meta.token]);
  }
  if (meta.iconKey && meta.title) {
    const lines = [];
    lines.push(`### ${t.emoji[meta.iconKey]} ${meta.title}`);
    if (meta.desc) lines.push(meta.desc);
    if (meta.hint) lines.push(`-# ${meta.hint}`);
    embed.setDescription(lines.join('\n').slice(0, 4096));
  }
  meta.hasGuild = true;
  return embed;
}

const ui = {
  ok: withOpts(KIND.ok),
  err: withOpts(KIND.err),
  warn: withOpts(KIND.warn),
  info: withOpts(KIND.info),
  card: build,
  applyGuildTheme,
  theme,
  kv: (pairs) => pairs.filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `**${k}:** ${v}`).join('\n'),
  bullets: (items) => items.map((i) => `- ${i}`).join('\n'),
  mention: { user: (id) => `<@${id}>`, role: (id) => `<@&${id}>`, channel: (id) => `<#${id}>` },
  bar: (pct, size = 10) => { const f = Math.round(Math.max(0, Math.min(1, pct)) * size); return '▰'.repeat(f) + '▱'.repeat(size - f); },
};

module.exports = ui;
