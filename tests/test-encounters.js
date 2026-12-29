// Тест: команды и кнопки встреч (Тарквин / Морвенна / Элария) в воркере.
const code = await fs.readTextFile('src/worker/worker.js');
const mod = await import('data:text/javascript;base64,' + btoa(unescape(encodeURIComponent(code))));
const sent = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  if (String(url).startsWith('https://api.telegram.org/bot')) {
    const method = String(url).split('/').pop();
    const body = opts.body instanceof FormData ? Object.fromEntries(opts.body) : JSON.parse(opts.body || '{}');
    if (method === 'sendMessage' || method === 'sendPhoto' || method === 'editMessageText') {
      const id = 9000 + sent.length;
      sent.push({ method, id, body });
      return { ok: true, json: async () => ({ ok: true, result: { message_id: id } }) };
    }
    return { ok: true, json: async () => ({ ok: true, result: true }) };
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
const drain = async () => { const out = []; while (true) { const j = await hub.poll(50); if (!j) break; out.push(j); } return out; };
const sync = async (jobId, text, extra = {}) => hub.submitResult({ jobId, text, ...extra });

await hub.handleText('88', '/general', 1);
let jobs = await drain();
assert(jobs.length === 1 && jobs[0].mode === 'general', '/general в общий чат');
await sync(jobs[0].id, '👥 Общий чат');

await hub.handleText('88', '/encounters', 2);
jobs = await drain();
assert(jobs.length === 1 && jobs[0].text === '/encounters' && jobs[0].mode === 'general', '/encounters уходит мосту');

await hub.handleText('88', '/encounter Морвенна Кира', 3);
jobs = await drain();
assert(jobs.length === 1 && jobs[0].text === '/encounter Морвенна Кира' && jobs[0].mode === 'general', '/encounter с именем и целью уходит мосту');

await hub.handleText('88', '/встреча', 4);
jobs = await drain();
assert(jobs.length === 1 && jobs[0].text === '/встреча', 'алиас /встреча');

await hub.handleText('88', '/general', 5);
jobs = await drain();
await sync(jobs[0].id, '👥 Общий чат');
const rm = sent[sent.length - 1].body.reply_markup;
const kb = (typeof rm === 'string' ? JSON.parse(rm) : rm).inline_keyboard.flat();
assert(kb.some(b => b.text.includes('Встреча')), 'кнопка ✨ Встреча в общем чате');
assert(kb.length >= 10, 'кнопки не потеряны');
assert(/encounter|Встреча/.test(code) && /Тарквин|Морвенна|Элария/.test(code), 'имена и команды в воркере');
return { ok: true, checks: 7, buttons: kb.length };
