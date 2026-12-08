# Kat: an all-in-one Discord bot

[![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js&logoColor=white)](package.json)
[![discord.js](https://img.shields.io/badge/discord.js-v14-5865F2?logo=discord&logoColor=white)](package.json)
[![Commands](https://img.shields.io/badge/Commands-245-ff69b4)](README.md)

245 commands across 80 top-level slash groups: moderation, interactive ticket wizards (multi-category dropdowns & custom forms), events & giveaways (with message/voice/invite requirements and custom JSON embeds), invite tracker, OAuth2 verification, YouTube screenshot verification, automod & anti-nuke wizards, per-server themes, logs, highlights, config, utility, and Master Config presets. Works with slash commands (`/help`) and a prefix (`.help`).

## Previews

![Mochi Discord /help embed preview](docs/screenshots/mochi-help-preview.png)

![Mochi Discord /giveaway start embed preview](docs/screenshots/mochi-giveaway-preview.png)

![Mochi Discord /warnings embed preview](docs/screenshots/mochi-moderation-preview.png)

## 1. Discord Developer Portal (one time)
1. Create an application, add a Bot, copy the **token**. Copy the **Application ID** and **Client Secret** (for OAuth2 verification).
2. Bot tab > **Privileged Gateway Intents**: switch on **Server Members Intent** and **Message Content Intent**.
3. OAuth2 tab > **Redirects**: add your `OAUTH_REDIRECT_URI` (e.g. `http://your-host:2039/verify/callback`).

## 2. Install and run (Termux Debian / Linux)
```bash
npm install
cp .env.example .env        # fill TOKEN, CLIENT_ID, CLIENT_SECRET, and GUILD_ID
npm run validate            # validates slash commands, generated docs, and presets
npm run deploy              # registers slash commands
npm start
```
- With `GUILD_ID` set, slash commands appear instantly in that server.
  `npm run deploy:global` registers them everywhere (can take a few minutes).
- Invite the bot with `/invite` (includes the `applications.commands` scope).

## 3. Setup Wizards & Key Features
| Command | What it does |
|---|---|
| `/wizard` | All-in-one Setup Wizard Hub |
| `/ticket wizard` | Interactive ticket setup: roles, categories, multi-category dropdowns, custom embeds & opening forms |
| `/verification wizard` | OAuth2 verification setup (`identify`, `email`, `guilds.join`) with customizable embed & role access |
| `/giveaway wizard` | Timed giveaways & instant drops with role/invite/message/voice requirements and JSON embed uploads |
| `/automod wizard` | Interactive AutoMod filters, thresholds, and protection presets |
| `/antinuke` | Anti-Nuke protection: thresholds, quarantine/ban/kick, anti-bot, panic mode & whitelist |
| `/theme` | **Server owner only**: switch presets (`teal-night`, `dark-lime`, `sunset-dark`), custom hex colors & icons |
| `/masterconfig` | Import, dry-run, diff, backup, restore, reset, and export the entire server config as JSON |
| `.subverify` | YouTube subscription screenshot OCR verification with sticky guide |
| `/help` | Permission-aware help menu with paginated categories, command autocomplete & Get Started checklist |

## 4. Master Configuration & Presets
- Read [`MASTER_CONFIG_GUIDE.md`](MASTER_CONFIG_GUIDE.md) or run `/masterconfig guide` to download the guide, JSON Schema (`master-config.schema.json`), and examples.
- Ready-to-use server presets live in `presets/` (`small-community.json`, `gaming-server.json`, `strict-moderation.json`, `support-server.json`, `giveaway-server.json`).
- Regenerate docs after editing `src/core/configSchema.js`:
  ```bash
  node scripts/generate-config-docs.js
  ```

## Notes
- Needs Node 18 or newer (no new native dependencies).
- The bot role must sit **above** the roles it manages (Server Settings > Roles).
