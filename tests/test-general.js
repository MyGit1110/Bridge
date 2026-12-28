// Тест: /general — общий чат, переключение в личный чат, /new сбрасывает только общий контекст.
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
    if (method === 'editMessageText') return { ok: true, json: async () => ({ ok: true, result: { message_id: body.message_id } }) };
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
const state = () => hub.withState(() => ({ ...hub.chat('42') }));

// Вход в общий чат (команда уходит мосту, мост возвращает состояние состава)
await hub.handleText('42', '/general', 101);
let jobs = await drain();
assert(jobs.length === 1 && jobs[0].mode === 'general', '/general задача мосту');
await hub.submitResult({ jobId: jobs[0].id, text: '👥 Общий чат', section: 'char', state: { generalParticipants: ['Кира', 'София'], generalActive: ['Кира', 'София'] } });
let s = await state();
assert(s.mode === 'general' && s.generalParticipants.join(',') === 'Кира,София', '/general вход');
let buttons = (await state()).buttonsRegistry;
assert(JSON.stringify(buttons).includes('/general') && JSON.stringify(buttons).includes('/char'), 'кнопки общего чата');

// Состав участников
await hub.handleText('42', '/general Кира, София, Амина', 102);
jobs = await drain();
await hub.submitResult({ jobId: jobs[0].id, text: '👥 Состав обновлён', section: 'char', state: { generalParticipants: ['Кира', 'София', 'Амина'], generalActive: ['Кира', 'София'] } });
s = await state();
assert(s.mode === 'general' && s.generalParticipants.length === 3 && s.generalActive.length === 2, '/general состав + активные/пассивные');

// Свободное сообщение в общем чате → задача с mode:'general'
await hub.handleText('42', 'Привет всем!', 103);
jobs = await drain();
assert(jobs.length === 1 && jobs[0].mode === 'general' && jobs[0].kind === 'message', 'сообщение в общем чате');
const lastDeleted = sent.length;

// Переход в личный чат Киры НЕ удаляет сообщения общего чата из Telegram
await hub.handleText('42', '/char Кира', 104);
jobs = await drain();
s = await state();
assert(s.mode === 'character' && s.character === 'Кира' && s.generalParticipants.length === 3, '/char Кира из общего чата');
assert(jobs.length === 1 && jobs[0].kind === 'greeting' && jobs[0].start === true, 'личный чат начинается с приветствия');
assert(sent.slice(lastDeleted).every(m => m.method !== 'deleteMessage'), 'переход из общего чата не чистит Telegram');
await hub.submitResult({ jobId: jobs[0].id, text: 'Привет, это личный чат', section: 'char' });

// /new в общем чате → resetScope:'general', без приветствия, без удаления Telegram-сообщений
await hub.handleText('42', '/general', 105);
jobs = await drain();
await hub.submitResult({ jobId: jobs[0].id, text: '👥 Общий чат', section: 'char' });
await hub.handleText('42', '/new', 106);
jobs = await drain();
assert(jobs.length === 1 && jobs[0].mode === 'general' && jobs[0].kind === 'reset' && jobs[0].resetScope === 'general' && !jobs[0].start, '/new в общем чате');

// /proactive в общем чате работает
await hub.handleText('42', '/proactive', 107);
jobs = await drain();
assert(jobs.length === 1 && jobs[0].mode === 'general' && jobs[0].kind === 'proactive', '/proactive в общем чате');

return { ok: true, checks: 7 };
