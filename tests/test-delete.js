// Тест удаления сообщений в воркере с замоканным Telegram API.
const code = await fs.readTextFile('src/worker/worker.js');
const mod = await import('data:text/javascript;base64,' + btoa(unescape(encodeURIComponent(code))));

const sent = [];
const deleted = [];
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
    if (method === 'deleteMessage') {
      deleted.push(Number(body.message_id));
      return { ok: true, json: async () => ({ ok: true, result: true }) };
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
  get: async k => storageMap.get(k),
  put: async (k, v) => { storageMap.set(k, structuredClone(v)); },
} }, env);
await hub.load();
await hub.withState(() => { hub._data.lastBridgePoll = Date.now(); });

const getKb = m => (typeof m.body.reply_markup === 'string' ? JSON.parse(m.body.reply_markup) : m.body.reply_markup).inline_keyboard.flat();
const pollReal = async () => {
  while (true) {
    const job = await hub.poll(100);
    if (!job) throw new Error('нет задачи в очереди');
    if (job.kind !== 'forget') return job;
  }
};

// 1. Пользователь пишет Софии → кнопки удаления на фото
await hub.handleUpdate({ message: { chat: { id: 42 }, message_id: 5001, text: 'пришли селфи' } });
const j = await pollReal();
const result = await hub.submitResult({
  jobId: j.id, text: 'Сделаю селфи, только не зазнавайся.', section: 'char',
  photoBase64: btoa('fakejpeg'), prompt: 'TEST PROMPT', promptMeta: { label: 'София' },
});
const photoMsg = sent.find(m => m.method === 'sendPhoto');
const assert = (cond, msg) => { if (!cond) throw new Error('FAIL: ' + msg); };
const flat = getKb(photoMsg);
assert(flat.some(b => b.callback_data === 'd:self'), 'нет d:self на фото');
assert(flat.some(b => b.callback_data === 'du:5001'), 'нет du:5001 на фото');
assert(result.messageId === photoMsg.id, 'submitResult не вернул messageId');

// 2. d:self и du:5001
await hub.handleUpdate({ callback_query: { id: 'cq1', from: { id: 42 }, data: 'd:self', message: { chat: { id: 42 }, message_id: photoMsg.id } } });
assert(deleted.includes(photoMsg.id), 'd:self не удалил фото');
await hub.handleUpdate({ callback_query: { id: 'cq2', from: { id: 42 }, data: 'du:5001', message: { chat: { id: 42 }, message_id: 999 } } });
assert(deleted.includes(5001), 'du:5001 не удалил сообщение пользователя');

// 3. /del удаляет последнее сообщение бота и команду
await hub.handleUpdate({ message: { chat: { id: 42 }, message_id: 6000, text: '/del' } });
assert(deleted.includes(6000) && deleted.length >= 3, '/del не удалил команду/бота');

// 4. /api/delete из моста по messageId
await hub.handleUpdate({ message: { chat: { id: 42 }, message_id: 7001, text: 'привет' } });
const j2 = await pollReal();
await hub.submitResult({ jobId: j2.id, text: '— Привет.', section: 'char' });
const lastMsg = sent.filter(m => m.method === 'sendMessage').slice(-1)[0];
const delRes = await hub.deleteMessages({ chatId: '42', botMessageId: lastMsg.id, userMessageId: 7001 });
assert(delRes.deleted.includes(lastMsg.id) && delRes.deleted.includes(7001), '/api/delete не удалил пару');

// 5. Проактивное сообщение не предлагает удалить старое «Моё»
await hub.enqueue('42', '(проактивный ход)', { mode: 'character', character: 'София', kind: 'proactive' });
const pJob = await pollReal();
await hub.submitResult({ jobId: pJob.id, text: '— Эй, ты там живой?', section: 'char' });
const lastKb = getKb(sent.filter(m => m.body.reply_markup).slice(-1)[0]);
assert(lastKb.some(b => b.callback_data === 'd:self'), 'нет d:self на проактивном');
assert(!lastKb.some(b => b.callback_data.startsWith('du:')), 'проактивное предлагает удалить старое сообщение');

return { ok: true, sentCount: sent.length, deleted };
