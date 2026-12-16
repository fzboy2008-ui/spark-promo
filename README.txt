SETUP
1. Upload/extract this project to your bot hosting.
2. Set environment variables: DISCORD_TOKEN, CLIENT_ID, MONGO_URI.
3. Run: npm install
4. Start command: npm start
5. Invite bot with applications.commands and bot scopes. Required permissions include Send Messages, Embed Links, Manage Channels, View Channels, Read Message History, Add Reactions, and Use External Emojis (not needed for standard emojis).
6. Enable Message Content Intent in the Discord Developer Portal.
7. Use /feature-setup as the server owner or an Administrator to configure Auto Response and Store.
8. Use /say as the server owner or an Administrator.

The MongoDB models folder is required for persistent Auto Response and Store settings.
This is a standalone minimal project; it does not include unrelated SparkCore bot systems.
