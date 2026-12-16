// models/autoresponse.js
const mongoose = require('mongoose');

const responseItemSchema = new mongoose.Schema({
    trigger: { type: String, required: true },
    response: { type: String, required: true }
});

const pingReactionSchema = new mongoose.Schema({
    userId: { type: String, required: true },
    emojis: [{ type: String }]
});

const autoResponseSchema = new mongoose.Schema({
    guildId: { type: String, required: true, unique: true },
    rawConfig: { type: String, default: '' },
    rawReactionConfig: { type: String, default: '' },
    rawPlainConfig: { type: String, default: '' },
    responses: [responseItemSchema],
    pingReactions: [pingReactionSchema],
    plainResponses: [responseItemSchema]
});

module.exports = mongoose.model('AutoResponseConfig', autoResponseSchema);
