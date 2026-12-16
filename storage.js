const fs = require('fs');
const path = require('path');
const DATA_DIR = path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
function fileFor(name) { return path.join(DATA_DIR, name + '.json'); }
function load(name) {
    const file = fileFor(name);
    if (!fs.existsSync(file)) return [];
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return []; }
}
function save(name, rows) { fs.writeFileSync(fileFor(name), JSON.stringify(rows, null, 2)); }
function getPath(obj, key) { return key.split('.').reduce((v, k) => v == null ? undefined : v[k], obj); }
function matches(doc, query = {}) {
    return Object.entries(query).every(([key, expected]) => {
        const actual = getPath(doc, key);
        if (expected && typeof expected === 'object' && !Array.isArray(expected)) {
            if ('$exists' in expected) return expected.$exists ? actual !== undefined : actual === undefined;
            return Object.entries(expected).every(([op, val]) => op === '$in' ? val.includes(actual) : actual === val);
        }
        return actual === expected;
    });
}
function setPath(obj, key, value) {
    const parts = key.split('.');
    let target = obj;
    for (const part of parts.slice(0, -1)) target = target[part] ||= {};
    target[parts.at(-1)] = value;
}
function applyUpdate(doc, update) {
    if (!Object.keys(update).some(k => k.startsWith('$'))) { Object.assign(doc, update); return; }
    for (const [key, value] of Object.entries(update.$set || {})) {
        const positional = key.match(/^(.+)\.\$\.(.+)$/);
        if (positional) {
            const item = (doc[positional[1]] || []).find(x => x.orderNumber === update.__orderNumber);
            if (item) setPath(item, positional[2], value);
        } else setPath(doc, key, value);
    }
    for (const [key, value] of Object.entries(update.$inc || {})) doc[key] = (doc[key] || 0) + value;
    for (const [key, value] of Object.entries(update.$push || {})) (doc[key] ||= []).push(value);
    for (const [key, value] of Object.entries(update.$pull || {})) doc[key] = (doc[key] || []).filter(item => !matches(item, value));
}
function model(name) {
    return {
        async findOne(query) { return load(name).find(row => matches(row, query)) || null; },
        async find(query) { return load(name).filter(row => matches(row, query)); },
        async findOneAndUpdate(query, update, options = {}) {
            const rows = load(name);
            let row = rows.find(item => matches(item, query));
            if (!row && options.upsert) { row = { ...query }; rows.push(row); }
            if (!row) return null;
            applyUpdate(row, update); save(name, rows); return row;
        },
        async updateOne(query, update) {
            const rows = load(name);
            const row = rows.find(item => matches(item, query));
            if (row) {
                if (update.$set && Object.keys(update.$set).some(k => k.includes('.$.'))) update = { ...update, __orderNumber: query['pendingOrders.orderNumber'] };
                applyUpdate(row, update); save(name, rows);
            }
            return { matchedCount: row ? 1 : 0 };
        }
    };
}
module.exports = { AutoResponseConfig: model('autoresponse'), StoreConfig: model('store') };
