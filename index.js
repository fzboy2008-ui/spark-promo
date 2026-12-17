const {
  Client,
  GatewayIntentBits,
  Partials
} = require('discord.js');

const fs = require('node:fs');
const path = require('node:path');
require('dotenv').config();

const token = process.env.DISCORD_TOKEN;

if (!token) {
  console.error('❌ DISCORD_TOKEN is missing. Add it to your environment variables.');
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.DirectMessages
  ],
  partials: [
    Partials.Channel,
    Partials.Message,
    Partials.Reaction
  ]
});

// Shared client properties can be added here if your handlers need them.
client.commands = new Map();

// Automatically load every .js file inside /handlers.
const handlersPath = path.join(__dirname, 'handlers');

if (!fs.existsSync(handlersPath)) {
  fs.mkdirSync(handlersPath, { recursive: true });
}

const handlerFiles = fs.readdirSync(handlersPath)
  .filter(file => file.endsWith('.js'))
  .sort();

for (const file of handlerFiles) {
  const filePath = path.join(handlersPath, file);

  try {
    const handler = require(filePath);

    if (typeof handler === 'function') {
      handler(client);
      console.log(`✅ Handler loaded: ${file}`);
    } else if (typeof handler?.default === 'function') {
      handler.default(client);
      console.log(`✅ Handler loaded: ${file}`);
    } else {
      console.warn(`⚠️ Skipped ${file}: export a function that accepts client.`);
    }
  } catch (error) {
    console.error(`❌ Failed to load handler ${file}:`, error);
  }
}

client.once('ready', () => {
  console.log(`🟢 Logged in as ${client.user.tag}`);
  console.log(`📦 Loaded ${handlerFiles.length} handler file(s).`);
});

client.on('error', error => {
  console.error('Discord client error:', error);
});

process.on('unhandledRejection', error => {
  console.error('Unhandled promise rejection:', error);
});

client.login(token).catch(error => {
  console.error('❌ Discord login failed:', error);
  process.exit(1);
});
