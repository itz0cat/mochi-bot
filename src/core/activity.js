const { db } = require('./db');

// Active voice sessions: `${guildId}:${userId}` -> joinedTimestampMs
const voiceSessions = new Map();

const incMsgStmt = db.prepare(`
  INSERT INTO user_stats (guild_id, user_id, messages, voice_seconds)
  VALUES (?, ?, 1, 0)
  ON CONFLICT (guild_id, user_id) DO UPDATE SET messages = messages + 1
`);

const addVoiceStmt = db.prepare(`
  INSERT INTO user_stats (guild_id, user_id, messages, voice_seconds)
  VALUES (?, ?, 0, ?)
  ON CONFLICT (guild_id, user_id) DO UPDATE SET voice_seconds = voice_seconds + excluded.voice_seconds
`);

const getStmt = db.prepare('SELECT messages, voice_seconds FROM user_stats WHERE guild_id = ? AND user_id = ?');

function addMessage(guildId, userId) {
  if (!guildId || !userId) return;
  incMsgStmt.run(guildId, userId);
}

function flushVoiceSession(guildId, userId, now = Date.now()) {
  const key = `${guildId}:${userId}`;
  const joinedAt = voiceSessions.get(key);
  if (!joinedAt) return 0;
  const elapsed = Math.max(0, Math.floor((now - joinedAt) / 1000));
  if (elapsed > 0) addVoiceStmt.run(guildId, userId, elapsed);
  voiceSessions.delete(key);
  return elapsed;
}

function onVoiceUpdate(before, after) {
  const guildId = after.guild?.id || before.guild?.id;
  const userId = after.id || before.id;
  if (!guildId || !userId) return;
  const member = after.member || before.member;
  if (member?.user?.bot) return;

  const key = `${guildId}:${userId}`;
  const wasIn = Boolean(before.channelId);
  const isIn = Boolean(after.channelId);
  const isAfk = after.channelId && after.guild?.afkChannelId === after.channelId;

  if (!wasIn && isIn && !isAfk) {
    voiceSessions.set(key, Date.now());
  } else if (wasIn && (!isIn || isAfk)) {
    flushVoiceSession(guildId, userId);
  } else if (wasIn && isIn && !isAfk && !voiceSessions.has(key)) {
    voiceSessions.set(key, Date.now());
  }
}

function getStats(guildId, userId) {
  const row = getStmt.get(guildId, userId) || { messages: 0, voice_seconds: 0 };
  const activeStart = voiceSessions.get(`${guildId}:${userId}`);
  const liveVoice = activeStart ? Math.max(0, Math.floor((Date.now() - activeStart) / 1000)) : 0;
  return {
    messages: row.messages || 0,
    voiceSeconds: (row.voice_seconds || 0) + liveVoice,
  };
}

function resetUser(guildId, userId, type = 'all') {
  if (type === 'messages') {
    db.prepare('UPDATE user_stats SET messages = 0 WHERE guild_id = ? AND user_id = ?').run(guildId, userId);
  } else if (type === 'voice') {
    voiceSessions.delete(`${guildId}:${userId}`);
    db.prepare('UPDATE user_stats SET voice_seconds = 0 WHERE guild_id = ? AND user_id = ?').run(guildId, userId);
  } else {
    voiceSessions.delete(`${guildId}:${userId}`);
    db.prepare('DELETE FROM user_stats WHERE guild_id = ? AND user_id = ?').run(guildId, userId);
  }
}

function resetAll(guildId, type = 'all') {
  if (type === 'messages') {
    db.prepare('UPDATE user_stats SET messages = 0 WHERE guild_id = ?').run(guildId);
  } else if (type === 'voice') {
    for (const k of voiceSessions.keys()) if (k.startsWith(`${guildId}:`)) voiceSessions.delete(k);
    db.prepare('UPDATE user_stats SET voice_seconds = 0 WHERE guild_id = ?').run(guildId);
  } else {
    for (const k of voiceSessions.keys()) if (k.startsWith(`${guildId}:`)) voiceSessions.delete(k);
    db.prepare('DELETE FROM user_stats WHERE guild_id = ?').run(guildId);
  }
}

function leaderboard(guildId, type = 'messages', limit = 50) {
  if (type === 'voice') {
    return db.prepare('SELECT user_id, voice_seconds AS value FROM user_stats WHERE guild_id = ? AND voice_seconds > 0 ORDER BY voice_seconds DESC LIMIT ?').all(guildId, limit);
  }
  return db.prepare('SELECT user_id, messages AS value FROM user_stats WHERE guild_id = ? AND messages > 0 ORDER BY messages DESC LIMIT ?').all(guildId, limit);
}

// Periodically checkpoint active voice sessions every 2 minutes so restarts don't lose time
setInterval(() => {
  const now = Date.now();
  for (const [key, joinedAt] of voiceSessions.entries()) {
    const [guildId, userId] = key.split(':');
    const elapsed = Math.floor((now - joinedAt) / 1000);
    if (elapsed >= 60) {
      addVoiceStmt.run(guildId, userId, elapsed);
      voiceSessions.set(key, now);
    }
  }
}, 120_000).unref();

module.exports = { addMessage, onVoiceUpdate, getStats, resetUser, resetAll, leaderboard };
