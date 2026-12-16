const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits } = require('discord.js');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('feature-setup')
        .setDescription('Open the Auto Response and Store setup panel'),
    async execute(interaction) {
        const isServerOwner = interaction.user.id === interaction.guild?.ownerId;
        const isAdministrator = interaction.memberPermissions?.has(PermissionFlagsBits.Administrator);
        if (!interaction.guild || (!isServerOwner && !isAdministrator)) {
            return interaction.reply({ content: 'Only the server owner or an administrator can use this command.', ephemeral: true });
        }

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('open_autoresponse_modal').setLabel('Setup Auto Response').setEmoji('🤖').setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId('open_store_modal').setLabel('Setup Store').setEmoji('🛒').setStyle(ButtonStyle.Success)
        );
        return interaction.reply({ content: '**Feature Setup**\\nChoose which system you want to configure:', components: [row], ephemeral: true });
    }
};
