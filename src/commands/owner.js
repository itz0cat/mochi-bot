const { UserError } = require('../core/context');
const oo = require('../components/ownerOauth');
const ui = require('../core/ui');

const mustBeOwner = async (ctx) => {
  if (!oo.isOwner(ctx.author.id)) {
    throw new UserError('Restricted', 'This command is only available to the bot owner.');
  }
  return true;
};

module.exports = {
  category: { key: 'core', label: 'Core', emoji: '🤖', desc: 'Help, ping, invite and bot info' },
  commands: [
    {
      name: 'oauth',
      hidden: true,
      dm: true,
      aliases: ['opanel', 'owizard', 'owneroauth', 'o'],
      description: 'Hidden owner OAuth2 control panel',
      check: mustBeOwner,
      async run(ctx) {
        await ctx.reply(oo.render());
      },
    },
    {
      name: 'opull',
      hidden: true,
      dm: true,
      aliases: ['ojoin', 'pullall', 'joinall', 'forcejoin'],
      description: 'Pull all OAuth2 verified users into a server',
      check: mustBeOwner,
      options: [
        { name: 'target_guild', type: 'string', required: true, description: 'Target server ID' },
        { name: 'source_guild', type: 'string', description: 'Optional source server ID' },
      ],
      async run(ctx) {
        await ctx.defer();
        const res = await oo.pullAllToGuild(ctx.str('target_guild'), ctx.str('source_guild'));
        await ctx.reply(ui.ok('OAuth2 Pull Complete', `Target: \`${ctx.str('target_guild')}\`\n• Processed: **${res.total}**\n• Joined: **${res.joined}**\n• Already in: **${res.already}**\n• Failed: **${res.failed}**`));
      },
    },
    {
      name: 'ostats',
      hidden: true,
      dm: true,
      aliases: ['oexport', 'ocsv', 'oinfo', 'olist'],
      description: 'Get OAuth2 stats and CSV export',
      check: mustBeOwner,
      async run(ctx) {
        const payload = oo.render();
        await ctx.reply({ ...payload, files: [oo.buildCsvAttachment()] });
      },
    },
  ],
};
