const V = require('../core/verification');
const { db } = require('../core/db');
const { parseColor } = require('../core/util');
const { parseEmbedAttachment } = require('../core/embedUtil');
const vwizard = require('../components/verification');
const ui = require('../core/ui');

module.exports = {
  category: {
    key: 'verification',
    label: 'Verification',
    emoji: '🛡️',
    desc: 'OAuth2 verification, customizable panels and member recovery',
    color: V.COLOR,
  },
  commands: [{
    name: 'verification',
    aliases: ['verify', 'oauthverify', 'vsetup', 'verifypanel'],
    defaultSub: 'wizard',
    description: 'OAuth2 member verification system',
    perms: ['ManageGuild'],
    subs: [
      {
        name: 'wizard',
        description: 'Open the interactive OAuth2 verification setup wizard',
        async run(ctx) {
          await ctx.reply(vwizard.render(ctx.guild), { ephemeral: true });
        },
      },
      {
        name: 'post',
        description: 'Post the customizable OAuth2 verification panel',
        options: [
          { name: 'channel', type: 'channel', channelTypes: ['text', 'news'], description: 'Channel to post in (defaults to configured or current)' },
        ],
        async run(ctx) {
          const cur = V.cfg(ctx.guild.id);
          const ch = ctx.chan('channel') || (cur.channelId && ctx.guild.channels.cache.get(cur.channelId)) || ctx.channel;
          const msg = await ch.send(V.panelMessage(ctx.guild.id));
          V.saveCfg(ctx.guild.id, { channelId: ch.id });
          await ctx.reply(ui.ok('Verification panel posted', `Sent to ${ch}.`, { hint: msg.url }), { ephemeral: true });
        },
      },
      {
        name: 'embed',
        description: 'Customize the verification embed manually or by uploading a JSON file',
        options: [
          { name: 'title', type: 'string', max: 200, description: 'Embed title' },
          { name: 'description', type: 'string', max: 1500, description: 'Embed description' },
          { name: 'color', type: 'string', max: 20, description: 'Hex color like #a8e6cf' },
          { name: 'footer', type: 'string', max: 200, description: 'Footer text' },
          { name: 'image', type: 'string', max: 300, description: 'Image URL' },
          { name: 'button_label', type: 'string', max: 80, description: 'Verify button label' },
          { name: 'button_emoji', type: 'string', max: 30, description: 'Verify button emoji' },
          { name: 'embed_file', type: 'file', description: 'Upload a .json embed file' },
        ],
        async run(ctx) {
          const cur = V.cfg(ctx.guild.id);
          let embed = cur.embed ? { ...cur.embed } : {};
          const file = ctx.interaction?.options?.getAttachment?.('embed_file') || ctx.message?.attachments?.first();
          if (file) embed = await parseEmbedAttachment(file);
          if (ctx.str('title')) embed.title = ctx.str('title');
          if (ctx.str('description')) embed.description = ctx.str('description');
          if (ctx.str('footer')) embed.footer = ctx.str('footer');
          if (ctx.str('image') && /^https?:\/\//i.test(ctx.str('image'))) embed.image = ctx.str('image');
          if (ctx.str('color')) {
            const c = parseColor(ctx.str('color'));
            if (c != null) embed.color = c;
          }
          const patch = { embed: Object.keys(embed).length ? embed : cur.embed };
          if (ctx.str('button_label')) patch.buttonLabel = ctx.str('button_label');
          if (ctx.str('button_emoji')) patch.buttonEmoji = ctx.str('button_emoji');
          V.saveCfg(ctx.guild.id, patch);
          await ctx.reply({ content: '✅ Verification embed updated! Preview:', ...V.panelMessage(ctx.guild.id) }, { ephemeral: true });
        },
      },
      {
        name: 'stats',
        description: 'View OAuth2 verified members count',
        async run(ctx) {
          const row = db.prepare('SELECT COUNT(*) AS n FROM verified_users WHERE guild_id = ?').get(ctx.guild.id);
          const recent = db.prepare('SELECT user_id, username, verified_at FROM verified_users WHERE guild_id = ? ORDER BY verified_at DESC LIMIT 10').all(ctx.guild.id);
          await ctx.reply(ui.card({
            icon: '🛡️',
            title: `${row.n} Verified Members`,
            desc: recent.length ? recent.map((r) => `• <@${r.user_id}> (\`${r.username}\`)`).join('\n') : 'No OAuth2 verifications yet.',
            color: V.COLOR,
          }), { ephemeral: true });
        },
      },
      {
        name: 'pull',
        description: 'Re-join OAuth2 verified members to this server',
        perms: ['Administrator'],
        async run(ctx) {
          await ctx.defer({ ephemeral: true });
          const rows = db.prepare('SELECT user_id, access_token FROM verified_users WHERE guild_id = ?').all(ctx.guild.id);
          let joined = 0;
          for (const r of rows) {
            const res = await fetch(`https://discord.com/api/v10/guilds/${ctx.guild.id}/members/${r.user_id}`, {
              method: 'PUT',
              headers: { Authorization: `Bot ${process.env.TOKEN}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({ access_token: r.access_token }),
            }).catch(() => null);
            if (res && (res.status === 201 || res.status === 204)) joined++;
          }
          await ctx.reply(ui.ok('Member pull complete', `Processed **${rows.length}** verified users (**${joined}** active/joined).`), { ephemeral: true });
        },
      },
    ],
  }],
};
