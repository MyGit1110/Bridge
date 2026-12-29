// Тест: статус 🙈 (не видит игрока) + генератор событий / авто-симуляция по сценарию.
const code = await fs.readTextFile('src/worker/worker.js');
const mod = await import('data:text/javascript;base64,' + btoa(unescape(encodeURIComponent(code))));
const sent = [];
let nextId = 7000;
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
const state = () => hub.withState(() => ({ ...hub.chat('88') }));
const sync = async (jobId, text, statePatch) => hub.submitResult({ jobId, text, section: 'char', buttons: [], state: statePatch });

await hub.handleText('88', '/general', 1);
let jobs = await drain();
await sync(jobs[0].id, '👥 Общий чат', { generalParticipants: ['Кира', 'София'], generalActive: ['Кира', 'София'] });

// /genblind уходит мосту и сохраняется в состоянии воркера
await hub.handleText('88', '/genblind София', 2);
jobs = await drain();
assert(jobs.length === 1 && jobs[0].text === '/genblind София' && jobs[0].mode === 'general', 'команда /genblind уходит мосту');
await sync(jobs[0].id, '🙈 София не видит реплики игрока', {
  generalParticipants: ['Кира', 'София'], generalActive: ['Кира'], generalBlind: ['София'],
});
let s = await state();
assert(s.generalBlind.join(',') === 'София', 'статус 🙈 сохранён');
const kb = JSON.stringify(s.buttonsRegistry);
assert(kb.includes('/genstatus София'), 'кнопка статуса для Софии');
assert(kb.includes('/genstep'), 'кнопка генератора событий');
await hub.handleText('88', '/who', 3);
s = await state();
assert(s.lastResponse.includes('🙈') && s.lastResponse.includes('София'), '/who показывает 🙈');

// /genstep и авто-job genevent несут снимок статусов
await hub.handleText('88', '/genstep', 4);
jobs = await drain();
assert(jobs.length === 1 && jobs[0].general?.blind?.join(',') === 'София', 'job.general.blind в /genstep');
await sync(jobs[0].id, '⚡ Событие по сценарию');

await hub.handleText('88', '/genauto on 5', 5);
jobs = await drain();
await sync(jobs[0].id, '▶️ Авто-симуляция включена: раз в 5 мин', { generalAuto: true, generalAutoMinutes: 5, generalLastEventAt: Date.now() - 6 * 60 * 1000 });
const tick = await hub.tick();
assert(tick.triggered.some(t => t.chatId === '88' && t.kind === 'genevent'), 'tick запустил genevent');
jobs = await drain();
assert(jobs.length === 1 && jobs[0].kind === 'genevent' && jobs[0].mode === 'general', 'очередь получила genevent');
assert(!(await state()).history.some(h => String(h.text).includes('авто:')), 'служебный текст не попал в историю');
await sync(jobs[0].id, '⚡ Новое событие', { generalLastEventAt: Date.now() });
const tick2 = await hub.tick();
assert(!tick2.triggered.some(t => t.chatId === '88'), 'анти-спам: повторный tick не создаёт событие сразу');

return { ok: true, checks: 10 };
