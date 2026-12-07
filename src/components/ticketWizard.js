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
const T = require('../core/tickets');
const theme = require('../core/theme');
const ui = require('../core/ui');

function render(guild) {
  const c = T.cfg(guild.id);
  const embed = ui.card({
    icon: '🎫',
    title: 'Ticket Setup Wizard',
    desc: 'Configure your support ticket system below, customize the panel embed & button, and send it when ready.',
    color: theme.get(guild.id).primary,
    fields: [
      { name: '🛡️ Support Role', value: c.staffRole ? `<@&${c.staffRole}>` : '*Not set*', inline: true },
      { name: '📁 Ticket Category', value: c.category ? `<#${c.category}>` : '*Not set*', inline: true },
      { name: '📜 Log Channel', value: c.logChannel ? `<#${c.logChannel}>` : '*Not set*', inline: true },
      { name: '📢 Panel Channel', value: c.panelChannel ? `<#${c.panelChannel}>` : '*Not set*', inline: true },
      { name: '🎨 Custom Embed', value: c.panelEmbed ? '`✅ Customized`' : '`Default`', inline: true },
      { name: '📝 Ticket Form', value: c.formEnabled ? `\`ON (${(c.formQuestions || []).length} Qs)\`` : '`OFF (1-click)`', inline: true },
      { name: '📂 Categories', value: c.categories?.length ? `\`${c.categories.length} (${c.categoryMode === 'per_category' ? 'Separate' : 'Single'})\`` : '`Button Mode`', inline: true },
    ],
    hint: `Button: ${c.buttonEmoji || ''} ${c.buttonLabel || 'Create ticket'} • Add categories for a dropdown menu.`,
  });

  const roleRow = new ActionRowBuilder().addComponents(
    new RoleSelectMenuBuilder().setCustomId('twizard:role').setPlaceholder('Select Support Staff Role')
  );
  const catRow = new ActionRowBuilder().addComponents(
    new ChannelSelectMenuBuilder().setCustomId('twizard:cat').setPlaceholder('Select Ticket Category').setChannelTypes(ChannelType.GuildCategory)
  );
  const panelRow = new ActionRowBuilder().addComponents(
    new ChannelSelectMenuBuilder().setCustomId('twizard:panel').setPlaceholder('Select Panel Channel (where users click Create Ticket)').setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
  );
  const btnRow1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('twizard:embed').setLabel('Customize Embed').setEmoji('🎨').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('twizard:json').setLabel('Paste JSON').setEmoji('📄').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('twizard:button').setLabel('Edit Button').setEmoji('🔘').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('twizard:form').setLabel('Ticket Form').setEmoji('📝').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('twizard:autocreate').setLabel('Auto-Create').setEmoji('✨').setStyle(ButtonStyle.Secondary)
  );
  const btnRow2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('twizard:send').setLabel('Send Panel').setEmoji('🚀').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('twizard:cats').setLabel('Categories').setEmoji('📂').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('twizard:catmode').setLabel(c.categoryMode === 'per_category' ? 'Mode: Separate' : 'Mode: Single').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('twizard:preview').setLabel('Preview').setEmoji('👁️').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('twizard:reset').setLabel('Reset').setStyle(ButtonStyle.Danger)
  );

  return { embeds: [embed], components: [roleRow, catRow, panelRow, btnRow1, btnRow2] };
}

