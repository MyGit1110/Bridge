// Тест новых команд воркера (/new, /lore, /refreshchar, /loadchar, динамический /char).
const code = await fs.readTextFile('src/worker/worker.js');
const mod = await import('data:text/javascript;base64,' + btoa(unescape(encodeURIComponent(code))));
const sent = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  if (String(url).startsWith('https://api.telegram.org/bot')) {
    const method = String(url).split('/').pop();
    const body = opts.body instanceof FormData ? Object.fromEntries(opts.body) : JSON.parse(opts.body || '{}');
    if (method === 'sendMessage' || method === 'sendPhoto') {
      const id = sent.length + 100;
      sent.push({ method, id, body });
      return { ok: true, json: async () => ({ ok: true, result: { message_id: id } }) };
    }
    if (method === 'editMessageText') {
      sent.push({ method, id: body.message_id, body });
      return { ok: true, json: async () => ({ ok: true, result: { message_id: body.message_id } }) };
    }
    return { ok: true, json: async () => ({ ok: true, result: { message_id: body.message_id || 1 } }) };
  }
  return realFetch(url, opts);
};
const env = { BOT_TOKEN: 'TEST', WEBHOOK_SECRET: 'sec', BRIDGE_TOKEN: 'br', ADMIN_TOKEN: 'adm' };
const storageMap = new Map();
const hub = new mod.BridgeHub({ storage: {
  get: async k => storageMap.get(k), put: async (k, v) => { storageMap.set(k, structuredClone(v)); },
} }, env);
await hub.load();
await hub.withState(() => { hub._data.lastBridgePoll = Date.now(); });
const assert = (c, m) => { if (!c) throw new Error('FAIL: ' + m); };
const send = (text, mid) => hub.handleUpdate({ message: { chat: { id: 7 }, message_id: mid, text } });

await send('/char София', 11);
let j = await hub.poll(100);
assert((j.kind === 'greeting' || j.kind === 'proactive') && j.start === true && j.character === 'София', 'char София');
await hub.submitResult({ jobId: j.id, text: '— Привет.' });

await send('/new', 12);
j = await hub.poll(100);
assert(j.kind === 'greeting' && j.start === true && j.resetScope === 'all' && j.userMessageId === null, '/new job');

await send('/lore любит чай', 13);
j = await hub.poll(100);
assert(j.kind === 'lore' && j.text === '/lore любит чай', '/lore job');

await send('/refreshchar', 14);
j = await hub.poll(100);
assert(j.kind === 'charload', '/refreshchar job');

await send('/loadchar https://perchance.org/ai-character-chat?data=Test~abc123.gz', 15);
j = await hub.poll(100);
assert(j.kind === 'charload' && j.text.includes('data=Test~abc123.gz'), '/loadchar job');

await send('/char Элис', 16);
j = await hub.poll(100);
assert(j.character === 'Элис', 'динамическое имя /char Элис');

const withKb = sent.filter(m => m.body.reply_markup).slice(-1)[0];
const kb = (typeof withKb.body.reply_markup === 'string' ? JSON.parse(withKb.body.reply_markup) : withKb.body.reply_markup).inline_keyboard.flat();
assert(kb.some(b => b.callback_data === 'd:self'), 'кнопка удаления на ответе');
return { ok: true, sent: sent.length };
