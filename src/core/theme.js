const { kv } = require('./db');

const PRESETS = {
  'teal-night': {
    background: 0x1e2a2f,
    primary: 0x1fb5a0,
    soft: 0xa8e6cf,
    highlight: 0xf2c14e,
    error: 0xe4572e,
  },
  'dark-lime': {
    background: 0x15171a,
    primary: 0xc6e22a,
    soft: 0x7a8b99,
    highlight: 0xf5f5f5,
    error: 0xff5a5f,
  },
  'sunset-dark': {
    background: 0x241b2f,
    primary: 0xf28b5b,
    soft: 0x8e6bbf,
    highlight: 0xffd7a8,
    error: 0xe63b5f,
  },
};

const DEFAULT_EMOJI = {
  ok: '✅',
  err: '❌',
  warn: '⚠️',
  info: 'ℹ️',
};

const DEFAULT_CATEGORY_TOKENS = {
  core: 'primary',
  events: 'highlight',
  ticket: 'primary',
  verification: 'soft',
  invites: 'soft',
  moderation: 'error',
  automod: 'error',
  log: 'soft',
  role: 'soft',
  config: 'primary',
  highlight: 'highlight',
  utility: 'primary',
  misc: 'soft',
};

const cache = new Map(); // guildId -> resolved theme

function parseHex(str) {
  if (typeof str === 'number' && Number.isInteger(str) && str >= 0 && str <= 0xffffff) return str;
  const s = String(str || '').trim();
  const m3 = s.match(/^#?([0-9a-f]{3})$/i);
  if (m3) {
    const [r, g, b] = m3[1].split('');
    return parseInt(`${r}${r}${g}${g}${b}${b}`, 16);
  }
  const m6 = s.match(/^#?([0-9a-f]{6})$/i);
  if (m6) return parseInt(m6[1], 16);
  return null;
}

function fmtHex(num) {
  return `#${(Number(num) >>> 0).toString(16).padStart(6, '0').slice(-6).toUpperCase()}`;
}

function luminance(hexInt) {
  const r = ((hexInt >> 16) & 0xff) / 255;
  const g = ((hexInt >> 8) & 0xff) / 255;
  const b = (hexInt & 0xff) / 255;
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrastRatio(fgInt, bgInt = 0x2b2d31) {
  const l1 = luminance(fgInt);
  const l2 = luminance(bgInt);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

function resolveFromStored(stored) {
  const presetName = stored?.preset && PRESETS[stored.preset] ? stored.preset : 'teal-night';
  const base = PRESETS[presetName];
  const c = stored?.colors || {};
  const colors = {
    background: parseHex(c.background) ?? base.background,
    primary: parseHex(c.primary) ?? base.primary,
    soft: parseHex(c.soft) ?? base.soft,
    highlight: parseHex(c.highlight) ?? base.highlight,
    error: parseHex(c.error) ?? base.error,
  };
  const emoji = {
    ...DEFAULT_EMOJI,
    ...(stored?.emoji || {}),
  };
  const categoryColors = {
    ...DEFAULT_CATEGORY_TOKENS,
    ...(stored?.categoryColors || {}),
  };

  return {
    preset: stored?.preset === 'custom' ? 'custom' : presetName,
    ...colors,
    colors,
    emoji,
    categoryColors,
    categoryColor(key) {
      const val = categoryColors[key];
      if (!val) return colors.primary;
      if (colors[val] !== undefined) return colors[val];
      return parseHex(val) ?? colors.primary;
    },
  };
}

function getRaw(guildId) {
  if (!guildId) return { preset: 'teal-night', colors: { ...PRESETS['teal-night'] }, emoji: { ...DEFAULT_EMOJI }, categoryColors: { ...DEFAULT_CATEGORY_TOKENS } };
  const stored = kv.get(guildId, 'theme', null);
  const t = resolveFromStored(stored);
  return {
    preset: t.preset,
    colors: {
      background: fmtHex(t.colors.background),
      primary: fmtHex(t.colors.primary),
      soft: fmtHex(t.colors.soft),
      highlight: fmtHex(t.colors.highlight),
      error: fmtHex(t.colors.error),
    },
    emoji: t.emoji,
    categoryColors: t.categoryColors,
  };
}

function get(guildOrId) {
  const guildId = typeof guildOrId === 'string' ? guildOrId : guildOrId?.id || guildOrId?.guild?.id || null;
  if (!guildId) return resolveFromStored(null);
  if (cache.has(guildId)) return cache.get(guildId);
  const stored = kv.get(guildId, 'theme', null);
  const resolved = resolveFromStored(stored);
  cache.set(guildId, resolved);
  return resolved;
}

function set(guildId, patch) {
  const cur = kv.get(guildId, 'theme', {});
  const next = {
    preset: patch.preset ?? cur.preset ?? 'teal-night',
    colors: { ...(cur.colors || {}), ...(patch.colors || {}) },
    emoji: { ...(cur.emoji || {}), ...(patch.emoji || {}) },
    categoryColors: { ...(cur.categoryColors || {}), ...(patch.categoryColors || {}) },
  };
  kv.set(guildId, 'theme', next);
  cache.delete(guildId);
  return get(guildId);
}

function reset(guildId) {
  kv.del(guildId, 'theme');
  cache.delete(guildId);
  return get(guildId);
}

module.exports = {
  PRESETS,
  DEFAULT_EMOJI,
  DEFAULT_CATEGORY_TOKENS,
  parseHex,
  fmtHex,
  contrastRatio,
  get,
  getRaw,
  set,
  reset,
};
