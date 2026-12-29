// Тест: «🔍 Промт» отправляет полный промт без обрезки, разбивая на части < 4096 символов.
const code = await fs.readTextFile('src/worker/worker.js');
const mod = await import('data:text/javascript;base64,' + btoa(unescape(encodeURIComponent(code))));
const sent = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  if (String(url).startsWith('https://api.telegram.org/bot')) {
    const method = String(url).split('/').pop();
    const body = opts.body instanceof FormData ? Object.fromEntries(opts.body) : JSON.parse(opts.body || '{}');
    if (method === 'sendMessage') {
      const id = 8000 + sent.length;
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
const longPrompt = '## NOTE: description\n' + 'Строка промта с <тегами> & «кавычками» для проверки экранирования.\n'.repeat(180);
await hub.withState(() => {
  const st = hub.chat('88');
  st.promptLog[1] = { text: longPrompt, meta: { label: 'Общий чат · София', tokens: 3248 }, ts: Date.now() };
});
await hub.sendPrompt('88', 1);
assert(sent.length > 1, 'длинный промт разбит на несколько сообщений');
for (const m of sent) assert(m.body.text.length <= 4096, 'каждая часть <= 4096 символов');
assert(sent[0].body.text.includes('≈3248 токенов'), 'шапка с количеством токенов');
const unesc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const reassembled = sent.map(m => {
  const pre = m.body.text.match(/<pre>([\s\S]*)<\/pre>/)?.[1] || '';
  return unesc(pre);
}).join('');
assert(reassembled === longPrompt, 'полный промт восстановлен без потерь и обрезки');
return { ok: true, checks: 5, parts: sent.length, totalChars: longPrompt.length };
