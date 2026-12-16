#!/usr/bin/env node
'use strict';

const { Client, GatewayIntentBits, AttachmentBuilder, ActivityType } = require('discord.js');
const { ProxyAgent } = require('undici');
const fs = require('fs');

/* ------------------------------ CONFIG ------------------------------ */
const CLI_MODE = process.argv.includes('--cli');
const argVal = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : def;
};

const BOT_TOKEN    = process.env.BOT_TOKEN || 'YOUR_BOT_TOKEN_HERE';
const PREFIX       = '!';
const OWNER_IDS    = new Set(['123456789012345678']);   // <-- apna ID
const TOKENS_FILE  = 'tokens.txt';
const INVITES_FILE = 'invites.txt';
const PROXIES_FILE = 'proxies.txt';
const DATA_FILE    = 'tokens.json';
const OUT_FILE     = 'results.csv';

const MIN_DELAY   = Number(argVal('delay', 4000));
const MAX_DELAY   = Math.round(MIN_DELAY * 2.25);
const MAX_RETRY   = Number(argVal('retries', 3));
const CONCURRENCY = Number(argVal('workers', 5));
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const SP = Buffer.from(JSON.stringify({
  os: 'Windows', browser: 'Chrome', device: '', system_locale: 'en-US',
  browser_user_agent: UA, browser_version: '131.0.0.0', os_version: '10',
  release_channel: 'stable', client_build_number: 350000, client_event_source: null,
})).toString('base64');

const readLines = f => {
  try {
    return fs.readFileSync(f, 'utf8').split('\n')
      .map(s => s.trim()).filter(s => s && !s.startsWith('#'));
  } catch { return []; }
};

const PROXIES = readLines(PROXIES_FILE);
const normCode = a => a.replace(/\/$/, '').split('/').pop().split('?')[0];

const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = (a, b) => a + Math.random() * (b - a);
const mask = t => `${t.slice(0, 10)}...${t.slice(-6)}`;

