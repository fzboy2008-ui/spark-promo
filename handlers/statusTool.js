// statusTool.js
const { Routes } = require('discord.js');

module.exports = (client) => {
    client.on('messageCreate', async (message) => {
        if (message.author.bot || !message.guild) return;

        const raw = message.content.trim();
        if (!raw.toLowerCase().startsWith('∆status')) return;

        const argsPart = raw.slice('∆status'.length).trim();
        const [subCmdRaw, ...restParts] = argsPart.split(/\s+/);
        const subCmd = (subCmdRaw || '').toLowerCase();

        if (subCmd !== 'add') {
            return message.reply('❌ Usage: `∆status add #channel or channelId - status text`');
        }

        if (
            !message.member?.permissions?.has('ManageChannels') &&
            !message.member?.permissions?.has('Administrator')
        ) {
            return message.reply('❌ You need **Manage Channels** or **Administrator** permission to use this command.');
        }

        const payloadText = restParts.join(' ').trim();
        const dashIndex = payloadText.indexOf(' - ');

        if (dashIndex === -1) {
            return message.reply('❌ Format: `∆status add #channel or channelId - status text`');
        }

        const channelToken = payloadText.slice(0, dashIndex).trim();
        const statusText = payloadText.slice(dashIndex + 3).trim();

        if (!channelToken || !statusText) {
            return message.reply('❌ Channel aur status text dono dena zaroori hai. Example: `∆status add #vc - Now Playing`');
        }

        if (statusText.length > 500) {
            return message.reply('❌ Channel status 500 characters se zyada nahi ho sakta.');
        }

        const channelIdMatch = channelToken.match(/^(?:<#)?(\d{17,20})>?$/);
        const targetChannelId = channelIdMatch ? channelIdMatch[1] : null;

        if (!targetChannelId) {
            return message.reply('❌ Valid `#channel` mention ya channel ID dein.');
        }

        const channel =
            message.guild.channels.cache.get(targetChannelId) ||
            (await message.guild.channels.fetch(targetChannelId).catch(() => null));

        if (!channel) {
            return message.reply('❌ Ye channel is server me nahi mila.');
        }

        try {
            await client.rest.put(Routes.channelVoiceStatus(channel.id), {
                body: { status: statusText }
            });

            return message.reply(`✅ <#${channel.id}> ka status set ho gaya: **${statusText}**`);
        } catch (err) {
            console.error('Status set error:', err);
            return message.reply(`❌ Status set nahi ho paya: \`${err.message}\``);
        }
    });

    console.log('✔ Status Tool loaded.');
};
