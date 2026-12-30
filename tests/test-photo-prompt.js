// Тест воркера: /photoprompt и алиасы передают job.kind='photoprompt' в мост.
const code = await fs.readTextFile('src/worker/worker.js');
const mod = await import('data:text/javascript;base64,' + btoa(unescape(encodeURIComponent(code))));
const sent = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  if (String(url).startsWith('https://api.telegram.org/bot')) {
    const method = String(url).split('/').pop();
    const body = opts.body instanceof FormData ? Object.fromEntries(opts.body) : JSON.parse(opts.body || '{}');
    if (method === 'sendMessage' || method === 'sendPhoto') {
      const id = 1000 + sent.length;
      sent.push({ method, id, body });
      return { ok: true, json: async () => ({ ok: true, result: { message_id: id } }) };
    }
    if (method === 'editMessageText') {
      sent.push({ method, id: body.message_id, body });
      return { ok: true, json: async () => ({ ok: true, result: { message_id: body.message_id } }) };
    }
    if (method === 'deleteMessage') return { ok: true, json: async () => ({ ok: true, result: true }) };
    return { ok: true, json: async () => ({ ok: true, result: {} }) };
  }
  return realFetch(url, opts);
};
const env = { BOT_TOKEN: 'TEST', WEBHOOK_SECRET: 'sec', BRIDGE_TOKEN: 'br', ADMIN_TOKEN: 'adm' };
const sm = new Map();
const hub = new mod.BridgeHub({ storage: { get: async k => sm.get(k), put: async (k, v) => { sm.set(k, structuredClone(v)); } } }, env);
await hub.load();
await hub.withState(() => { hub._data.lastBridgePoll = Date.now(); });
const assert = (c, m) => { if (!c) throw new Error('FAIL: ' + m); };
const pollJob = async () => { const j = await hub.poll(50); assert(j, 'нет задачи'); return j; };
try {
  const chatId = '42';
  for (const cmd of ['/photoprompt', '/промтфото', '/imageprompt']) {
    await hub.handleText(chatId, cmd + ' крупный план у окна', 1);
    const job = await pollJob();
    assert(job.kind === 'photoprompt', 'ожидался kind=photoprompt, получено ' + job.kind);
    assert(job.text.includes('крупный план у окна'), 'аргумент не передан: ' + job.text);
    await hub.submitResult({ jobId: job.id, text: '📝 Промт для фото:\nA cinematic close-up by the window', section: 'char' });
  }
  await hub.handleText(chatId, '/image', 2);
  const imgJob = await pollJob();
  assert(imgJob.kind === 'image', 'ожидался kind=image, получено ' + imgJob.kind);
  await hub.submitResult({ jobId: imgJob.id, text: 'Фото готово', section: 'char' });
} finally {
  globalThis.fetch = realFetch;
}
