const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
  ModalBuilder,
  PermissionFlagsBits: P,
  RoleSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');
const { respond, UserError } = require('../core/context');
const { parseColor } = require('../core/util');
const { parseEmbedJson } = require('../core/embedUtil');
const V = require('../core/verification');
const theme = require('../core/theme');
const ui = require('../core/ui');

function render(guild) {
  const c = V.cfg(guild.id);
  const embed = ui.card({
    icon: '🛡️',
    title: 'OAuth2 Verification Setup Wizard',
    desc: 'Set up your customizable verification embed. When members click Verify, they authorize via Discord OAuth2 (`identify`, `email`, `guilds.join`) and automatically receive server access.',
    color: theme.get(guild.id).soft,
    fields: [
      { name: '📢 Verification Channel', value: c.channelId ? `<#${c.channelId}>` : '*Not set*', inline: true },
      { name: '🎖️ Verified Role', value: c.roleId ? `<@&${c.roleId}>` : '*Auto / Default*', inline: true },
      { name: '⚡ Access Mode', value: c.mode === 'role' ? '`Give Role`' : '`Default Access`', inline: true },
      { name: '📜 Log Channel', value: c.logChannelId ? `<#${c.logChannelId}>` : '*Not set*', inline: true },
      { name: '🎨 Custom Embed', value: c.embed ? '`✅ Customized`' : '`Default`', inline: true },
      { name: '🔘 Button', value: `${c.buttonEmoji || ''} \`${c.buttonLabel || 'Verify Account'}\``.trim(), inline: true },
      { name: '🔗 OAuth2 Redirect URI (add in Discord Dev Portal)', value: `\`${V.getRedirectUri()}\``, inline: false },
    ],
    hint: 'Use the menus & buttons below to configure, preview, or send your verification panel.',
  });

  const chRow = new ActionRowBuilder().addComponents(
    new ChannelSelectMenuBuilder().setCustomId('vwizard:channel').setPlaceholder('Select Verification Channel').setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
  );
  const roleRow = new ActionRowBuilder().addComponents(
    new RoleSelectMenuBuilder().setCustomId('vwizard:role').setPlaceholder('Select Verified Role to Give')
  );
  const logRow = new ActionRowBuilder().addComponents(
    new ChannelSelectMenuBuilder().setCustomId('vwizard:log').setPlaceholder('Optional: Select Verification Log Channel').setChannelTypes(ChannelType.GuildText)
  );
  const btnRow1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('vwizard:embed').setLabel('Customize Embed').setEmoji('🎨').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('vwizard:json').setLabel('Paste JSON').setEmoji('📄').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('vwizard:button').setLabel('Edit Button').setEmoji('🔘').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('vwizard:mode').setLabel(c.mode === 'role' ? 'Mode: Give Role' : 'Mode: Default').setEmoji('⚡').setStyle(ButtonStyle.Secondary)
  );
  const btnRow2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('vwizard:send').setLabel('Send Panel').setEmoji('🚀').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('vwizard:preview').setLabel('Preview').setEmoji('👁️').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('vwizard:reset').setLabel('Reset Embed').setStyle(ButtonStyle.Danger)
  );

  return { embeds: [embed], components: [chRow, roleRow, logRow, btnRow1, btnRow2] };
}

