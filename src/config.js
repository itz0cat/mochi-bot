// Everything brand-related lives here so you can change bot name, appearance, bio & colors in ONE place (or via .env).
const botName = process.env.BOT_NAME || 'Mochi';
const botEmoji = process.env.BOT_EMOJI || '🍡';
const defaultPrefix = process.env.DEFAULT_PREFIX || '.';

module.exports = {
  brand: {
    name: botName,
    emoji: botEmoji,
    avatar: process.env.BOT_AVATAR || '', // Optional image URL to auto-update bot avatar on boot
    bio: process.env.BOT_BIO || `${botEmoji} ${botName} — All-in-one Events, Giveaways, Roti-style Tickets, OAuth2 Verification & Wick-style Anti-Nuke/AutoMod.\nPrefix: ${defaultPrefix} or /help • Active in {servers} servers.`,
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
  // Pastel palette. Each area of the bot has its own bar colour; errors are always cherry.
  colors: {
    strawberry: 0xffb7d5, // brand, general info
    matcha: 0xa8e6cf,     // success
    lavender: 0xcdb4f6,   // moderation, system
    butter: 0xfff1a8,     // warnings
    peach: 0xffd3b6,      // giveaways / events, social
    sky: 0xaed9f7,        // tickets, utility
    cherry: 0xff9aa2,     // errors, destructive
    mint: 0xc7f0db,       // logs
  },
};
