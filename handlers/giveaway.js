// normal_features/giveaway.js
const { EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const { isNormalFeatureEnabled } = require('../utils/featureCheck');

function parseDuration(durationStr) {
    const regex = /(\d+)([dhms])/g;
    let totalMs = 0;
    let match;

    while ((match = regex.exec(durationStr)) !== null) {
        const value = parseInt(match[1], 10);
        const unit = match[2];

        switch (unit) {
            case 'd': totalMs += value * 24 * 60 * 60 * 1000; break;
            case 'h': totalMs += value * 60 * 60 * 1000; break;
            case 'm': totalMs += value * 60 * 1000; break;
            case 's': totalMs += value * 1000; break;
        }
    }
    return totalMs;
}

module.exports = (client) => {
    client.on('messageCreate', async (message) => {
        if (!message.guild || message.author.bot) return;

        const content = message.content.trim();
        if (!content.startsWith('!set-giveaway')) return;

        if (message.guild && !(await isNormalFeatureEnabled(message.guild.id))) return;

        // Check Administrator Permission
        if (!message.member.permissions.has(PermissionFlagsBits.Administrator)) {
            return message.reply('❌ You need **Administrator** permission to host a giveaway.');
        }

        // Parse arguments separated by comma: !set-giveaway reward, winners, time
        const argsText = content.replace('!set-giveaway', '').trim();
        const parts = argsText.split(',').map(p => p.trim());

        if (parts.length < 3) {
            return message.reply('❌ **Invalid Format!**\nUse: `!set-giveaway <reward>, <winners>, <time>`\n*Example:* `!set-giveaway Nitro Classic, 1, 1d`');
        }

        const prize = parts[0];
        const winnerCount = parseInt(parts[1], 10);
        const durationStr = parts[2];

        if (isNaN(winnerCount) || winnerCount <= 0) {
            return message.reply('❌ Invalid winner count! Must be a number greater than 0.');
        }

        const durationMs = parseDuration(durationStr);
        if (durationMs <= 0) {
            return message.reply('❌ Invalid duration format! Use format like `1d`, `2h`, `30m`, or `45s`.');
        }

        const endsAt = Date.now() + durationMs;
        const endTimestamp = Math.floor(endsAt / 1000);

        const giveawayEmbed = new EmbedBuilder()
            .setColor('#5865F2')
            .setTitle('🎉 GIVEAWAY STARTED 🎉')
            .setDescription(
                `**Hosted By:** <@${message.author.id}>\n` +
                `**Reward:** ${prize}\n` +
                `**Winners:** ${winnerCount}\n` +
                `**Ends:** <t:${endTimestamp}:R>\n\n` +
                `────────────────────\n` +
                `➥ React with 🎉 to enter the giveaway!`
            )
            .setTimestamp(endsAt);

        // Delete command message for clean chat
        await message.delete().catch(() => {});

        // Send giveaway message in the same channel
        const giveawayMsg = await message.channel.send({ embeds: [giveawayEmbed] });
        await giveawayMsg.react('🎉').catch(() => {});

        // Timer interval to end giveaway automatically
        const checkInterval = setInterval(async () => {
            if (Date.now() < endsAt) return;

            clearInterval(checkInterval);

            try {
                const fetchedMsg = await message.channel.messages.fetch(giveawayMsg.id).catch(() => null);
                if (!fetchedMsg) return;

                const reaction = fetchedMsg.reactions.cache.get('🎉');
                let validUsers = [];

                if (reaction) {
                    const users = await reaction.users.fetch();
                    validUsers = users.filter(u => !u.bot).map(u => u.id);
                }

                const winners = [];
                if (validUsers.length > 0) {
                    const shuffled = validUsers.sort(() => 0.5 - Math.random());
                    const picked = shuffled.slice(0, winnerCount);
                    winners.push(...picked);
                }

                const winnersText = winners.length > 0 
                    ? winners.map(w => `▸ <@${w}>`).join('\n') 
                    : '▸ No valid entries found.';

                const endedEmbed = new EmbedBuilder()
                    .setColor('#ED4245')
                    .setTitle('🎉 GIVEAWAY ENDED 🎉')
                    .setDescription(
                        `**Reward:** ${prize}\n` +
                        `**Total Winners:** ${winnerCount}\n\n` +
                        `────────────────────\n` +
                        `**WINNERS**\n${winnersText}`
                    )
                    .setTimestamp();

                await fetchedMsg.edit({ embeds: [endedEmbed], components: [] }).catch(() => {});

                if (winners.length > 0) {
                    await message.channel.send({ 
                        content: `🎉 Congratulations ${winners.map(w => `<@${w}>`).join(', ')}! You won **${prize}**!` 
                    });
                } else {
                    await message.channel.send({ content: `⚠️ Giveaway for **${prize}** ended with no valid entries.` });
                }
            } catch (err) {
                console.error('Normal giveaway end error:', err);
            }
        }, 3000);
    });

    console.log('✔ Normal Feature Loaded: giveaway.js');
};
