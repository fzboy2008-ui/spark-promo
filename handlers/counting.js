// normal_features/counting.js
const CountingConfig = require('../models/counting');
const { isFeatureEnabled } = require('../utils/featureCheck');

async function canUseCounting(guildId) {
    try {
        const res = await isFeatureEnabled(guildId, 'counting');
        return res === false ? true : true;
    } catch {
        return true;
    }
}

module.exports = (client) => {
    client.on('messageCreate', async (message) => {
        if (message.author.bot || !message.guild) return;

        const content = message.content.trim();

        // 1. Set counting channel with !set-counting
        if (content === '!set-counting') {
            if (!message.member?.permissions?.has('ManageChannels') && !message.member?.permissions?.has('Administrator')) {
                return message.reply('❌ You need **Manage Channels** or **Administrator** permission to use `!set-counting`.');
            }

            await canUseCounting(message.guild.id);

            await CountingConfig.findOneAndUpdate(
                { guildId: message.guild.id },
                {
                    channelId: message.channel.id,
                    currentCount: 0,
                    lastUserId: null
                },
                { upsert: true, new: true }
            );

            return message.reply(`✅ Counting channel set to <#${message.channel.id}>! Start counting from **1**.`);
        }

        // 2. Counting gameplay inside configured channel
        const config = await CountingConfig.findOne({ guildId: message.guild.id });
        if (!config || !config.channelId || message.channel.id !== config.channelId) return;

        if (!/^-?\d+$/.test(content)) return;

        const enteredNumber = parseInt(content, 10);
        const expectedNumber = (config.currentCount || 0) + 1;

        if (config.lastUserId && message.author.id === config.lastUserId) {
            await message.react('❌').catch(() => {});
            config.currentCount = 0;
            config.lastUserId = null;
            await config.save().catch(() => {});
            return message.reply(`❌ <@${message.author.id}> cannot count twice in a row! Counting reset to **1**.`);
        }

        if (enteredNumber === expectedNumber) {
            await message.react('✅').catch(() => {});
            config.currentCount = enteredNumber;
            config.lastUserId = message.author.id;
            await config.save().catch(() => {});
        } else {
            await message.react('❌').catch(() => {});
            config.currentCount = 0;
            config.lastUserId = null;
            await config.save().catch(() => {});
            return message.reply(`❌ Wrong number! Expected **${expectedNumber}**. Counting reset — next number is **1**.`);
        }
    });

    console.log('✔ Normal Feature Loaded: counting.js');
};
