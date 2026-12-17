// normal_features/joinLeave.js
const { EmbedBuilder, PermissionFlagsBits } = require('discord.js');

const TAG_NAME = 'spark_invites_channel';

module.exports = (client) => {
    // 1. Toggle Join/Left Channel via !set-invites
    client.on('messageCreate', async (message) => {
        if (!message.guild || message.author.bot) return;

        if (message.content.trim().toLowerCase() === '!set-invites') {
            if (!message.member?.permissions.has(PermissionFlagsBits.ManageGuild)) {
                return message.reply('❌ `Manage Guild` permission required.');
            }

            try {
                const currentTopic = message.channel.topic || '';
                if (currentTopic.includes(TAG_NAME)) {
                    const updatedTopic = currentTopic.replace(new RegExp(`\\b${TAG_NAME}\\b`, 'g'), '').replace(/\s+/g, ' ').trim();
                    await message.channel.setTopic(updatedTopic);
                    return message.reply(`⚠️ **Join/Left Logs Disabled!** <#${message.channel.id}> un-bound.`);
                } else {
                    const updatedTopic = currentTopic ? `${currentTopic} ${TAG_NAME}` : TAG_NAME;
                    await message.channel.setTopic(updatedTopic);
                    return message.reply(`✅ **Join/Left Logs Enabled!** <#${message.channel.id}> bound.`);
                }
            } catch (err) {
                return message.reply(`❌ Failed to update channel topic: \`${err.message}\``);
            }
        }
    });

    // 2. Member Join Log (One-line Author Embed)
    client.on('guildMemberAdd', async (member) => {
        if (!member.guild) return;

        const logChannel = member.guild.channels.cache.find(c =>
            c.isTextBased() && c.topic && c.topic.includes(TAG_NAME)
        );
        if (!logChannel) return;

        const joinEmbed = new EmbedBuilder()
            .setColor('#2ECC71')
            .setAuthor({
                name: `${member.user.username} joined the server`,
                iconURL: member.user.displayAvatarURL({ dynamic: true })
            });

        await logChannel.send({ embeds: [joinEmbed] }).catch(() => {});
    });

    // 3. Member Leave Log (One-line Author Embed)
    client.on('guildMemberRemove', async (member) => {
        if (!member.guild) return;

        const logChannel = member.guild.channels.cache.find(c =>
            c.isTextBased() && c.topic && c.topic.includes(TAG_NAME)
        );
        if (!logChannel) return;

        const leaveEmbed = new EmbedBuilder()
            .setColor('#ED4245')
            .setAuthor({
                name: `${member.user.username} left the server`,
                iconURL: member.user.displayAvatarURL({ dynamic: true })
            });

        await logChannel.send({ embeds: [leaveEmbed] }).catch(() => {});
    });

    console.log('✔ Normal Feature Loaded: joinLeave.js');
};