const load = () => { try { return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch { return {}; } };
const save = d => fs.writeFileSync(DATA_FILE, JSON.stringify(d, null, 2));

/* ------------------------------ HTTP -------------------------------- */
function hdr(token) {
  return {
    Authorization: token, 'User-Agent': UA, 'Content-Type': 'application/json',
    'X-Super-Properties': SP, 'X-Discord-Locale': 'en-US', 'X-Discord-Timezone': 'Asia/Kolkata',
    Origin: 'https://discord.com', Referer: 'https://discord.com/channels/@me',
  };
}

async function api(method, url, token, body) {
  const p = PROXIES.length ? PROXIES[(Math.random() * PROXIES.length) | 0] : null;
  const opt = { method, headers: hdr(token) };
  if (body !== undefined) opt.body = JSON.stringify(body);
  if (p) opt.dispatcher = new ProxyAgent(p);
  const r = await fetch(url, opt);
  const text = await r.text();
  let data = null; try { data = JSON.parse(text); } catch {}
  return { status: r.status, text, data };
}

async function me(token) {
  try {
    const r = await api('GET', 'https://discord.com/api/v9/users/@me', token);
    return r.status === 200 ? r.data : null;
  } catch { return null; }
}

/* ------------------------------ ENGINE ------------------------------ */
const STATE = { stop: false, done: 0, total: 0, joined: 0, captcha: 0 };

async function joinOne(token, code) {
  for (let i = 0; i < MAX_RETRY; i++) {
    let r;
    try { r = await api('POST', `https://discord.com/api/v9/invites/${code}`, token, {}); }
    catch { await sleep(4000); continue; }

    if (r.status === 200 || r.status === 201) return [r.data?.already_member ? 'ALREADY' : 'JOINED', ''];
    if (r.status === 429) { await sleep((r.data?.retry_after ?? 5) * 1000 + 1000); continue; }
    if (r.status === 401) return ['BAD_TOKEN', ''];
    if (r.text.toLowerCase().includes('captcha')) return ['CAPTCHA', ''];
    if (r.status === 400) return ['INVALID', r.text.slice(0, 60)];
    return [`HTTP${r.status}`, r.text.slice(0, 60)];
  }
  return ['GAVE_UP', ''];
}

async function runBulk(tokens, codes, onTick) {
  const rows = [];
  let idx = 0;
  STATE.stop = false; STATE.done = 0; STATE.total = tokens.length;
  STATE.joined = 0; STATE.captcha = 0;

  const workers = Array.from({ length: Math.min(CONCURRENCY, tokens.length) }, async () => {
    while (idx < tokens.length && !STATE.stop) {
      const tok = tokens[idx++];

      let n = -1;
      try {
        const g = await api('GET', 'https://discord.com/api/v9/users/@me/guilds', tok);
        n = g.status === 200 ? g.data.length : -1;
      } catch {}

      if (n === -1) { rows.push([mask(tok), '-', 'BAD_TOKEN', '']); STATE.done++; onTick?.(); continue; }
      if (n >= 100) { rows.push([mask(tok), '-', 'GUILD_LIMIT', String(n)]); STATE.done++; onTick?.(); continue; }

      for (const code of codes) {
        if (STATE.stop) break;
        const [st, det] = await joinOne(tok, code);
        rows.push([mask(tok), code, st, det]);
        if (st === 'JOINED') STATE.joined++;
        if (st === 'CAPTCHA') STATE.captcha++;
        if (st === 'BAD_TOKEN') break;
        if (st === 'JOINED') {
          n++;
          if (n >= 100) { rows.push([mask(tok), '-', 'GUILD_LIMIT', 'reached']); break; }
        }
        await sleep(rnd(MIN_DELAY, MAX_DELAY) * (st === 'CAPTCHA' ? 2 : 1));
      }
      STATE.done++;
      onTick?.();
    }
  });

  await Promise.all(workers);
  fs.writeFileSync(OUT_FILE, 'token,invite,status,detail\n' +
    rows.map(r => r.map(c => `"${c}"`).join(',')).join('\n'));
  return rows;
}

/* ------------------------------ CLI -------------------------------- */
async function cli() {
  const tokens  = readLines(TOKENS_FILE);
  const codes   = readLines(INVITES_FILE).map(normCode);
  if (!tokens.length) { console.error(`❌ ${TOKENS_FILE} khali hai`); process.exit(1); }
  if (!codes.length)  { console.error(`❌ ${INVITES_FILE} khali hai`); process.exit(1); }

  console.log(`🚀 ${tokens.length} tokens × ${codes.length} invites | workers=${CONCURRENCY} delay=${MIN_DELAY}-${MAX_DELAY}ms`);
  if (PROXIES.length) console.log(`🌐 ${PROXIES.length} proxies loaded`);

  process.on('SIGINT', () => { console.log('\n🛑 stopping...'); STATE.stop = true; });

  const t0 = Date.now();
  const rows = await runBulk(tokens, codes, () => {
    if (STATE.done % 5 === 0) console.log(`⏳ ${STATE.done}/${STATE.total} tokens done`);
  });

  const count = s => rows.filter(r => r[2] === s).length;
  console.log('\n===== DONE =====');
  console.log(`joined   : ${count('JOINED')}`);
  console.log(`already  : ${count('ALREADY')}`);
  console.log(`captcha  : ${count('CAPTCHA')}`);
  console.log(`invalid  : ${count('INVALID')}`);
  console.log(`bad token: ${count('BAD_TOKEN')}`);
  console.log(`limit    : ${count('GUILD_LIMIT')}`);
  console.log(`time     : ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  console.log(`log      : ${OUT_FILE}`);
}

/* ------------------------------ BOT -------------------------------- */
const isOwner = m => OWNER_IDS.has(m.author.id) || m.member?.permissions.has('Administrator');

async function startBot() {
  const client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
  });

  client.once('ready', () => {
    console.log(`Logged in as ${client.user.tag} | saved tokens: ${Object.keys(load()).length}`);
    client.user.setActivity(`${PREFIX}help | joiner`, { type: ActivityType.Playing });
  });

  client.on('messageCreate', async m => {
    if (m.author.bot || !m.content.startsWith(PREFIX)) return;
    const args = m.content.slice(PREFIX.length).trim().split(/\s+/);
    const cmd = args.shift().toLowerCase();
    const reply = t => m.reply(t).catch(() => {});

    if (cmd === 'help') return reply(
      '**Commands**\n`!addtoken <token> [label]`\n`!import` — tokens.txt se bulk import\n`!tokens`\n`!del <index>`\n`!check`\n`!join <invite...>`\n`!joinfile` — invites.txt se bulk\n`!stop`\n`!export`'
    );

    if (cmd === 'addtoken') {
      if (!isOwner(m)) return reply('❌ owner only');
      if (!args[0]) return reply('use: `!addtoken <token> [label]`');
      await reply('⏳ validating...');
      const u = await me(args[0]);
      if (!u) return reply('❌ invalid/dead token');
      const d = load();
      d[args[0]] = { label: args.slice(1).join(' ') || u.username, id: u.id, added_by: m.author.id, at: Date.now() };
      save(d);
      return reply(`✅ added **${u.username}** — total ${Object.keys(d).length}`);
    }

    if (cmd === 'import') {
      if (!isOwner(m)) return reply('❌ owner only');
      const list = readLines(TOKENS_FILE);
      if (!list.length) return reply(`❌ ${TOKENS_FILE} khali/missing hai`);
      const msg = await reply(`⏳ importing ${list.length}...`);
      const d = load(); let ok = 0, bad = 0;
      for (const t of list) {
        const u = await me(t);
        if (!u) { bad++; continue; }
        d[t] = { label: u.username, id: u.id, added_by: m.author.id, at: Date.now() };
        ok++; save(d);
      }
      return msg.edit(`✅ imported **${ok}** | 💀 bad **${bad}** — total ${Object.keys(d).length}`);
    }

    if (cmd === 'tokens') {
      const d = load(); const keys = Object.keys(d);
      if (!keys.length) return reply('koi token nahi hai');
      return reply(`**${keys.length} tokens**\n` + keys.slice(0, 40)
        .map((k, i) => `\`${i + 1}.\` **${d[k].label}** — \`${mask(k)}\``).join('\n'));
    }

    if (cmd === 'del') {
      if (!isOwner(m)) return reply('❌ owner only');
      const d = load(); const keys = Object.keys(d);
      const i = parseInt(args[0]) - 1;
      if (!keys[i]) return reply('❌ galat index');
      const name = d[keys[i]].label; delete d[keys[i]]; save(d);
      return reply(`🗑️ removed **${name}** — total ${Object.keys(d).length}`);
    }

    if (cmd === 'check') {
      if (!isOwner(m)) return reply('❌ owner only');
      const d = load(); let ok = 0, dead = 0;
      for (const t of Object.keys(d)) {
        if (await me(t)) ok++; else { dead++; d[t].dead = true; }
      }
      save(d);
      return reply(`✅ alive: **${ok}** | 💀 dead: **${dead}**`);
    }

    if (cmd === 'join' || cmd === 'joinfile') {
      if (!isOwner(m)) return reply('❌ owner only');

      let codes;
      if (cmd === 'joinfile') {
        codes = readLines(INVITES_FILE).map(normCode);
        if (!codes.length) return reply(`❌ ${INVITES_FILE} khali/missing hai`);
      } else {
        if (!args.length) return reply('use: `!join invite1 invite2 ...`');
        codes = args.map(normCode);
      }

      const toks = Object.keys(load());
      if (!toks.length) return reply('pehle `!addtoken` ya `!import` karo');

      const msg = await reply(`🚀 **${toks.length} tokens × ${codes.length} invites** — \`!stop\` se rok sakte ho`);
      const timer = setInterval(() => {
        msg?.edit(`⏳ progress: **${STATE.done}/${STATE.total}** tokens | joined ${STATE.joined} | captcha ${STATE.captcha}`).catch(() => {});
      }, 10000);

      const rows = await runBulk(toks, codes);
      clearInterval(timer);

      await msg.edit(`✅ done — joined **${STATE.joined}** | captcha **${STATE.captcha}** | rows ${rows.length}`);
      return m.channel.send({ files: [new AttachmentBuilder(OUT_FILE)] }).catch(() => {});
    }

    if (cmd === 'stop') { STATE.stop = true; return reply('🛑 stopping...'); }

    if (cmd === 'export') {
      if (!fs.existsSync(OUT_FILE)) return reply('koi result file nahi hai');
      return m.channel.send({ files: [new AttachmentBuilder(OUT_FILE)] }).catch(() => {});
    }
  });

  client.login(BOT_TOKEN);
}

/* ---------------------------- ENTRYPOINT ---------------------------- */
if (CLI_MODE) {
  cli().catch(e => { console.error(e); process.exit(1); });
} else {
  startBot().catch(e => { console.error(e); process.exit(1); });
}