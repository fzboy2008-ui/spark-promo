const { Client, GatewayIntentBits, Partials, REST, Routes } = require('discord.js');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

if (!process.env.DISCORD_TOKEN) {
    console.error('Missing DISCORD_TOKEN environment variable.');
    process.exit(1);
}

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers
    ],
    partials: [Partials.Channel, Partials.Message]
});

client.commands = new Map();
for (const file of fs.readdirSync(path.join(__dirname, 'commands')).filter(f => f.endsWith('.js'))) {
    const command = require(path.join(__dirname, 'commands', file));
    if (command?.data?.name) client.commands.set(command.data.name, command);
}
for (const file of fs.readdirSync(path.join(__dirname, 'handlers')).filter(f => f.endsWith('.js'))) {
    const handler = require(path.join(__dirname, 'handlers', file));
    if (typeof handler === 'function') handler(client);
}

client.once('ready', async () => {
    console.log(`Logged in as ${client.user.tag}`);
    try {
        const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
        const commands = [...client.commands.values()].map(command => command.data.toJSON());
        await rest.put(Routes.applicationCommands(client.application.id), { body: commands });
        console.log(`Registered ${commands.length} slash commands.`);
    } catch (error) {
        console.error('Slash command registration failed:', error);
    }
});

client.on('interactionCreate', async interaction => {
    if (!interaction.isChatInputCommand()) return;
    const command = client.commands.get(interaction.commandName);
    if (!command) return;
    try {
        await command.execute(interaction);
    } catch (error) {
        console.error(`Command ${interaction.commandName} failed:`, error);
        const payload = { content: 'An error occurred while running this command.', ephemeral: true };
        if (interaction.replied || interaction.deferred) await interaction.followUp(payload).catch(() => {});
        else await interaction.reply(payload).catch(() => {});
    }
});

process.on('unhandledRejection', error => console.error('Unhandled rejection:', error));
process.on('uncaughtException', error => console.error('Uncaught exception:', error));

client.login(process.env.DISCORD_TOKEN).catch(error => {
    console.error('Bot login failed:', error);
    process.exit(1);
});
