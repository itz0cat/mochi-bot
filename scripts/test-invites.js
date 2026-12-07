const assert = require('assert');
const { db, kv } = require('../src/core/db');
const I = require('../src/core/invites');

const GID = '999000111222333444';
const INV_A = '111111111111111111';
const INV_B = '222222222222222222';
const USER_1 = '333333333333333333';
const USER_2 = '444444444444444444';
const USER_3 = '555555555555555555';
const USER_4 = '666666666666666666';

function cleanup() {
  db.prepare('DELETE FROM invite_stats WHERE guild_id = ?').run(GID);
  db.prepare('DELETE FROM invite_members WHERE guild_id = ?').run(GID);
  kv.wipe(GID);
}

cleanup();
I.saveCfg(GID, { minAge: 7, blacklist: [INV_B], countBots: false, countRejoins: false, countFake: false });

const oldAccount = Date.now() - 30 * 86400000;
const youngAccount = Date.now() - 1 * 86400000;

// 1. Cycle: join -> leave -> rejoin -> leave -> rejoin
I.recordJoinInDb({ guildId: GID, memberId: USER_1, accountCreatedAt: oldAccount, inviterId: INV_A, code: 'abc' });
assert.strictEqual(I.statsOf(GID, INV_A).total, 1, 'After 1st join, total should be 1');

I.recordLeaveInDb({ guildId: GID, memberId: USER_1 });
assert.strictEqual(I.statsOf(GID, INV_A).total, 0, 'After 1st leave, total should be 0');

I.recordJoinInDb({ guildId: GID, memberId: USER_1, accountCreatedAt: oldAccount, inviterId: INV_A, code: 'abc' });
assert.strictEqual(I.statsOf(GID, INV_A).total, 1, 'After 1st rejoin, total should be 1');

I.recordLeaveInDb({ guildId: GID, memberId: USER_1 });
assert.strictEqual(I.statsOf(GID, INV_A).total, 0, 'After 2nd leave, total should be 0');

I.recordJoinInDb({ guildId: GID, memberId: USER_1, accountCreatedAt: oldAccount, inviterId: INV_A, code: 'abc' });
assert.strictEqual(I.statsOf(GID, INV_A).total, 1, 'After 2nd rejoin, total should be 1');

// 2. Young account: regular+1, fake+1 => net 0, and leave keeps net 0
I.recordJoinInDb({ guildId: GID, memberId: USER_2, accountCreatedAt: youngAccount, inviterId: INV_A, code: 'abc' });
assert.strictEqual(I.statsOf(GID, INV_A).total, 1, 'Young account should not lower or raise total (stays 1)');
I.recordLeaveInDb({ guildId: GID, memberId: USER_2 });
assert.strictEqual(I.statsOf(GID, INV_A).total, 1, 'Young account leaving should keep total at 1');

// 3. Blacklisted inviter
I.recordJoinInDb({ guildId: GID, memberId: USER_3, accountCreatedAt: oldAccount, inviterId: INV_B, code: 'xyz' });
assert.strictEqual(I.statsOf(GID, INV_B).total, 0, 'Blacklisted inviter should have 0 total');

// 4. Two inviters (non-blacklisted second inviter)
const INV_C = '777777777777777777';
I.recordJoinInDb({ guildId: GID, memberId: USER_4, accountCreatedAt: oldAccount, inviterId: INV_C, code: 'c1' });
assert.strictEqual(I.statsOf(GID, INV_C).total, 1, 'Inviter C should have 1');
assert.strictEqual(I.statsOf(GID, INV_A).total, 1, 'Inviter A should still have 1');

cleanup();
console.log('ALL INVITE TESTS PASSED!');
