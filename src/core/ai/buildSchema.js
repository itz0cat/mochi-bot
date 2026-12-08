const { PermissionFlagsBits } = require('discord.js');
const theme = require('../theme');

const VALID_PERMS = new Set(Object.keys(PermissionFlagsBits));
const DANGEROUS_PERMS = new Set([
  'Administrator',
  'ManageGuild',
  'ManageRoles',
  'ManageWebhooks',
  'MentionEveryone',
]);
const CHANNEL_TYPES = new Set(['text', 'voice', 'announcement', 'forum', 'stage']);

const DEFAULT_CAPS = {
  maxRoles: 25,
  maxCategories: 8,
  maxChannels: 40,
  nameMax: 100,
  topicMax: 1024,
};

const BUILD_SCHEMA = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  title: 'Kat AI Server Build Layout',
  type: 'object',
  required: ['version', 'roles', 'categories'],
  properties: {
    version: { type: 'integer', enum: [1] },
    roles: {
      type: 'array',
      maxItems: 25,
      items: {
        type: 'object',
        required: ['key', 'name'],
        properties: {
          key: { type: 'string' },
          name: { type: 'string', maxLength: 100 },
          color: { type: 'string' },
          hoist: { type: 'boolean' },
          mentionable: { type: 'boolean' },
          permissions: { type: 'array', items: { type: 'string' } },
        },
      },
    },
    categories: {
      type: 'array',
      maxItems: 8,
      items: {
        type: 'object',
        required: ['key', 'name', 'channels'],
        properties: {
          key: { type: 'string' },
          name: { type: 'string', maxLength: 100 },
          overwrites: { type: 'array' },
          channels: { type: 'array' },
        },
      },
    },
    messages: { type: 'array' },
    kat: { type: 'object' },
  },
};

function validateOverwrites(list, roleKeys, basePath, errors) {
  if (list === undefined) return;
  if (!Array.isArray(list)) {
    errors.push(`${basePath}: overwrites must be an array`);
    return;
  }
  list.forEach((ow, idx) => {
    const p = `${basePath}[${idx}]`;
    if (!ow || typeof ow !== 'object') {
      errors.push(`${p}: overwrite must be an object`);
      return;
    }
    if (ow.target !== '@everyone') {
      const m = String(ow.target || '').match(/^role:([a-zA-Z0-9_-]+)$/);
      if (!m || !roleKeys.has(m[1])) {
        errors.push(`${p}.target: must be "@everyone" or "role:<key>" for a defined role`);
      }
    }
    for (const k of ['allow', 'deny']) {
      if (ow[k] !== undefined) {
        if (!Array.isArray(ow[k])) errors.push(`${p}.${k}: must be an array`);
        else {
          for (const perm of ow[k]) {
            if (!VALID_PERMS.has(perm)) errors.push(`${p}.${k}: unknown permission "${perm}"`);
          }
        }
      }
    }
  });
}