module.exports = {
  id: 'vwizard',
  render,
  async run(client, i) {
    try {
      if (!i.memberPermissions?.has(P.ManageGuild)) {
        throw new UserError('Permission denied', 'You need Manage Server to configure verification.');
      }
      const action = i.customId.split(':')[1];
      const g = i.guild;

      if (action === 'channel') {
        V.saveCfg(g.id, { channelId: i.values[0] });
        return i.update(render(g));
      }
      if (action === 'role') {
        V.saveCfg(g.id, { roleId: i.values[0], mode: 'role' });
        return i.update(render(g));
      }
      if (action === 'log') {
        V.saveCfg(g.id, { logChannelId: i.values[0] });
        return i.update(render(g));
      }
      if (action === 'mode') {
        const cur = V.cfg(g.id);
        V.saveCfg(g.id, { mode: cur.mode === 'role' ? 'default' : 'role' });
        return i.update(render(g));
      }
      if (action === 'reset') {
        V.saveCfg(g.id, { embed: null, buttonLabel: 'Verify Account', buttonEmoji: '🛡️' });
        return i.update(render(g));
      }
      if (action === 'preview') {
        return i.reply({ ...V.panelMessage(g.id), ephemeral: true });
      }
      if (action === 'embed') {
        const cur = V.cfg(g.id).embed || {};
        const modal = new ModalBuilder().setCustomId('vwizard:embed_m').setTitle('Customize Verification Embed').addComponents(
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('title').setLabel('Title').setStyle(TextInputStyle.Short).setValue(cur.title || '🛡️ Server Verification').setRequired(false).setMaxLength(200)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('desc').setLabel('Description').setStyle(TextInputStyle.Paragraph).setValue(cur.description || 'Click the button below to verify your Discord account and unlock access!').setRequired(false).setMaxLength(1500)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('color').setLabel('Hex Color (e.g. #a8e6cf)').setStyle(TextInputStyle.Short).setValue(cur.color ? `#${cur.color.toString(16).padStart(6, '0')}` : '#a8e6cf').setRequired(false).setMaxLength(10)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('image').setLabel('Image URL (optional)').setStyle(TextInputStyle.Short).setValue(cur.image || '').setRequired(false).setMaxLength(300)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('footer').setLabel('Footer text (optional)').setStyle(TextInputStyle.Short).setValue(cur.footer || 'Powered by Kat Verification').setRequired(false).setMaxLength(200))
        );
        return i.showModal(modal);
      }
      if (action === 'embed_m') {
        const next = {};
        const t = i.fields.getTextInputValue('title').trim();
        const d = i.fields.getTextInputValue('desc').trim();
        const cRaw = i.fields.getTextInputValue('color').trim();
        const img = i.fields.getTextInputValue('image').trim();
        const f = i.fields.getTextInputValue('footer').trim();
        if (t) next.title = t;
        if (d) next.description = d;
        if (cRaw) { const col = parseColor(cRaw); if (col != null) next.color = col; }
        if (img && /^https?:\/\//i.test(img)) next.image = img;
        if (f) next.footer = f;
        V.saveCfg(g.id, { embed: Object.keys(next).length ? next : null });
        return i.update(render(g));
      }
      if (action === 'json') {
        const modal = new ModalBuilder().setCustomId('vwizard:json_m').setTitle('Paste Verification Embed JSON').addComponents(
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('json').setLabel('Discord Embed JSON').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(3900))
        );
        return i.showModal(modal);
      }
      if (action === 'json_m') {
        const parsed = parseEmbedJson(i.fields.getTextInputValue('json'));
        V.saveCfg(g.id, { embed: parsed });
        return i.update(render(g));
      }
      if (action === 'button') {
        const cur = V.cfg(g.id);
        const modal = new ModalBuilder().setCustomId('vwizard:button_m').setTitle('Customize Verify Button').addComponents(
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('label').setLabel('Button Label').setStyle(TextInputStyle.Short).setValue(cur.buttonLabel || 'Verify Account').setRequired(true).setMaxLength(80)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('emoji').setLabel('Button Emoji (optional)').setStyle(TextInputStyle.Short).setValue(cur.buttonEmoji || '🛡️').setRequired(false).setMaxLength(30))
        );
        return i.showModal(modal);
      }
      if (action === 'button_m') {
        V.saveCfg(g.id, {
          buttonLabel: i.fields.getTextInputValue('label').trim(),
          buttonEmoji: i.fields.getTextInputValue('emoji').trim() || null,
        });
        return i.update(render(g));
      }
      if (action === 'send') {
        const cur = V.cfg(g.id);
        const ch = (cur.channelId && g.channels.cache.get(cur.channelId)) || i.channel;
        const msg = await ch.send(V.panelMessage(g.id));
        V.saveCfg(g.id, { channelId: ch.id });
        return i.reply({ embeds: [ui.ok('Verification panel sent!', `Posted in ${ch}. [Jump to panel](${msg.url})`)], ephemeral: true });
      }
    } catch (err) {
      if (err instanceof UserError) return respond(i, ui.err(err.title, err.desc, err.hint));
      console.error('[vwizard]', err);
      return respond(i, ui.err('Wizard error', err.message || 'Could not update verification wizard.'));
    }
  },
};
