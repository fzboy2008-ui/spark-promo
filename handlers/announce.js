const {
    SlashCommandBuilder,
    EmbedBuilder,
    MessageFlags
} = require('discord.js');

const BOT_OWNERS = [
    '1549995551288852584', // FZBOY
    '1474216218792558735'  // DAREQUEEN
];

const DM_DELAY_MS = 1300;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const announceCommandData = new SlashCommandBuilder()
    .setName('announce')
    .setDescription('Send announcement DMs to server members or a specific role')
    .addStringOption((option) =>
        option
            .setName('message')
            .setDescription('Announcement message to send via DM')
            .setRequired(true)
    )
    .addRoleOption((option) =>
        option
            .setName('role')
            .setDescription('Optional: Target only members with this role')
            .setRequired(false)
    )
    .addIntegerOption((option) =>
        option
            .setName('count')
            .setDescription('Optional: Maximum number of members to DM')
            .setMinValue(1)
            .setMaxValue(10000)
            .setRequired(false)
    );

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
    client.once('ready', async () => {
        for (const [, guild] of client.guilds.cache) {
            try {
                await guild.commands.set([announceCommandData.toJSON()]);
            } catch (err) {
                console.error(`[ANNOUNCE REGISTER ERROR] (${guild.name}):`, err);
            }
        }
    });

    client.on('guildCreate', async (guild) => {
        try {
            await guild.commands.set([announceCommandData.toJSON()]);
        } catch (err) {
            console.error(`[ANNOUNCE GUILD CREATE ERROR] (${guild.name}):`, err);
        }
    });

    client.on('interactionCreate', async (interaction) => {
        if (!interaction.isChatInputCommand()) return;
        if (interaction.commandName !== 'announce') return;

        if (!interaction.guild) {
            return interaction.reply({
                content: '❌ Ye command sirf server ke andar kaam karti hai.',
                flags: MessageFlags.Ephemeral
            });
        }

        if (!BOT_OWNERS.includes(interaction.user.id)) {
            return interaction.reply({
                content: '❌ Access Denied: Sirf Bot Owners hi `/announce` use kar sakte hain.',
                flags: MessageFlags.Ephemeral
            });
        }

        const announcementText = interaction.options.getString('message', true).trim();
        const targetRole = interaction.options.getRole('role');
        const requestedCount = interaction.options.getInteger('count');

        if (!announcementText) {
            return interaction.reply({
                content: '❌ Announcement message khali nahi ho sakta.',
                flags: MessageFlags.Ephemeral
            });
        }

        await interaction.reply({
            content: '⏳ Members fetch kiye ja rahe hain, thoda wait karo...',
            flags: MessageFlags.Ephemeral
        });

        try {
            const members = await interaction.guild.members.fetch();

            let filteredMembers = [...members.filter((m) => !m.user.bot).values()];

            if (targetRole) {
                filteredMembers = filteredMembers.filter((m) => m.roles.cache.has(targetRole.id));
            }

            if (requestedCount) {
                filteredMembers = filteredMembers.slice(0, requestedCount);
            }

            if (!filteredMembers.length) {
                return interaction.editReply({
                    content: targetRole
                        ? `❌ <@&${targetRole.id}> role mein koi eligible member nahi mila.`
                        : '❌ Server mein bhejne ke liye koi eligible member nahi mila.'
                });
            }

            const deliveredUsers = [];
            const failedUsers = [];

            for (let i = 0; i < filteredMembers.length; i++) {
                const member = filteredMembers[i];
                const dmText = `<@${member.id}>\n${announcementText}`;

                try {
                    await member.send({ content: dmText });
                    deliveredUsers.push(`<@${member.id}>`);
                } catch (_) {
                    failedUsers.push(`<@${member.id}>`);
                }

                if ((i + 1) % 10 === 0 || i + 1 === filteredMembers.length) {
                    await interaction.editReply({
                        content: `⏳ Sending DMs: **${i + 1}/${filteredMembers.length}** processed...`
                    }).catch(() => {});
                }

                if (i + 1 < filteredMembers.length) {
                    await sleep(DM_DELAY_MS);
                }
            }

            const reportEmbed = new EmbedBuilder()
                .setColor(failedUsers.length === 0 ? '#2ECC71' : '#F39C12')
                .setTitle('📢 DM Announcement Delivery Report')
                .setDescription(
                    `**Target Role:** ${targetRole ? `<@&${targetRole.id}>` : '`All Members`'}\n` +
                    `**Targeted:** \`${filteredMembers.length}\` | **Delivered:** \`${deliveredUsers.length}\` | **Failed:** \`${failedUsers.length}\``
                )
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
                .setFooter({ text: `Announced by ${interaction.user.tag}` })
                .setTimestamp();

            await interaction.editReply({
                content: '✅ Announcement process complete ho gaya!',
                embeds: [reportEmbed],
                allowedMentions: { parse: [] }
            });
        } catch (err) {
            console.error('[ANNOUNCE ERROR]:', err);
            await interaction.editReply({
                content: `❌ Error: \`${err.message}\``
            }).catch(() => {});
        }
    });
};