function validateBuildLayout(layout, caps = {}) {
  const limits = { ...DEFAULT_CAPS, ...caps };
  const errors = [];

  if (!layout || typeof layout !== 'object' || Array.isArray(layout)) {
    return { ok: false, errors: ['root: expected a JSON object'] };
  }
  if (layout.version !== 1) errors.push('version: must be 1');

  const roleKeys = new Set();
  if (!Array.isArray(layout.roles)) {
    errors.push('roles: must be an array');
  } else {
    if (layout.roles.length > limits.maxRoles) errors.push(`roles: exceeds cap (${layout.roles.length} > ${limits.maxRoles})`);
    layout.roles.forEach((r, idx) => {
      const p = `roles[${idx}]`;
      if (!r || typeof r !== 'object') { errors.push(`${p}: must be an object`); return; }
      if (!r.key || typeof r.key !== 'string') errors.push(`${p}.key: required string`);
      else if (roleKeys.has(r.key)) errors.push(`${p}.key: duplicate role key "${r.key}"`);
      else roleKeys.add(r.key);

      if (!r.name || typeof r.name !== 'string' || r.name.length > limits.nameMax) {
        errors.push(`${p}.name: required string (1-${limits.nameMax} chars)`);
      }
      if (r.color !== undefined && theme.parseHex(r.color) === null) {
        errors.push(`${p}.color: invalid hex color "${r.color}"`);
      }
      if (r.permissions !== undefined) {
        if (!Array.isArray(r.permissions)) errors.push(`${p}.permissions: must be an array`);
        else {
          for (const perm of r.permissions) {
            if (!VALID_PERMS.has(perm)) errors.push(`${p}.permissions: unknown permission "${perm}"`);
          }
        }
      }
    });
  }

  const channelKeys = new Set();
  let totalChannels = 0;
  if (!Array.isArray(layout.categories)) {
    errors.push('categories: must be an array');
  } else {
    if (layout.categories.length > limits.maxCategories) {
      errors.push(`categories: exceeds cap (${layout.categories.length} > ${limits.maxCategories})`);
    }
    layout.categories.forEach((cat, cIdx) => {
      const cp = `categories[${cIdx}]`;
      if (!cat || typeof cat !== 'object') { errors.push(`${cp}: must be an object`); return; }
      if (!cat.key || typeof cat.key !== 'string') errors.push(`${cp}.key: required string`);
      if (!cat.name || typeof cat.name !== 'string' || cat.name.length > limits.nameMax) {
        errors.push(`${cp}.name: required string (1-${limits.nameMax} chars)`);
      }
      validateOverwrites(cat.overwrites, roleKeys, `${cp}.overwrites`, errors);

      if (!Array.isArray(cat.channels)) {
        errors.push(`${cp}.channels: must be an array`);
      } else {
        cat.channels.forEach((ch, chIdx) => {
          totalChannels++;
          const chp = `${cp}.channels[${chIdx}]`;
          if (!ch || typeof ch !== 'object') { errors.push(`${chp}: must be an object`); return; }
          if (!ch.key || typeof ch.key !== 'string') errors.push(`${chp}.key: required string`);
          else if (channelKeys.has(ch.key)) errors.push(`${chp}.key: duplicate channel key "${ch.key}"`);
          else channelKeys.add(ch.key);

          if (!ch.name || typeof ch.name !== 'string' || ch.name.length > limits.nameMax) {
            errors.push(`${chp}.name: required string (1-${limits.nameMax} chars)`);
          }
          if (ch.type && !CHANNEL_TYPES.has(ch.type)) {
            errors.push(`${chp}.type: must be one of ${[...CHANNEL_TYPES].join(', ')}`);
          }
          if (ch.topic !== undefined && ch.topic !== null && (typeof ch.topic !== 'string' || ch.topic.length > limits.topicMax)) {
            errors.push(`${chp}.topic: must be a string up to ${limits.topicMax} chars`);
          }
          validateOverwrites(ch.overwrites, roleKeys, `${chp}.overwrites`, errors);
        });
      }
    });
  }

  if (totalChannels > limits.maxChannels) {
    errors.push(`channels: exceeds total cap (${totalChannels} > ${limits.maxChannels})`);
  }

  if (layout.messages !== undefined) {
    if (!Array.isArray(layout.messages)) errors.push('messages: must be an array');
    else {
      layout.messages.forEach((m, idx) => {
        const mp = `messages[${idx}]`;
        if (!m || typeof m !== 'object') { errors.push(`${mp}: must be an object`); return; }
        if (!channelKeys.has(m.channel)) errors.push(`${mp}.channel: unknown channel key "${m.channel}"`);
        if (!m.embed || typeof m.embed !== 'object') errors.push(`${mp}.embed: required embed object`);
      });
    }
  }

  if (layout.kat !== undefined && (typeof layout.kat !== 'object' || layout.kat === null || Array.isArray(layout.kat))) {
    errors.push('kat: must be an object');
  }

  return { ok: errors.length === 0, errors };
}

module.exports = { BUILD_SCHEMA, DEFAULT_CAPS, VALID_PERMS, DANGEROUS_PERMS, CHANNEL_TYPES, validateBuildLayout };
