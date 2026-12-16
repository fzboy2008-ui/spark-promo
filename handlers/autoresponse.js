// handlers/autoresponse.js
const {
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    ActionRowBuilder,
    EmbedBuilder,
    MessageFlags
} = require('discord.js');
const AutoResponseConfig = require('../models/autoresponse');

const IMAGE_REGEX = /\.(jpeg|jpg|gif|png|webp)($|\?.*$)/i;

function escapeRegex(str = '') {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractUserId(raw = '') {
    const match = String(raw || '').trim().match(/^(?:<@!?)?(\d{17,20})>?$/);
    return match ? match[1] : null;
}

function hasExplicitUserPing(content = '', userId = '') {
    if (!content || !userId) return false;
    const pingRegex = new RegExp(`(?:^|\\s)<@!?${userId}>(?=\\s|$|[.,!?:;)])`);
    return pingRegex.test(content);
}

function parseTriggerReplyEntries(rawText = '') {
    const entries = String(rawText || '')
        .split('||')
        .map(s => s.trim())
        .filter(Boolean)
        .slice(0, 5);

    return entries
        .map(entry => {
            const colonIdx = entry.indexOf(':');
            if (colonIdx === -1) return null;
            return {
                trigger: entry.slice(0, colonIdx).trim(),
                response: entry.slice(colonIdx + 1).trim()
            };
        })
        .filter(e => e && e.trigger && e.response);
}

function parseEmojisList(rawEmojis = '') {
    const str = String(rawEmojis || '').trim();
    if (!str) return [];

    const tokenRegex = /<a?:[a-zA-Z0-9_~]+:\d{17,20}>|\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*/gu;
    const matches = str.match(tokenRegex) || [];

    return matches.map(token => {
        const customMatch = token.match(/^<a?:([a-zA-Z0-9_~]+):(\d{17,20})>$/);
        if (customMatch) {
            return `${customMatch[1]}:${customMatch[2]}`;
        }
        return token;
    });
}

function parsePingReactions(rawReactionConfig = '') {
    const entries = String(rawReactionConfig || '')
        .split('||')
        .map(s => s.trim())
        .filter(Boolean)
        .slice(0, 5);

    return entries
        .map(entry => {
            const colonIdx = entry.indexOf(':');
            if (colonIdx === -1) return null;

            const userPart = entry.slice(0, colonIdx).trim();
            const emojiPart = entry.slice(colonIdx + 1).trim();
            const userId = extractUserId(userPart);
            const emojis = parseEmojisList(emojiPart);

            if (!userId || emojis.length === 0) return null;
            return { userId, emojis };
        })
        .filter(Boolean);
}

function isTriggerMatched(message, rawTrigger = '') {
    const trigger = String(rawTrigger || '').trim();
    if (!trigger) return false;

    const mentionedUserId = extractUserId(trigger);
    if (mentionedUserId) {
        return hasExplicitUserPing(message.content, mentionedUserId);
    }

    const cleanName = trigger.replace(/^@+/, '').toLowerCase();
    if (!cleanName) return false;

    const wordRegex = new RegExp(`(^|[^a-zA-Z0-9_])${escapeRegex(cleanName)}([^a-zA-Z0-9_]|$)`, 'i');
    return wordRegex.test(message.content);
}

module.exports = (client) => {
    client.on('interactionCreate', async (interaction) => {
        if (!interaction.guild) return;

        if (interaction.isButton() && interaction.customId === 'open_autoresponse_modal') {
            const isServerOwner = interaction.user.id === interaction.guild.ownerId;
            const isAdministrator = interaction.memberPermissions?.has('Administrator');
            if (!isServerOwner && !isAdministrator) {
                return interaction.reply({ content: '❌ Only the server owner or an administrator can configure Auto Response.', flags: MessageFlags.Ephemeral });
            }

            const data = await AutoResponseConfig.findOne({ guildId: interaction.guild.id }) || {};

            const modal = new ModalBuilder()
                .setCustomId('autoresponse_config_modal')
                .setTitle('Auto Response Configuration');

            const input = new TextInputBuilder()
                .setCustomId('autoresponse_input')
                .setLabel('1st: Trigger:EmbedReply (Max 5, sep by ||)')
                .setPlaceholder('<@USER_ID>:hello || ip:play.network.fun')
                .setStyle(TextInputStyle.Paragraph)
                .setValue(data.rawConfig || '')
                .setRequired(true);

            const reactionInput = new TextInputBuilder()
                .setCustomId('autoresponse_reaction_input')
                .setLabel('2nd: @userId: emojis (Max 5, sep by ||)')
                .setPlaceholder('@USER_ID: 😂 👋')
                .setStyle(TextInputStyle.Paragraph)
                .setValue(data.rawReactionConfig || '')
                .setRequired(false);

            const plainInput = new TextInputBuilder()
                .setCustomId('autoresponse_plain_input')
                .setLabel('3rd: Trigger:PlainReply (No embed, Max 5)')
                .setPlaceholder('hi:Hey there! || ping:Pong!')
                .setStyle(TextInputStyle.Paragraph)
                .setValue(data.rawPlainConfig || '')
                .setRequired(false);

            modal.addComponents(
                new ActionRowBuilder().addComponents(input),
                new ActionRowBuilder().addComponents(reactionInput),
                new ActionRowBuilder().addComponents(plainInput)
            );

            await interaction.showModal(modal);
        }

        if (interaction.isModalSubmit() && interaction.customId === 'autoresponse_config_modal') {
            const isServerOwner = interaction.user.id === interaction.guild.ownerId;
            const isAdministrator = interaction.memberPermissions?.has('Administrator');
            if (!isServerOwner && !isAdministrator) {
                return interaction.reply({ content: '❌ Only the server owner or an administrator can configure Auto Response.', flags: MessageFlags.Ephemeral });
            }
            const rawConfig = interaction.fields.getTextInputValue('autoresponse_input');
            const rawReactionConfig = interaction.fields.getTextInputValue('autoresponse_reaction_input');
            const rawPlainConfig = interaction.fields.getTextInputValue('autoresponse_plain_input');

            const responses = parseTriggerReplyEntries(rawConfig);
            const pingReactions = parsePingReactions(rawReactionConfig);
            const plainResponses = parseTriggerReplyEntries(rawPlainConfig);

            await AutoResponseConfig.findOneAndUpdate(
                { guildId: interaction.guild.id },
                {
                    responses,
                    pingReactions,
                    plainResponses,
                    rawConfig,
                    rawReactionConfig,
                    rawPlainConfig
                },
                { upsert: true, new: true }
            );

            await interaction.reply({
                content: `✅ Configured **${responses.length}** embed replies, **${pingReactions.length}** ping reactions, and **${plainResponses.length}** plain replies (Max 5 each)!`,
                flags: MessageFlags.Ephemeral
            });
        }
    });

    client.on('messageCreate', async (message) => {
        if (message.author.bot || !message.guild) return;

        const config = await AutoResponseConfig.findOne({ guildId: message.guild.id });
        if (!config) return;

        // Test Preview Command: §autoresponse
        if (message.content.trim() === '§autoresponse') {
            const hasResp = Array.isArray(config.responses) && config.responses.length > 0;
            const hasReact = Array.isArray(config.pingReactions) && config.pingReactions.length > 0;
            const hasPlain = Array.isArray(config.plainResponses) && config.plainResponses.length > 0;

            if (!hasResp && !hasReact && !hasPlain) {
                return message.reply('⚠️ No auto responses, ping reactions, or plain replies configured!');
            }

            const respList = hasResp
                ? config.responses.map((r, i) => `**${i + 1}.** Trigger: \`${r.trigger}\` ➔ Embed: \`${r.response}\``).join('\n')
                : '*None*';

            const reactList = hasReact
                ? config.pingReactions.map((p, i) => `**${i + 1}.** User: <@${p.userId}> ➔ Emojis: ${p.emojis.join(' ')}`).join('\n')
                : '*None*';

            const plainList = hasPlain
                ? config.plainResponses.map((p, i) => `**${i + 1}.** Trigger: \`${p.trigger}\` ➔ Plain: \`${p.response}\``).join('\n')
                : '*None*';

            const embed = new EmbedBuilder()
                .setColor('#5865F2')
                .setTitle('🤖 [TEST PREVIEW] Auto Response Config')
                .addFields(
                    { name: '1. Embed Replies', value: respList },
                    { name: '2. Ping Reactions', value: reactList },
                    { name: '3. Plain Replies (No Embed)', value: plainList }
                );

            return message.reply({ embeds: [embed] });
        }

        // 1. Ping Reaction Handler (Only on explicit @user ping, not normal replies)
        if (Array.isArray(config.pingReactions) && config.pingReactions.length > 0) {
            for (const rule of config.pingReactions) {
                if (hasExplicitUserPing(message.content, rule.userId)) {
                    for (const emojiKey of rule.emojis) {
                        await message.react(emojiKey).catch(() => {});
                    }
                }
            }
        }

        // 2. Embed Auto Response Handler (1st Box)
        if (Array.isArray(config.responses) && config.responses.length > 0) {
            for (const item of config.responses) {
                if (isTriggerMatched(message, item.trigger)) {
                    const responseEmbed = new EmbedBuilder()
                        .setColor('#5865F2')
                        .setDescription(item.response)
                        .setFooter({
                            text: `${message.guild.name} • Auto Response`,
                            iconURL: message.guild.iconURL()
                        })
                        .setTimestamp();

                    if (IMAGE_REGEX.test(item.response) || item.response.startsWith('http://') || item.response.startsWith('https://')) {
                        responseEmbed.setImage(item.response);
                    }

                    await message.channel.send({ embeds: [responseEmbed] }).catch(() => {});
                    break;
                }
            }
        }

        // 3. Plain Text Auto Response Handler (3rd Box - No Embed)
        if (Array.isArray(config.plainResponses) && config.plainResponses.length > 0) {
            for (const item of config.plainResponses) {
                if (isTriggerMatched(message, item.trigger)) {
                    await message.channel.send({ content: item.response }).catch(() => {});
                    break;
                }
            }
        }
    });

    console.log('✔ Auto-Response handler loaded.');
};
