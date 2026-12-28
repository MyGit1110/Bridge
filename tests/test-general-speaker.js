// Тест: в общем чате Telegram-сообщение помечает, кто именно отвечает, а история остаётся чистой.
const code = await fs.readTextFile('src/worker/worker.js');
const mod = await import('data:text/javascript;base64,' + btoa(unescape(encodeURIComponent(code))));
const sent = [];
let nextId = 1000;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  if (String(url).startsWith('https://api.telegram.org/bot')) {
    const method = String(url).split('/').pop();
    const body = opts.body instanceof FormData ? Object.fromEntries(opts.body) : JSON.parse(opts.body || '{}');
    if (method === 'sendMessage' || method === 'sendPhoto') {
      const id = ++nextId;
      sent.push({ method, id, body });
      return { ok: true, json: async () => ({ ok: true, result: { message_id: id } }) };
    }
    if (method === 'editMessageText') {
      sent.push({ method, id: body.message_id, body });
      return { ok: true, json: async () => ({ ok: true, result: { message_id: body.message_id } }) };
    }
    return { ok: true, json: async () => ({ ok: true, result: {} }) };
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
const pollReal = async () => {
  while (true) {
    const j = await hub.poll(50);
    if (j && j.kind !== 'forget') return j;
  }
};

await hub.handleText('42', '/general', 101);
await hub.handleText('42', 'Привет всем, что происходит?', 102);
const job = await pollReal();
await hub.submitResult({ jobId: job.id, text: 'Мы в парке, чем займёмся?', section: 'char', sender: 'Кира' });
let msg = sent.filter(m => m.method === 'editMessageText').slice(-1)[0];
assert(msg.body.text.includes('<b>👥 Общий чат · Кира</b>: Мы в парке'), 'нет имени спикера в общем чате');
let st = await hub.withState(() => ({ ...hub.chat('42') }));
assert(st.lastResponse === 'Мы в парке, чем займёмся?', 'префикс попал в lastResponse');
assert(st.messageMemory[msg.id]?.replyText === 'Мы в парке, чем займёмся?', 'префикс попал в память сообщений');
assert(!st.history.some(h => h.text.includes('Общий чат ·')), 'префикс попал в историю');

// Фото в общем чате тоже подписано именем
await hub.handleText('42', '/image селфи', 103);
const imgJob = await pollReal();
await hub.submitResult({ jobId: imgJob.id, text: 'Лови.', section: 'char', sender: 'София', photoBase64: btoa('fakejpeg') });
let photo = sent.filter(m => m.method === 'sendPhoto').slice(-1)[0];
assert(photo.body.caption.includes('<b>👥 Общий чат · София</b>: Лови.'), 'нет имени спикера на фото');

return { ok: true, sent: sent.length };
