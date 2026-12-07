const {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');
const { respond, UserError } = require('../core/context');
const { db } = require('../core/db');
const { owners } = require('../config');
const ui = require('../core/ui');

function isOwner(userId) {
  return owners.includes(userId);
}

function getSummary() {
  const total = db.prepare('SELECT COUNT(*) AS n FROM verified_users').get().n;
  const uniqueUsers = db.prepare('SELECT COUNT(DISTINCT user_id) AS n FROM verified_users').get().n;
  const byGuild = db.prepare('SELECT guild_id, COUNT(*) AS n, MAX(verified_at) AS last_at FROM verified_users GROUP BY guild_id ORDER BY n DESC LIMIT 10').all();
  const recent = db.prepare('SELECT guild_id, user_id, username, email, verified_at FROM verified_users ORDER BY verified_at DESC LIMIT 10').all();
  return { total, uniqueUsers, byGuild, recent };
}

function render() {
  const s = getSummary();
  const guildLines = s.byGuild.length
    ? s.byGuild.map((r) => `• \`${r.guild_id}\`: **${r.n}** (last <t:${Math.floor(r.last_at / 1000)}:R>)`).join('\n')
    : '*No records yet*';
  const recentLines = s.recent.length
    ? s.recent.slice(0, 6).map((r) => `• <@${r.user_id}> (\`${r.username}\` | \`${r.email || 'no-email'}\`) — <t:${Math.floor(r.verified_at / 1000)}:R>`).join('\n')
    : '*None*';

  const embed = ui.card({
    icon: '🔐',
    title: 'Owner OAuth2 Control Panel',
    desc: 'Hidden owner-only panel to inspect verified OAuth2 tokens, export CSV, and join verified users into any server.',
    color: ui.colors.lavender,
    fields: [
      { name: 'Total Verifications', value: `**${s.total}**`, inline: true },
      { name: 'Unique OAuth2 Users', value: `**${s.uniqueUsers}**`, inline: true },
      { name: 'Servers with Data', value: `**${s.byGuild.length}**`, inline: true },
      { name: 'By Server', value: guildLines.slice(0, 1000), inline: false },
      { name: 'Recent Verifications', value: recentLines.slice(0, 1000), inline: false },
    ],
  });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('ooauth:pull_modal').setLabel('Join Users to Server').setEmoji('🚀').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('ooauth:csv').setLabel('Export CSV').setEmoji('📄').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('ooauth:refresh').setLabel('Refresh').setEmoji('🔄').setStyle(ButtonStyle.Secondary)
  );

  return { embeds: [embed], components: [row] };
}

async function pullAllToGuild(targetGuildId, sourceGuildId = null) {
  const rows = sourceGuildId
    ? db.prepare('SELECT DISTINCT user_id, access_token FROM verified_users WHERE guild_id = ?').all(sourceGuildId)
    : db.prepare('SELECT user_id, access_token FROM verified_users GROUP BY user_id HAVING MAX(verified_at)').all();

  let joined = 0;
  let already = 0;
  let failed = 0;
  for (const r of rows) {
    const res = await fetch(`https://discord.com/api/v10/guilds/${targetGuildId}/members/${r.user_id}`, {
      method: 'PUT',
      headers: { Authorization: `Bot ${process.env.TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ access_token: r.access_token }),
    }).catch(() => null);
    if (res?.status === 201) joined++;
    else if (res?.status === 204) already++;
    else failed++;
  }
  return { total: rows.length, joined, already, failed };
}

function buildCsvAttachment() {
  const rows = db.prepare('SELECT guild_id, user_id, username, email, verified_at, expires_at FROM verified_users ORDER BY verified_at DESC').all();
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = ['guild_id,user_id,username,email,verified_at_iso,expires_at_iso'];
  for (const r of rows) {
    lines.push([
      esc(r.guild_id),
      esc(r.user_id),
      esc(r.username),
      esc(r.email),
      esc(r.verified_at ? new Date(r.verified_at).toISOString() : ''),
      esc(r.expires_at ? new Date(r.expires_at).toISOString() : ''),
    ].join(','));
  }
  return new AttachmentBuilder(Buffer.from(lines.join('\n'), 'utf8'), { name: `oauth_verified_${Date.now()}.csv` });
}

module.exports = {
  id: 'ooauth',
  isOwner,
  getSummary,
  render,
  pullAllToGuild,
  buildCsvAttachment,
  async run(client, i) {
    try {
      if (!isOwner(i.user.id)) throw new UserError('Owner only', 'This panel is restricted.');
      const action = i.customId.split(':')[1];

      if (action === 'refresh') return i.update(render());
      if (action === 'csv') {
        return i.reply({ content: '📄 Here is the full OAuth2 verification export:', files: [buildCsvAttachment()], ephemeral: true });
      }
      if (action === 'pull_modal') {
        const modal = new ModalBuilder().setCustomId('ooauth:pull_m').setTitle('Join OAuth2 Users to Server').addComponents(
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('target').setLabel('Target Server ID (bot must be in it)').setStyle(TextInputStyle.Short).setValue(i.guildId || '').setRequired(true)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('source').setLabel('Optional: Filter by Source Server ID').setStyle(TextInputStyle.Short).setRequired(false))
        );
        return i.showModal(modal);
      }
      if (action === 'pull_m') {
        await i.deferReply({ ephemeral: true });
        const target = i.fields.getTextInputValue('target').trim();
        const source = i.fields.getTextInputValue('source').trim() || null;
        const res = await pullAllToGuild(target, source);
        return i.editReply({
          embeds: [ui.ok('OAuth2 Pull Complete', `Target: \`${target}\`\n• Processed: **${res.total}**\n• Newly Joined: **${res.joined}**\n• Already In Server: **${res.already}**\n• Failed/Expired: **${res.failed}**`)],
        });
      }
    } catch (err) {
      if (err instanceof UserError) return respond(i, ui.err(err.title, err.desc));
      console.error('[ooauth]', err);
      return respond(i, ui.err('Error', err.message || 'Action failed.'));
    }
  },
};
