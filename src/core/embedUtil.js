const { EmbedBuilder } = require('discord.js');
const { UserError } = require('./context');
const { parseColor } = require('./util');
const theme = require('./theme');

/**
 * Parse a Discord embed JSON from an uploaded attachment or raw JSON string.
 * Supports `{ title, description, color, footer, image, thumbnail, author, fields }`
 * or `{ embeds: [ ... ] }`.
 */
async function parseEmbedAttachment(attachment) {
  if (!attachment) return null;
  if (attachment.size > 5_242_880) {
    throw new UserError('File too large', 'Embed JSON files must be under 5 MB.');
  }
  const name = (attachment.name || '').toLowerCase();
  if (name && !name.endsWith('.json') && !name.endsWith('.txt')) {
    throw new UserError('Invalid file type', 'Please upload a `.json` or `.txt` file containing embed JSON.');
  }
  const res = await fetch(attachment.url).catch(() => null);
  if (!res || !res.ok) throw new UserError('Could not read file', 'Failed to download the uploaded embed file.');
  const raw = await res.text();
  return parseEmbedJson(raw);
}

function parseEmbedJson(raw) {
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new UserError('Invalid JSON', 'That file does not contain valid JSON.', 'Check for missing quotes or trailing commas.');
  }
  const src = Array.isArray(data?.embeds) ? data.embeds[0] : data;
  if (!src || typeof src !== 'object') {
    throw new UserError('Invalid embed JSON', 'Expected an embed object with title or description.');
  }
  const out = {};
  if (src.title != null) out.title = String(src.title).slice(0, 256);
  if (src.description != null) out.description = String(src.description).slice(0, 4000);
  if (src.color != null) {
    out.color = typeof src.color === 'number' ? src.color : (parseColor(String(src.color)) ?? undefined);
  }
  if (src.footer != null) {
    out.footer = typeof src.footer === 'string' ? src.footer.slice(0, 2048) : String(src.footer.text || '').slice(0, 2048);
  }
  if (src.image != null) {
    const url = typeof src.image === 'string' ? src.image : src.image?.url;
    if (url && /^https?:\/\//i.test(url)) out.image = url;
  }
  if (src.thumbnail != null) {
    const url = typeof src.thumbnail === 'string' ? src.thumbnail : src.thumbnail?.url;
    if (url && /^https?:\/\//i.test(url)) out.thumbnail = url;
  }
  if (src.author != null) {
    const name = typeof src.author === 'string' ? src.author : src.author?.name;
    if (name) out.author = String(name).slice(0, 256);
  }
  if (Array.isArray(src.fields)) {
    out.fields = src.fields.slice(0, 25).map((f) => ({
      name: String(f.name || '\u200b').slice(0, 256),
      value: String(f.value || '\u200b').slice(0, 1024),
      inline: Boolean(f.inline),
    }));
  }
  return out;
}

function applyVars(str, vars = {}) {
  if (!str) return str;
  let out = String(str);
  for (const [k, v] of Object.entries(vars)) {
    out = out.replaceAll(`{${k}}`, String(v ?? ''));
  }
  return out;
}

function buildCustomEmbed(cfg, defaults = {}, vars = {}, guildId = null) {
  const title = applyVars(cfg?.title || defaults.title || '', vars);
  const desc = applyVars(cfg?.description || defaults.description || '', vars);
  const color = cfg?.color ?? defaults.color ?? theme.get(guildId).primary;
  const embed = new EmbedBuilder().setColor(color);
  if (title) embed.setTitle(title.slice(0, 256));
  if (desc) embed.setDescription(desc.slice(0, 4096));
  const footer = applyVars(cfg?.footer || defaults.footer || '', vars);
  if (footer) embed.setFooter({ text: footer.slice(0, 2048) });
  if (cfg?.image && /^https?:\/\//i.test(cfg.image)) embed.setImage(cfg.image);
  if (cfg?.thumbnail && /^https?:\/\//i.test(cfg.thumbnail)) embed.setThumbnail(cfg.thumbnail);
  if (cfg?.author) embed.setAuthor({ name: applyVars(cfg.author, vars).slice(0, 256) });
  if (Array.isArray(cfg?.fields) && cfg.fields.length) {
    embed.addFields(cfg.fields.slice(0, 25).map((f) => ({
      name: applyVars(f.name, vars).slice(0, 256) || '\u200b',
      value: applyVars(f.value, vars).slice(0, 1024) || '\u200b',
      inline: Boolean(f.inline),
    })));
  }
  return embed;
}

module.exports = { parseEmbedAttachment, parseEmbedJson, applyVars, buildCustomEmbed };
