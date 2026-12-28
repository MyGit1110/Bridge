// Тест: удаление в Telegram чистит и память диалога (задача kind:'forget').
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
    if (method === 'deleteMessage') return { ok: true, json: async () => ({ ok: true, result: true }) };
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
const drain = async () => { const out = []; while (true) { const j = await hub.poll(50); if (!j) break; out.push(j); } return out; };

await hub.handleUpdate({ message: { chat: { id: 42 }, message_id: 5001, text: 'Привет Кира, люблю пиццу' } });
let jobs = await drain();
assert(jobs.length === 1 && jobs[0].userMessageId === 5001, 'job + userMessageId');
await hub.submitResult({ jobId: jobs[0].id, text: '[1. день, 14:00, улица]: зафиксировала, piцца.', section: 'char' });
const botMsg = sent.filter(m => m.body.reply_markup).slice(-1)[0];
const hubSt = await hub.withState(() => ({ ...hub.chat('42') }));
assert(hubSt.messageMemory[botMsg.id]?.userText.includes('пиццу'), 'messageMemory userText');
assert(hubSt.messageMemory[botMsg.id]?.replyText.includes('зафиксировала'), 'messageMemory replyText');
assert(hubSt.userMessageMemory[5001]?.userText.includes('пиццу'), 'userMessageMemory');

// d:self → удаляет из Telegram и ставит forget-задачу с текстami обоих реплик
await hub.handleUpdate({ callback_query: { id: 'cq1', from: { id: 42 }, data: 'd:self', message: { chat: { id: 42 }, message_id: botMsg.id } } });
let forgetJobs = await drain();
assert(forgetJobs.length === 1 && forgetJobs[0].kind === 'forget', 'd:self → forget job');
assert(forgetJobs[0].forget[0].userText.includes('пиццу') && forgetJobs[0].forget[0].replyText.includes('зафиксировала'), 'forget descriptors');

// du:<id> → forget для сообщения пользователя
await hub.handleUpdate({ message: { chat: { id: 42 }, message_id: 6001, text: 'Ещё сообщение' } });
jobs = await drain();
await hub.submitResult({ jobId: jobs[0].id, text: '— Ага.', section: 'char' });
await hub.handleUpdate({ callback_query: { id: 'cq2', from: { id: 42 }, data: 'du:6001', message: { chat: { id: 42 }, message_id: 9999 } } });
forgetJobs = await drain();
assert(forgetJobs.length === 1 && forgetJobs[0].forget[0].userText === 'Ещё сообщение' && !forgetJobs[0].forget[0].replyText, 'du → forget userText only');

// /del → forget для последнего бота + команды
await hub.handleUpdate({ message: { chat: { id: 42 }, message_id: 7001, text: 'Привет ещё' } });
jobs = await drain();
await hub.submitResult({ jobId: jobs[0].id, text: '— Привет-привет.', section: 'char' });
await hub.handleUpdate({ message: { chat: { id: 42 }, message_id: 8001, text: '/del' } });
forgetJobs = await drain();
assert(forgetJobs.some(j => j.kind === 'forget' && JSON.stringify(j.forget).includes('Привет ещё')), '/del → forget');

return { ok: true, forgetChecked: 3 };
