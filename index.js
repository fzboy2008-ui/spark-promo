const {
    Client, GatewayIntentBits, Partials, REST, Routes, PermissionFlagsBits
} = require('discord.js');
const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const required = ['DISCORD_TOKEN', 'MONGO_URI', 'CLIENT_ID'];
for (const key of required) {
    if (!process.env[key]) {
        console.error(`Missing required environment variable: ${key}`);
        process.exit(1);
    }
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

client.once('ready', () => console.log(`Logged in as ${client.user.tag}`));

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

async function start() {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB');

    const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
    const commands = [...client.commands.values()].map(command => command.data.toJSON());
    await rest.put(Routes.applicationCommands(process.env.CLIENT_ID), { body: commands });
    console.log(`Registered ${commands.length} slash commands`);

    await client.login(process.env.DISCORD_TOKEN);
}

process.on('unhandledRejection', error => console.error('Unhandled rejection:', error));
process.on('uncaughtException', error => console.error('Uncaught exception:', error));

start().catch(error => {
    console.error('Startup failed:', error);
    process.exit(1);
});
