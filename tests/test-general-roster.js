// Тест: общий чат — состав, активные/пассивные, кнопки, синхронизация состояния.
const code = await fs.readTextFile('src/worker/worker.js');
const mod = await import('data:text/javascript;base64,' + btoa(unescape(encodeURIComponent(code))));
const sent = [];
let nextId = 2000;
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
const state = () => hub.withState(() => ({ ...hub.chat('77') }));
const sync = async (jobId, text, participants, active) => hub.submitResult({
  jobId, text, section: 'char',
  state: { generalParticipants: participants, generalActive: active },
});

// Вход в общий чат
await hub.handleText('77', '/general', 1);
let jobs = await drain();
assert(jobs.length === 1 && jobs[0].text === '/general', 'вход в общий чат');
assert(jobs[0].general && jobs[0].general.participants.length === 2, 'снимок состава в задаче');

// Добавление участника
await hub.handleText('77', '/genadd Амина Котова', 2);
jobs = await drain();
assert(jobs.length === 1 && jobs[0].mode === 'general' && jobs[0].text === '/genadd Амина Котова', 'команда /genadd уходит мосту');
await sync(jobs[0].id, '➕ Добавлено: Амина Котова', ['Кира', 'София', 'Амина Котова'], ['Кира', 'София', 'Амина Котова']);
let s = await state();
assert(s.generalParticipants.length === 3 && s.generalActive.length === 3, 'состав и активные синхронизированы');

// Пассивный участник
await hub.handleText('77', '/genpassive София', 3);
jobs = await drain();
await sync(jobs[0].id, '👀 Пассивные: София', ['Кира', 'София', 'Амина Котова'], ['Кира', 'Амина Котова']);
s = await state();
assert(s.generalActive.join(',') === 'Кира,Амина Котова', 'пассивная София');
const kb = JSON.stringify(s.buttonsRegistry);
assert(kb.includes('/genstatus Кира') && kb.includes('/genstatus София') && kb.includes('/genstep'), 'кнопки статусов и событий');
assert(kb.includes('/general'), 'кнопка участников');

// /who показывает статусы
await hub.handleText('77', '/who', 4);
s = await state();
assert(s.lastResponse.includes('Активные') && s.lastResponse.includes('Пассивные'), '/who показывает активных и пассивных');

// Возврат в активные и удаление
await hub.handleText('77', '/genactive София', 5);
jobs = await drain();
await sync(jobs[0].id, '🗣 Активные: София', ['Кира', 'София', 'Амина Котова'], ['Кира', 'София', 'Амина Котова']);
s = await state();
assert(s.generalActive.length === 3, 'возврат в активные');
await hub.handleText('77', '/genremove Амина Котова', 6);
jobs = await drain();
await sync(jobs[0].id, '➖ Убрано', ['Кира', 'София'], ['Кира', 'София']);
s = await state();
assert(s.generalParticipants.length === 2 && s.generalActive.length === 2, 'удаление участника');

return { ok: true, checks: 9 };
