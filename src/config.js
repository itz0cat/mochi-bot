// Everything brand-related lives here so you can change bot name, appearance, bio & colors in ONE place (or via .env).
const botName = process.env.BOT_NAME || 'Kat';
const botEmoji = process.env.BOT_EMOJI || '';
const defaultPrefix = process.env.DEFAULT_PREFIX || '.';

module.exports = {
  brand: {
    name: botName,
    emoji: botEmoji,
    avatar: process.env.BOT_AVATAR || '', // Optional image URL to auto-update bot avatar on boot
    bio: process.env.BOT_BIO || `${botEmoji ? `${botEmoji} ` : ''}${botName} — All-in-one Events, Giveaways, Tickets, OAuth2 Verification & Anti-Nuke/AutoMod.\nPrefix: ${defaultPrefix} or /help • Active in {servers} servers.`,
    statuses: [
      { text: `${defaultPrefix}help • {servers} servers`, type: 'Listening' },
      { text: `{members} members • Prefix ${defaultPrefix}`, type: 'Watching' },
      { text: `/wizard • Events, Tickets & Anti-Nuke`, type: 'Listening' },
    ],
  },
  defaultPrefix,
  owners: (process.env.OWNER_IDS || '').split(',').map((s) => s.trim()).filter(Boolean),
  links: {
    support: process.env.SUPPORT_URL || '',
    vote: process.env.VOTE_URL || '',
    reportChannel: process.env.REPORT_CHANNEL_ID || '',
  },
  // Teal Night default palette semantic tokens.
  colors: {
    primary: 0x1fb5a0,    // #1FB5A0 - info / default
    soft: 0xa8e6cf,       // #A8E6CF - success
    highlight: 0xf2c14e,  // #F2C14E - warn / highlights
    error: 0xe4572e,      // #E4572E - error / destructive
    background: 0x1e2a2f, // #1E2A2F - dark surface
  },
};
