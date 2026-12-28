// Тест: при начале диалога (/char, /new) старые сообщения удаляются из Telegram и памяти.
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
    if (method === 'deleteMessage') { deleted.push(body.message_id); return { ok: true, json: async () => ({ ok: true, result: true }) }; }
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

// Сначала обычная переписка с Кирой, чтобы накопить старые сообщения.
await hub.handleText('42', '/char Кира');
let jobs = await drain();
assert(jobs.length === 1 && jobs[0].kind === 'greeting' && jobs[0].start === true, 'первый /char → greeting start');
await hub.submitResult({ jobId: jobs[0].id, text: '[28.12.26. 11:44, офис]: привет', section: 'char' });
await hub.handleText('42', 'как дела', 5002);
jobs = await drain();
await hub.submitResult({ jobId: jobs[0].id, text: 'Ну, нормально', section: 'char' });
const before = await hub.withState(() => ({ ...hub.chat('42') }));
assert(before.botMessageIds.length >= 2 && Object.keys(before.messageMemory).length >= 2, 'есть старые сообщения');

// Повторный /char Кира: удаляет старые сообщения из Telegram и ставит greeting start.
deleted.length = 0;
await hub.handleText('42', '/char Кира', 5003);
jobs = await drain();
const afterChar = await hub.withState(() => ({ ...hub.chat('42') }));
assert(deleted.length >= 3, '/char удалил старые сообщения Telegram: ' + deleted.length);
assert(!afterChar.history.length && !Object.keys(afterChar.messageMemory).length && !afterChar.botMessageIds.length, '/char очистил память воркера');
assert(jobs.length === 1 && jobs[0].kind === 'greeting' && jobs[0].start === true && jobs[0].character === 'Кира', '/char → greeting start');
await hub.submitResult({ jobId: jobs[0].id, text: '[28.12.26. 12:00, кафе]: выбери вариант', section: 'char' });

// /new: тоже удаляет старые сообщения и запускает greeting с начала.
deleted.length = 0;
await hub.handleText('42', '/new', 5004);
jobs = await drain();
const afterNew = await hub.withState(() => ({ ...hub.chat('42') }));
assert(deleted.length >= 2, '/new удалил старые сообщения Telegram: ' + deleted.length);
assert(!afterNew.history.length && !Object.keys(afterNew.messageMemory).length, '/new очистил память воркера');
assert(jobs.length === 1 && jobs[0].kind === 'greeting' && jobs[0].start === true && jobs[0].resetScope === 'all', '/new → greeting start');
await hub.submitResult({ jobId: jobs[0].id, text: '[28.12.26. 12:10, улица]: 1 / 2 / 3?', section: 'char' });

// /proactive НЕ должен удалять историю.
deleted.length = 0;
await hub.handleText('42', '/proactive', 5005);
jobs = await drain();
assert(deleted.length === 0 && jobs.length === 1 && jobs[0].kind === 'proactive' && !jobs[0].start, '/proactive сохраняет историю');

// Кнопка «С начала» присутствует в клавиатуре персонажа.
const lastState = await hub.withState(() => ({ ...hub.chat('42') }));
assert(JSON.stringify(lastState.buttonsRegistry).includes('/new'), 'кнопка /new в клавиатуре');

return { ok: true, deletedOnChar: 3, jobsChecked: 4 };