module.exports = {
  id: 'twizard',
  render,
  async run(client, i) {
    try {
      if (!i.memberPermissions?.has(P.ManageGuild)) {
        throw new UserError('Permission denied', 'You need Manage Server to configure tickets.');
      }
      const action = i.customId.split(':')[1];
      const g = i.guild;

      if (action === 'role') {
        T.saveCfg(g.id, { staffRole: i.values[0] });
        return i.update(render(g));
      }
      if (action === 'cat') {
        T.saveCfg(g.id, { category: i.values[0] });
        return i.update(render(g));
      }
      if (action === 'panel') {
        T.saveCfg(g.id, { panelChannel: i.values[0] });
        return i.update(render(g));
      }
      if (action === 'catmode') {
        const cur = T.cfg(g.id);
        T.saveCfg(g.id, { categoryMode: cur.categoryMode === 'per_category' ? 'single' : 'per_category' });
        return i.update(render(g));
      }
      if (action === 'cats') {
        const cur = T.cfg(g.id);
        const existing = (cur.categories || []).map((c) => `${c.emoji || '🎫'} | ${c.label} | ${c.description || ''} | ${c.channelCategoryId || ''}`).join('\n');
        const modal = new ModalBuilder().setCustomId('twizard:cats_m').setTitle('Ticket Dropdown Categories').addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId('cats')
              .setLabel('emoji | name | desc | categoryId (blank=button)')
              .setStyle(TextInputStyle.Paragraph)
              .setPlaceholder('🎫 | General Support | Ask anything\n🛒 | Purchases | Billing help | 123456789012345678')
              .setValue(existing)
              .setRequired(false)
              .setMaxLength(1500)
          )
        );
        return i.showModal(modal);
      }
      if (action === 'cats_m') {
        const raw = i.fields.getTextInputValue('cats').trim();
        const categories = raw
          ? raw.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 25).map((line, idx) => {
              const parts = line.split('|').map((s) => s.trim());
              const hasEmoji = parts.length >= 2 && parts[0].length <= 8;
              const emoji = hasEmoji ? parts[0] : '🎫';
              const label = (hasEmoji ? parts[1] : parts[0]) || `Category ${idx + 1}`;
              const description = (hasEmoji ? parts[2] : parts[1]) || '';
              const channelCategoryId = (hasEmoji ? parts[3] : parts[2]) || null;
              return { id: `cat_${idx + 1}`, emoji, label: label.slice(0, 80), description: description.slice(0, 100), channelCategoryId: /^\d{15,22}$/.test(channelCategoryId || '') ? channelCategoryId : null };
            })
          : [];
        T.saveCfg(g.id, { categories });
        return i.update(render(g));
      }
      if (action === 'reset') {
        T.saveCfg(g.id, { panelEmbed: null, categories: [], buttonLabel: 'Create ticket', buttonEmoji: '🎫', buttonStyle: ButtonStyle.Primary });
        return i.update(render(g));
      }
      if (action === 'preview') {
        return i.reply({ ...T.panelMessage(null, null, g.id), ephemeral: true });
      }
      if (action === 'embed') {
        const cur = T.cfg(g.id).panelEmbed || {};
        const modal = new ModalBuilder().setCustomId('twizard:embed_m').setTitle('Customize Ticket Panel Embed').addComponents(
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('title').setLabel('Embed Title').setStyle(TextInputStyle.Short).setValue(cur.title || 'Need help?').setRequired(false).setMaxLength(200)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('desc').setLabel('Embed Description').setStyle(TextInputStyle.Paragraph).setValue(cur.description || 'Press the button below and a private channel will open just for you and our staff.').setRequired(false).setMaxLength(1500)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('color').setLabel('Hex Color (e.g. #aed9f7)').setStyle(TextInputStyle.Short).setValue(cur.color ? `#${cur.color.toString(16).padStart(6, '0')}` : '#aed9f7').setRequired(false).setMaxLength(10)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('image').setLabel('Image URL (optional)').setStyle(TextInputStyle.Short).setValue(cur.image || '').setRequired(false).setMaxLength(300)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('footer').setLabel('Footer text (optional)').setStyle(TextInputStyle.Short).setValue(cur.footer || 'One open ticket at a time, please.').setRequired(false).setMaxLength(200))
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
        T.saveCfg(g.id, { panelEmbed: Object.keys(next).length ? next : null });
        return i.update(render(g));
      }
      if (action === 'json') {
        const modal = new ModalBuilder().setCustomId('twizard:json_m').setTitle('Paste Ticket Embed JSON').addComponents(
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('json').setLabel('Discord Embed JSON').setStyle(TextInputStyle.Paragraph).setPlaceholder('{"title":"Support","description":"Click below!","color":"#1FB5A0"}').setRequired(true).setMaxLength(4000))
        );
        return i.showModal(modal);
      }
      if (action === 'json_m') {
        const parsed = parseEmbedJson(i.fields.getTextInputValue('json'));
        T.saveCfg(g.id, { panelEmbed: parsed });
        return i.update(render(g));
      }
      if (action === 'button') {
        const cur = T.cfg(g.id);
        const modal = new ModalBuilder().setCustomId('twizard:button_m').setTitle('Customize Ticket Button').addComponents(
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('label').setLabel('Button Label').setStyle(TextInputStyle.Short).setValue(cur.buttonLabel || 'Create ticket').setRequired(true).setMaxLength(80)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('emoji').setLabel('Button Emoji (leave blank for none)').setStyle(TextInputStyle.Short).setValue(cur.buttonEmoji || '🎫').setRequired(false).setMaxLength(30)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('style').setLabel('Style: blue, green, grey, red').setStyle(TextInputStyle.Short).setValue('blue').setRequired(false).setMaxLength(10))
        );
        return i.showModal(modal);
      }
      if (action === 'button_m') {
        const label = i.fields.getTextInputValue('label').trim();
        const emoji = i.fields.getTextInputValue('emoji').trim() || null;
        const s = i.fields.getTextInputValue('style').trim().toLowerCase();
        const styleMap = { blue: ButtonStyle.Primary, primary: ButtonStyle.Primary, green: ButtonStyle.Success, success: ButtonStyle.Success, grey: ButtonStyle.Secondary, gray: ButtonStyle.Secondary, secondary: ButtonStyle.Secondary, red: ButtonStyle.Danger, danger: ButtonStyle.Danger };
        T.saveCfg(g.id, { buttonLabel: label, buttonEmoji: emoji, buttonStyle: styleMap[s] || ButtonStyle.Primary });
        return i.update(render(g));
      }
      if (action === 'form') {
        const cur = T.cfg(g.id);
        const qLines = (cur.formQuestions || []).map((q) => q.label).join('\n');
        const modal = new ModalBuilder().setCustomId('twizard:form_m').setTitle('Ticket Opening Form').addComponents(
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('enabled').setLabel('Enable Form? (yes / no)').setStyle(TextInputStyle.Short).setValue(cur.formEnabled ? 'yes' : 'no').setRequired(true)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('title').setLabel('Form Modal Title').setStyle(TextInputStyle.Short).setValue(cur.formTitle || 'Open a ticket').setRequired(true).setMaxLength(45)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('questions').setLabel('Questions (one per line, max 5)').setStyle(TextInputStyle.Paragraph).setValue(qLines || 'What do you need help with?').setRequired(false).setMaxLength(1000))
        );
        return i.showModal(modal);
      }
      if (action === 'form_m') {
        const en = /^(yes|true|on|1|y)$/i.test(i.fields.getTextInputValue('enabled').trim());
        const title = i.fields.getTextInputValue('title').trim() || 'Open a ticket';
        const lines = i.fields.getTextInputValue('questions').split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 5);
        const questions = lines.map((label) => ({ label: label.slice(0, 45), placeholder: 'Type your answer...', style: 'paragraph', required: true }));
        T.saveCfg(g.id, { formEnabled: en, formTitle: title, formQuestions: questions.length ? questions : T.defaults.formQuestions });
        return i.update(render(g));
      }
      if (action === 'autocreate') {
        await i.deferUpdate();
        const cur = T.cfg(g.id);
        const reason = `Ticket wizard auto-create by ${i.user.tag}`;
        const role = (cur.staffRole && g.roles.cache.get(cur.staffRole)) || (await g.roles.create({ name: 'Ticket support', color: theme.get(g.id).primary, mentionable: true, reason }));
        const category = (cur.category && g.channels.cache.get(cur.category)) || (await g.channels.create({
          name: 'Tickets', type: ChannelType.GuildCategory, reason,
          permissionOverwrites: [
            { id: g.roles.everyone, deny: [P.ViewChannel] },
            { id: role.id, allow: [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles] },
            { id: client.user.id, allow: [P.ViewChannel, P.SendMessages, P.ManageChannels, P.ManageMessages, P.EmbedLinks, P.AttachFiles] },
          ],
        }));
        const log = (cur.logChannel && g.channels.cache.get(cur.logChannel)) || (await g.channels.create({ name: 'ticket-logs', type: ChannelType.GuildText, parent: category.id, reason }));
        const panel = (cur.panelChannel && g.channels.cache.get(cur.panelChannel)) || (await g.channels.create({
          name: 'create-a-ticket', type: ChannelType.GuildText, reason,
          permissionOverwrites: [
            { id: g.roles.everyone, allow: [P.ViewChannel, P.ReadMessageHistory], deny: [P.SendMessages] },
            { id: client.user.id, allow: [P.ViewChannel, P.SendMessages, P.EmbedLinks] },
          ],
        }));
        T.saveCfg(g.id, { staffRole: role.id, category: category.id, logChannel: log.id, panelChannel: panel.id });
        return i.editReply(render(g));
      }
      if (action === 'send') {
        const cur = T.cfg(g.id);
        const ch = (cur.panelChannel && g.channels.cache.get(cur.panelChannel)) || i.channel;
        const msg = await ch.send(T.panelMessage(null, null, g.id));
        T.saveCfg(g.id, { panelChannel: ch.id });
        return i.reply({ embeds: [ui.ok('Ticket panel sent!', `Posted in ${ch}. [Jump to panel](${msg.url})`)], ephemeral: true });
      }
    } catch (err) {
      if (err instanceof UserError) return respond(i, ui.err(err.title, err.desc, err.hint));
      console.error('[twizard]', err);
      return respond(i, ui.err('Wizard error', err.message || 'Could not update ticket wizard.'));
    }
  },
};
