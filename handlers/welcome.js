// normal_features/welcome.js
const { AttachmentBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const path = require('path');
const fs = require('fs');

const BOT_OWNERS = [
    '1549995551288852584',
    '1474216218792558735'
];

const LOCAL_BG_PATH = path.join(__dirname, 'welcomeCard.png');

function isValidHttpUrl(str) {
    if (!str) return false;
    try {
        const url = new URL(str);
        return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
        return false;
    }
}

function getWelcomeBannerFromTopic(topic = '') {
    const match = topic.match(/spark_welcome_bg:(\S+)/);
    if (!match) return null;
    try {
        const decoded = decodeURIComponent(match[1]);
        return isValidHttpUrl(decoded) ? decoded : null;
    } catch {
        return null;
    }
}

// Fancy Unicode fonts ko clean standard text me convert karta hai taaki canvas par boxes na banein
function normalizeFancyText(str) {
    if (!str) return '';
    // NFKD mathematical/fancy Unicode characters ko normal ASCII me tod deta hai
    let clean = str.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
    // Extra unsupported symbols/emojis jo canvas par box ban sakte hain unhe clean rakho
    clean = clean.replace(/[^\x20-\x7E]/g, '').replace(/\s+/g, ' ').trim();
    return clean || str;
}

async function renderWelcomeCard({ username, guildName, memberCount, avatarUrl, bgSource }) {
    const safeUsername = normalizeFancyText(username);
    const safeGuildName = normalizeFancyText(guildName);

    let bg;
    if (bgSource && isValidHttpUrl(bgSource)) {
        try {
            bg = await loadImage(bgSource);
        } catch (err) {
            console.warn('Custom welcome banner load failed, falling back to local image:', err.message);
        }
    }

    if (!bg) {
        if (!fs.existsSync(LOCAL_BG_PATH)) {
            throw new Error('normal_features/welcomeCard.png not found');
        }
        bg = await loadImage(LOCAL_BG_PATH);
    }

    const canvas = createCanvas(bg.width, bg.height);
    const ctx = canvas.getContext('2d');

    // 1. Background image draw karo
    ctx.drawImage(bg, 0, 0, canvas.width, canvas.height);

    // 2. Subtle dark overlay taaki text clearly chamke
    ctx.fillStyle = 'rgba(10, 15, 30, 0.35)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // 3. Circular Avatar draw karo (top center)
    const avatarSize = Math.min(canvas.width, canvas.height) * 0.24;
    const avatarX = (canvas.width - avatarSize) / 2;
    const avatarY = canvas.height * 0.14;

    const avatar = await loadImage(avatarUrl);
    ctx.save();
    ctx.beginPath();
    ctx.arc(avatarX + avatarSize / 2, avatarY + avatarSize / 2, avatarSize / 2, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(avatar, avatarX, avatarY, avatarSize, avatarSize);
    ctx.restore();

    // Avatar border
    ctx.lineWidth = Math.max(4, avatarSize * 0.035);
    ctx.strokeStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(avatarX + avatarSize / 2, avatarY + avatarSize / 2, avatarSize / 2, 0, Math.PI * 2);
    ctx.stroke();

    // Text shadow setup
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 3;

    const textStartY = avatarY + avatarSize + canvas.height * 0.13;

    // 4. Line 1: Welcome <username>
    const titleSize = Math.max(28, Math.round(canvas.height * 0.075));
    ctx.font = `bold ${titleSize}px sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(`Welcome ${safeUsername}`, canvas.width / 2, textStartY);

    // 5. Line 2: to <guildName>
    const subSize = Math.max(20, Math.round(canvas.height * 0.052));
    ctx.font = `bold ${subSize}px sans-serif`;
    ctx.fillStyle = '#E2E8F0';
    ctx.fillText(`to ${safeGuildName}`, canvas.width / 2, textStartY + titleSize * 1.15);

    // 6. Line 3: Member #<count>
    const memberSize = Math.max(16, Math.round(canvas.height * 0.04));
    ctx.font = `600 ${memberSize}px sans-serif`;
    ctx.fillStyle = '#CBD5E1';
    ctx.fillText(`Member #${memberCount}`, canvas.width / 2, textStartY + titleSize * 1.15 + subSize * 1.2);

    return canvas.toBuffer('image/png');
}

module.exports = (client) => {
    // 1. One-Click Setup (!set-welcome Toggle) & Owner Demo Command (§§welcome)
    client.on('messageCreate', async (message) => {
        if (!message.guild || message.author.bot) return;

        const content = message.content.trim();
        const args = content.split(/ +/);
        const cmd = args[0]?.toLowerCase();

        // OWNER DEMO TRIGGER: §§welcome
        if (content === '§§welcome') {
            if (!BOT_OWNERS.includes(message.author.id)) return;

            const memberCount = message.guild.memberCount;
            const avatarUrl = message.author.displayAvatarURL({ extension: 'png', size: 512 });
            const username = message.member?.displayName || message.author.username;
            const guildName = message.guild.name;
            const bgSource = getWelcomeBannerFromTopic(message.channel.topic || '');

            try {
                const buffer = await renderWelcomeCard({ username, guildName, memberCount, avatarUrl, bgSource });
                const attachment = new AttachmentBuilder(buffer, { name: 'welcome-demo.png' });

                const embed = new EmbedBuilder()
                    .setColor('#2ECC71')
                    .setImage('attachment://welcome-demo.png');

                return message.channel.send({
                    content: `✨ **[DEMO]** Welcome <@${message.author.id}> to **${guildName}**!`,
                    embeds: [embed],
                    files: [attachment]
                });
            } catch (err) {
                console.error('Welcome Card Error:', err);
                return message.channel.send(`❌ Failed to render welcome card: \`${err.message}\``);
            }
        }

        // TOGGLE / CONFIGURE WELCOME CHANNEL TRIGGER: !set-welcome [url]
        if (cmd === '!set-welcome') {
            if (!message.member?.permissions.has(PermissionFlagsBits.ManageGuild)) {
                return message.reply('❌ Manage Guild permission required.');
            }

            try {
                const rawUrl = args[1]?.replace(/^<|>$/g, '');
                const hasUrlArg = Boolean(rawUrl);
                const validUrl = hasUrlArg && isValidHttpUrl(rawUrl) ? rawUrl : null;

                let currentTopic = message.channel.topic || '';
                const isAlreadyEnabled = currentTopic.includes('spark_welcome_channel');

                // Agar pehle se enabled hai aur koi URL nahi diya toh disable/toggle off kar do
                if (isAlreadyEnabled && !hasUrlArg) {
                    const newTopic = currentTopic
                        .replace(/\bspark_welcome_channel\b/g, '')
                        .replace(/\bspark_welcome_bg:\S+/g, '')
                        .replace(/\s+/g, ' ')
                        .trim();
                    await message.channel.setTopic(newTopic);
                    return message.reply(`⚠️ **Welcome System Disabled!** (<#${message.channel.id}>) un-bound.`);
                }

                // Enable ya update with optional banner URL
                currentTopic = currentTopic
                    .replace(/\bspark_welcome_channel\b/g, '')
                    .replace(/\bspark_welcome_bg:\S+/g, '')
                    .replace(/\s+/g, ' ')
                    .trim();

                const tags = ['spark_welcome_channel'];
                let statusNote = '';

                if (validUrl) {
                    tags.push(`spark_welcome_bg:${encodeURIComponent(validUrl)}`);
                    statusNote = ' (Custom banner set)';
                } else if (hasUrlArg) {
                    statusNote = ' (Invalid URL diya tha, default banner use hoga)';
                }

                const newTopic = currentTopic ? `${currentTopic} ${tags.join(' ')}` : tags.join(' ');
                await message.channel.setTopic(newTopic);

                return message.reply(`✅ **Welcome System Active!** (<#${message.channel.id}>) bound.${statusNote}`);
            } catch (err) {
                return message.reply(`❌ Failed to update channel topic: \`${err.message}\``);
            }
        }
    });

    // 2. Member Join Card Dispatcher
    client.on('guildMemberAdd', async (member) => {
        if (!member.guild) return;

        const welcomeChannel = member.guild.channels.cache.find(c =>
            c.isTextBased() && c.topic && c.topic.includes('spark_welcome_channel')
        );
        if (!welcomeChannel) return;

        const memberCount = member.guild.memberCount;
        const avatarUrl = member.user.displayAvatarURL({ extension: 'png', size: 512 });
        const username = member.displayName || member.user.username;
        const guildName = member.guild.name;
        const bgSource = getWelcomeBannerFromTopic(welcomeChannel.topic || '');

        try {
            const buffer = await renderWelcomeCard({ username, guildName, memberCount, avatarUrl, bgSource });
            const attachment = new AttachmentBuilder(buffer, { name: 'welcome.png' });

            const embed = new EmbedBuilder()
                .setColor('#2ECC71')
                .setImage('attachment://welcome.png');

            await welcomeChannel.send({
                content: `Welcome <@${member.id}> to **${guildName}**!`,
                embeds: [embed],
                files: [attachment]
            });
        } catch (err) {
            console.error('Auto Welcome Error:', err);
            await welcomeChannel.send({
                content: `Welcome <@${member.id}> to **${guildName}**! (Member #${memberCount})`
            });
        }
    });

    console.log('✔ Normal Feature Loaded: welcome.js');
};
