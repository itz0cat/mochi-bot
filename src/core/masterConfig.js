const { kv } = require('./db');
const { UserError } = require('./context');
const { defaultPrefix } = require('../config');
const T = require('./tickets');
const G = require('./giveaways');
const V = require('./verification');
const A = require('./automod');
const I = require('./invites');
const logger = require('./logger');
const subverify = require('./subverify');

function exportConfig(guildId) {
  return {
    version: 1,
    prefix: kv.get(guildId, 'prefix', defaultPrefix),
    staff: kv.get(guildId, 'staff', { modRole: null, adminRole: null }),
    welcome: kv.get(guildId, 'welcome', {}),
    ticket: T.cfg(guildId),
    events: G.cfg(guildId),
    verification: V.cfg(guildId),
    automod: A.cfg(guildId),
    invites: I.cfg(guildId),
    subverify: subverify.cfg(guildId),
    logs: logger.config(guildId),
    modlog: kv.get(guildId, 'modlog', null),
    stickyRoles: kv.get(guildId, 'sticky', []),
    stickies: kv.get(guildId, 'stickies', {}),
    autoresponders: kv.get(guildId, 'autoresponders', []),
    customcmds: kv.get(guildId, 'customcmds', {}),
    hlblocks: kv.get(guildId, 'hlblocks', {}),
    disabled: kv.get(guildId, 'disabled', []),
  };
}

function mergeDeep(base, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return patch ?? base;
  const out = { ...(base || {}) };
  for (const [k, v] of Object.entries(patch)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) {
      out[k] = mergeDeep(out[k], v);
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

function importConfig(guildId, raw) {
  let data;
  try {
    data = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    throw new UserError('Invalid JSON', 'The uploaded master configuration file is not valid JSON.');
  }
  if (!data || typeof data !== 'object') {
    throw new UserError('Invalid config', 'Expected a JSON object at the root.');
  }

  const applied = [];

  if (typeof data.prefix === 'string' && data.prefix.trim() && !/\s/.test(data.prefix)) {
    kv.set(guildId, 'prefix', data.prefix.trim().slice(0, 5));
    applied.push('prefix');
  }
  if (data.staff && typeof data.staff === 'object') {
    kv.set(guildId, 'staff', mergeDeep(kv.get(guildId, 'staff', {}), data.staff));
    applied.push('staff');
  }
  if (data.welcome && typeof data.welcome === 'object') {
    kv.set(guildId, 'welcome', mergeDeep(kv.get(guildId, 'welcome', {}), data.welcome));
    applied.push('welcome');
  }
  if (data.ticket && typeof data.ticket === 'object') {
    T.saveCfg(guildId, mergeDeep(T.cfg(guildId), data.ticket));
    applied.push('ticket');
  }
  const evPatch = data.events || data.giveaway;
  if (evPatch && typeof evPatch === 'object') {
    G.saveCfg(guildId, mergeDeep(G.cfg(guildId), evPatch));
    applied.push('events');
  }
  if (data.verification && typeof data.verification === 'object') {
    V.saveCfg(guildId, mergeDeep(V.cfg(guildId), data.verification));
    applied.push('verification');
  }
  if (data.automod && typeof data.automod === 'object') {
    A.save(guildId, mergeDeep(A.cfg(guildId), data.automod));
    applied.push('automod');
  }
  if (data.invites && typeof data.invites === 'object') {
    I.saveCfg(guildId, mergeDeep(I.cfg(guildId), data.invites));
    applied.push('invites');
  }
  if (data.subverify && typeof data.subverify === 'object') {
    subverify.setCfg(guildId, mergeDeep(subverify.cfg(guildId), data.subverify));
    applied.push('subverify');
  }
  const logsPatch = data.logs || data.logging;
  if (logsPatch && typeof logsPatch === 'object') {
    kv.set(guildId, 'logs', mergeDeep(logger.config(guildId), logsPatch));
    applied.push('logs');
  }
  if (data.modlog !== undefined) {
    if (data.modlog) kv.set(guildId, 'modlog', data.modlog);
    else kv.del(guildId, 'modlog');
    applied.push('modlog');
  }
  if (Array.isArray(data.stickyRoles)) {
    kv.set(guildId, 'sticky', data.stickyRoles);
    applied.push('stickyRoles');
  }
  if (data.stickies && typeof data.stickies === 'object') {
    kv.set(guildId, 'stickies', data.stickies);
    applied.push('stickies');
  }
  if (Array.isArray(data.autoresponders)) {
    kv.set(guildId, 'autoresponders', data.autoresponders);
    applied.push('autoresponders');
  }
  if (data.customcmds && typeof data.customcmds === 'object') {
    kv.set(guildId, 'customcmds', data.customcmds);
    applied.push('customcmds');
  }
  if (data.hlblocks && typeof data.hlblocks === 'object') {
    kv.set(guildId, 'hlblocks', data.hlblocks);
    applied.push('hlblocks');
  }
  if (Array.isArray(data.disabled)) {
    kv.set(guildId, 'disabled', data.disabled);
    applied.push('disabled');
  }

  if (!applied.length) {
    throw new UserError('Nothing to apply', 'The JSON file did not contain any recognized Mochi configuration sections.');
  }
  return applied;
}

module.exports = { exportConfig, importConfig };
