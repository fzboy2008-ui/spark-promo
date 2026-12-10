// handlers/announce.js
const { EmbedBuilder } = require('discord.js');

const BOT_OWNERS = [
    '1549995551288852584', // FZBOY
    '1474216218792558735'  // DAREQUEEN
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function formatUserList(list, maxLen = 1000) {
    if (!list.length) return '`None`';
    let out = '';
    let shown = 0;

    for (const item of list) {
        const line = (shown === 0 ? '' : ', ') + item;
        if (out.length + line.length > maxLen - 30) {
            const remaining = list.length - shown;
            out += ` ... +${remaining} more`;
            break;
        }
        out += line;
        shown++;
    }
    return out;
}

module.exports = (client) => {
    client.on('messageCreate', async (message) => {
        if (!message.guild || message.author.bot) return;

        const content = message.content.trim();
        if (!content.toLowerCase().startsWith('&announce')) return;

        // Strictly restricted to Bot Owners only
        if (!BOT_OWNERS.includes(message.author.id)) {
            return message.reply('❌ Access Denied: Sirf Bot Owners hi `&announce` use kar sakte hain.');
        }

        const announcementText = content.slice('&announce'.length).trim();
        if (!announcementText) {
            return message.reply('❌ Usage: `&announce <apna message likho>`');
        }

        const statusMsg = await message.reply('⏳ Server members ko announcement DM bhejne ki taiyari ho rahi hai...');

        try {
            const members = await message.guild.members.fetch();
            const humanMembers = members.filter((m) => !m.user.bot);

            const deliveredUsers = [];
            const failedUsers = [];

            for (const [, member] of humanMembers) {
                const dmText = `<@${member.id}>\n${announcementText}`;
                try {
                    await member.send({ content: dmText });
                    deliveredUsers.push(`<@${member.id}>`);
                } catch (_) {
                    failedUsers.push(`<@${member.id}>`);
                }
                await sleep(500);
            }

            const reportEmbed = new EmbedBuilder()
                .setColor('#2ECC71')
                .setTitle('📢 DM Announcement Delivery Report')
                .setDescription(`**Total Members:** \`${humanMembers.size}\` | **Delivered:** \`${deliveredUsers.length}\` | **Failed:** \`${failedUsers.length}\``)
                .addFields(
                    {
                        name: `✅ DM Delivered (${deliveredUsers.length})`,
                        value: formatUserList(deliveredUsers),
                        inline: false
                    },
                    {
                        name: `❌ Failed / DMs Closed (${failedUsers.length})`,
                        value: formatUserList(failedUsers),
                        inline: false
                    }
                )
                .setFooter({ text: `Announced by ${message.author.tag}` })
                .setTimestamp();

            await statusMsg.delete().catch(() => {});
            await message.channel.send({
                embeds: [reportEmbed],
                allowedMentions: { parse: [] }
            });
        } catch (err) {
            console.error('[ANNOUNCE ERROR]:', err);
            await statusMsg.edit(`❌ Error: \`${err.message}\``).catch(() => {});
        }
    });
};
