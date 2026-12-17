const {
    SlashCommandBuilder,
    EmbedBuilder,
    MessageFlags
} = require('discord.js');

const BOT_OWNERS = [
    '1549995551288852584', // FZBOY
    '1474216218792558735'  // DAREQUEEN
];

const MAX_DM_LIMIT = 500;
const DM_DELAY_MS = 2500;
const BATCH_SIZE = 20;
const BATCH_COOLDOWN_MS = 10000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const announceCommandData = new SlashCommandBuilder()
    .setName('announce')
    .setDescription('Send announcement DMs to members (optional role & count up to 500)')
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
            .setDescription(`Optional: Max members to DM (1-${MAX_DM_LIMIT})`)
            .setMinValue(1)
            .setMaxValue(MAX_DM_LIMIT)
            .setRequired(false)
    );

function formatEntries(entries, maxLen = 1000) {
    if (!entries.length) return '`None`';
    let out = '';
    let shown = 0;

    for (const item of entries) {
        const line = (shown === 0 ? '' : '\n') + item;
        if (out.length + line.length > maxLen - 35) {
            const remaining = entries.length - shown;
            out += `\n... +${remaining} more`;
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
            content: '⏳ Members fetch kiye ja rahe hain... Process complete hone par isi channel mein report aayegi.',
            flags: MessageFlags.Ephemeral
        });

        try {
            const members = await interaction.guild.members.fetch();
            let filteredMembers = [...members.filter((m) => !m.user.bot).values()];

            if (targetRole) {
                filteredMembers = filteredMembers.filter((m) => m.roles.cache.has(targetRole.id));
            }

            const finalLimit = requestedCount
                ? Math.min(requestedCount, MAX_DM_LIMIT)
                : Math.min(filteredMembers.length, MAX_DM_LIMIT);

            filteredMembers = filteredMembers.slice(0, finalLimit);

            if (!filteredMembers.length) {
                return interaction.editReply({
                    content: targetRole
                        ? `❌ <@&${targetRole.id}> role mein koi eligible member nahi mila.`
                        : '❌ Server mein DM bhejne ke liye koi eligible member nahi mila.'
                });
            }

            const deliveredList = [];
            const failedList = [];

            for (let i = 0; i < filteredMembers.length; i++) {
                const member = filteredMembers[i];

                try {
                    await member.send({ content: announcementText });
                    deliveredList.push(`✅ <@${member.id}>`);
                } catch (dmErr) {
                    const reason = dmErr?.code === 50007
                        ? 'DMs closed / blocked'
                        : (dmErr?.code ? `Error ${dmErr.code}` : 'Failed');
                    failedList.push(`❌ <@${member.id}> — *${reason}*`);
                }

                const processed = i + 1;

                if (processed % 10 === 0 || processed === filteredMembers.length) {
                    await interaction.editReply({
                        content:
                            `⏳ Sending DMs: **${processed}/${filteredMembers.length}** ` +
                            `(Delivered: **${deliveredList.length}** | Failed: **${failedList.length}**)`
                    }).catch(() => {});
                }

                if (processed < filteredMembers.length) {
                    await sleep(DM_DELAY_MS);
                    if (processed % BATCH_SIZE === 0) {
                        await interaction.editReply({
                            content:
                                `⏸️ Anti-spam cool-down (${BATCH_COOLDOWN_MS / 1000}s) at **${processed}/${filteredMembers.length}**...`
                        }).catch(() => {});
                        await sleep(BATCH_COOLDOWN_MS);
                    }
                }
            }

            const confirmationEmbed = new EmbedBuilder()
                .setColor(failedList.length === 0 ? '#2ECC71' : '#F39C12')
                .setTitle('📋 DM Announcement Confirmation Report')
                .setDescription(
                    `**Target Role:** ${targetRole ? `<@&${targetRole.id}>` : '`All Members`'}\n` +
                    `**Max Cap:** \`${MAX_DM_LIMIT}\` | **Targeted:** \`${filteredMembers.length}\`\n` +
                    `**DM Gaya:** \`${deliveredList.length}\` | **DM Nahi Gaya:** \`${failedList.length}\``
                )
                .addFields(
                    {
                        name: `✅ DM Gaya (${deliveredList.length})`,
                        value: formatEntries(deliveredList),
                        inline: false
                    },
                    {
                        name: `❌ DM Nahi Gaya (${failedList.length})`,
                        value: formatEntries(failedList),
                        inline: false
                    }
                )
                .setFooter({ text: `Announced by ${interaction.user.tag}` })
                .setTimestamp();

            // Send report publicly in the same channel where command was used
            if (interaction.channel?.isTextBased?.()) {
                await interaction.channel.send({
                    content: `📢 <@${interaction.user.id}> Announcement process complete ho gaya!`,
                    embeds: [confirmationEmbed],
                    allowedMentions: { users: [interaction.user.id] }
                });
            }

            await interaction.editReply({
                content: '✅ Process complete! Full report channel mein bhej di gayi hai.'
            }).catch(() => {});
        } catch (err) {
            console.error('[ANNOUNCE ERROR]:', err);
            await interaction.editReply({
                content: `❌ Error: \`${err.message}\``
            }).catch(() => {});
        }
    });
};
        
