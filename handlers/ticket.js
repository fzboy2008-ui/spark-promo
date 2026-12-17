// normal_features/ticket.js
const { 
    EmbedBuilder, 
    ActionRowBuilder, 
    ButtonBuilder, 
    ButtonStyle, 
    ChannelType, 
    PermissionFlagsBits 
} = require('discord.js');
const { isNormalFeatureEnabled } = require('../utils/featureCheck');

const BOT_OWNERS = [
    '1549995551288852584',
    '1266728371719508062',
    '1474216218792558735'
];

// Tera diya hua naya ticket banner link
const TICKET_BANNER = 'https://cdn.discordapp.com/attachments/1563939853765181480/1564566959092269087/2d531812-51d8-4a17-b0ef-e765cc136b34.jpg?ex=6ae1bc07&is=6ae06a87&hm=05b98b62795abe925528723c380a965ee8ecb6bcf8efb46c671fa5ee46cdf022&';

function isValidHttpUrl(str) {
    if (!str) return false;
    try {
        const url = new URL(str);
        return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
        return false;
    }
}

module.exports = (client) => {
    // 1. One-Command Setup (!set-ticket) & Owner Demo Trigger (§§ticket)
    client.on('messageCreate', async (message) => {
        if (!message.guild || message.author.bot) return;

        const content = message.content.trim();
        const args = content.split(/ +/);
        const cmd = args[0]?.toLowerCase();

        // OWNER DEMO TRIGGER: §§ticket
        if (content === '§§ticket') {
            if (!BOT_OWNERS.includes(message.author.id)) return;

            const demoEmbed = new EmbedBuilder()
                .setColor('#2ECC71')
                .setTitle(`🎫 ${message.guild.name} Support System`)
                .setDescription(
                    `✨ **[DEMO PANEL]** Welcome to **${message.guild.name}** Support Desk!\n` +
                    `Click the button below to test open a support ticket session.`
                )
                .setImage(TICKET_BANNER)
                .setFooter({ text: `${message.guild.name} • 1 Ticket Per User Limit` });

            const demoRow = new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId('demo_ticket_btn')
                    .setLabel('Create Ticket')
                    .setEmoji('📩')
                    .setStyle(ButtonStyle.Primary)
            );

            return message.channel.send({ embeds: [demoEmbed], components: [demoRow] });
        }

        // SETUP COMMAND: !set-ticket <panel_channel_id> <category_id> <logs_channel_id> <staff_role_id> [banner_url]
        if (cmd === '!set-ticket') {
            if (message.guild && !(await isNormalFeatureEnabled(message.guild.id))) return;
            if (!message.member.permissions.has(PermissionFlagsBits.Administrator)) {
                return message.reply('❌ Administrator permission required.');
            }

            const rawPanel = args[1]?.replace(/[<#>]/g, '');
            const rawCategory = args[2]?.replace(/[<#>]/g, '');
            const rawLogs = args[3]?.replace(/[<#>]/g, '');
            const rawRole = args[4]?.replace(/[<@&>]/g, '');
            const rawBanner = args[5]?.replace(/^<|>$/g, ''); // angle brackets hata dega agar user <url> likhe

            if (!rawPanel || !rawCategory || !rawLogs || !rawRole) {
                return message.reply('❌ **Usage:** `!set-ticket <panel_channel_id> <category_id> <logs_channel_id> <staff_role_id> [banner_url]`');
            }

            const panelChannel = message.guild.channels.cache.get(rawPanel);
            const categoryChannel = message.guild.channels.cache.get(rawCategory);
            const logsChannel = message.guild.channels.cache.get(rawLogs);
            const staffRole = message.guild.roles.cache.get(rawRole);

            if (!panelChannel || !panelChannel.isTextBased()) return message.reply('❌ Invalid Panel Channel ID.');
            if (!categoryChannel || categoryChannel.type !== ChannelType.GuildCategory) return message.reply('❌ Invalid Category ID (Must be category).');
            if (!logsChannel || !logsChannel.isTextBased()) return message.reply('❌ Invalid Logs Channel ID.');
            if (!staffRole) return message.reply('❌ Invalid Staff Role ID.');

            let bannerToUse = TICKET_BANNER;
            let bannerNotice = '';

            if (rawBanner) {
                if (isValidHttpUrl(rawBanner)) {
                    bannerToUse = rawBanner;
                    bannerNotice = ' (Custom banner applied)';
                } else {
                    bannerNotice = ' (Invalid banner URL diya tha, default banner use kiya gaya)';
                }
            }

            // Metadata topic encode
            const configData = `spark_tcfg:${categoryChannel.id}:${logsChannel.id}:${staffRole.id}`;
            await panelChannel.setTopic(configData).catch(() => {});

            const panelEmbed = new EmbedBuilder()
                .setColor('#5865F2')
                .setTitle(`🎫 ${message.guild.name} Support System`)
                .setDescription(
                    `Welcome to **${message.guild.name}** Support Desk!\n` +
                    `Click the **Create Ticket** button below to open a private conversation with our staff team.`
                )
                .setImage(bannerToUse)
                .setFooter({ text: `${message.guild.name} • 1 Ticket Per User Limit` });

            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId('normal_open_ticket')
                    .setLabel('Create Ticket')
                    .setEmoji('📩')
                    .setStyle(ButtonStyle.Primary)
            );

            await panelChannel.send({ embeds: [panelEmbed], components: [row] });
            return message.reply(`✅ **Ticket System Initialized in <#${panelChannel.id}>!**${bannerNotice}`);
        }
    });

    // 2. Interactive Handlers (Open, Claim, Close & Demo Click)
    client.on('interactionCreate', async (interaction) => {
        if (!interaction.isButton() || !interaction.guild) return;

        // Demo button reply
        if (interaction.customId === 'demo_ticket_btn') {
            return interaction.reply({ 
                content: '🧪 This is a demonstration panel. Use `!set-ticket` to configure the live ticket workflow!', 
                ephemeral: true 
            });
        }

        if (!(await isNormalFeatureEnabled(interaction.guildId))) return;

        // CREATE TICKET
        if (interaction.customId === 'normal_open_ticket') {
            const panelChannel = interaction.channel;
            const topic = panelChannel.topic || '';
            const match = topic.match(/spark_tcfg:(\d+):(\d+):(\d+)/);

            if (!match) {
                return interaction.reply({ 
                    content: '❌ Ticket configuration not found on this channel. Please re-run `!set-ticket`.', 
                    ephemeral: true 
                });
            }

            const [_, categoryId, logsId, staffRoleId] = match;

            const existing = interaction.guild.channels.cache.find(c => 
                c.topic && c.topic.startsWith(`spark_ticket_user:${interaction.user.id}`)
            );
            if (existing) {
                return interaction.reply({ 
                    content: `❌ You already have an active ticket open in <#${existing.id}>. Only 1 ticket allowed at a time.`, 
                    ephemeral: true 
                });
            }

            await interaction.deferReply({ ephemeral: true });

            try {
                const ticketTopic = `spark_ticket_user:${interaction.user.id}:${logsId}:${staffRoleId}`;

                const ticketChannel = await interaction.guild.channels.create({
                    name: `ticket-${interaction.user.username.toLowerCase()}`,
                    type: ChannelType.GuildText,
                    parent: categoryId,
                    topic: ticketTopic,
                    permissionOverwrites: [
                        { id: interaction.guild.id, deny: [PermissionFlagsBits.ViewChannel] },
                        { 
                            id: interaction.user.id, 
                            allow: [
                                PermissionFlagsBits.ViewChannel, 
                                PermissionFlagsBits.SendMessages, 
                                PermissionFlagsBits.AttachFiles, 
                                PermissionFlagsBits.ReadMessageHistory
                            ] 
                        },
                        { 
                            id: staffRoleId, 
                            allow: [
                                PermissionFlagsBits.ViewChannel, 
                                PermissionFlagsBits.SendMessages, 
                                PermissionFlagsBits.AttachFiles, 
                                PermissionFlagsBits.ReadMessageHistory
                            ] 
                        },
                        { 
                            id: interaction.guild.members.me.id, 
                            allow: [
                                PermissionFlagsBits.ViewChannel, 
                                PermissionFlagsBits.SendMessages, 
                                PermissionFlagsBits.ManageChannels
                            ] 
                        }
                    ]
                });

                const insideEmbed = new EmbedBuilder()
                    .setColor('#2ECC71')
                    .setTitle(`🎫 Ticket: ${interaction.user.username}`)
                    .setDescription(
                        `Hello <@${interaction.user.id}>, thank you for reaching out.\n` +
                        `Our <@&${staffRoleId}> staff team will attend to you shortly.`
                    )
                    .setFooter({ text: 'SparkCore Ticket Engine' });

                const actionRow = new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setCustomId('normal_claim_ticket')
                        .setLabel('Claim Ticket')
                        .setEmoji('🙋‍♂️')
                        .setStyle(ButtonStyle.Success),
                    new ButtonBuilder()
                        .setCustomId('normal_close_ticket')
                        .setLabel('Close Ticket')
                        .setEmoji('🔒')
                        .setStyle(ButtonStyle.Danger)
                );

                await ticketChannel.send({ 
                    content: `<@${interaction.user.id}> | <@&${staffRoleId}>`, 
                    embeds: [insideEmbed], 
                    components: [actionRow] 
                });

                // Send to Logs
                const logsChannel = interaction.guild.channels.cache.get(logsId);
                if (logsChannel) {
                    const logEmbed = new EmbedBuilder()
                        .setColor('#2ECC71')
                        .setTitle('📩 Ticket Created')
                        .addFields(
                            { name: 'Author', value: `${interaction.user.tag} (\`${interaction.user.id}\`)`, inline: true },
                            { name: 'Channel', value: `<#${ticketChannel.id}>`, inline: true }
                        )
                        .setTimestamp();
                    await logsChannel.send({ embeds: [logEmbed] }).catch(() => {});
                }

                return interaction.editReply(`✅ Your ticket has been created: <#${ticketChannel.id}>`);
            } catch (err) {
                console.error('Ticket creation error:', err);
                return interaction.editReply(`❌ Failed to create ticket channel: \`${err.message}\``);
            }
        }

        // CLAIM TICKET
        if (interaction.customId === 'normal_claim_ticket') {
            const topic = interaction.channel.topic || '';
            const match = topic.match(/spark_ticket_user:(\d+):(\d+):(\d+)/);
            if (!match) return;

            const [_, authorId, logsId, staffRoleId] = match;

            const isStaff = interaction.member.roles.cache.has(staffRoleId) || 
                            interaction.member.permissions.has(PermissionFlagsBits.Administrator);

            if (!isStaff) {
                return interaction.reply({ content: '❌ Only staff members can claim this ticket.', ephemeral: true });
            }

            const updatedRow = new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId('normal_claimed_disabled')
                    .setLabel(`Claimed by ${interaction.user.username}`)
                    .setEmoji('✅')
                    .setStyle(ButtonStyle.Secondary)
                    .setDisabled(true),
                new ButtonBuilder()
                    .setCustomId('normal_close_ticket')
                    .setLabel('Close Ticket')
                    .setEmoji('🔒')
                    .setStyle(ButtonStyle.Danger)
            );

            await interaction.update({ components: [updatedRow] });
            await interaction.channel.send(`🙋‍♂️ <@${interaction.user.id}> has claimed this ticket.`);

            const logsChannel = interaction.guild.channels.cache.get(logsId);
            if (logsChannel) {
                const logEmbed = new EmbedBuilder()
                    .setColor('#F1C40F')
                    .setTitle('🙋‍♂️ Ticket Claimed')
                    .addFields(
                        { name: 'Ticket Channel', value: `<#${interaction.channel.id}>`, inline: true },
                        { name: 'Staff Member', value: `${interaction.user.tag} (\`${interaction.user.id}\`)`, inline: true }
                    )
                    .setTimestamp();
                await logsChannel.send({ embeds: [logEmbed] }).catch(() => {});
            }
        }

        // CLOSE TICKET
        if (interaction.customId === 'normal_close_ticket') {
            const topic = interaction.channel.topic || '';
            const match = topic.match(/spark_ticket_user:(\d+):(\d+):(\d+)/);

            await interaction.reply('🔒 Terminating ticket in 5 seconds...');

            if (match) {
                const [_, authorId, logsId] = match;
                const logsChannel = interaction.guild.channels.cache.get(logsId);
                if (logsChannel) {
                    const logEmbed = new EmbedBuilder()
                        .setColor('#E74C3C')
                        .setTitle('🔒 Ticket Closed')
                        .addFields(
                            { name: 'Channel Closed', value: `\`${interaction.channel.name}\``, inline: true },
                            { name: 'Closed By', value: `${interaction.user.tag} (\`${interaction.user.id}\`)`, inline: true }
                        )
                        .setTimestamp();
                    await logsChannel.send({ embeds: [logEmbed] }).catch(() => {});
                }
            }

            setTimeout(() => {
                interaction.channel.delete().catch(() => {});
            }, 5000);
        }
    });
};
