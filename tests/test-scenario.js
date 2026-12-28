// Тест отдельного сценарного режима воркера: сценарий → участники → ответ / запуск / все ответят.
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
const st = () => hub.withState(() => ({ ...hub.chat('42') }));
const lastText = () => sent.filter(m => m.body.text).slice(-1)[0]?.body.text || '';
const buttons = () => {
  const m = sent.filter(x => x.body.reply_markup).slice(-1)[0];
  const kb = (typeof m.body.reply_markup === 'string' ? JSON.parse(m.body.reply_markup) : m.body.reply_markup).inline_keyboard.flat();
  return kb.map(b => b.callback_data);
};

// 1. Вход в сценарный режим → просит сценарий,起身 кнопка генератора
await hub.handleText('42', '/scenario', 1);
assert(lastText().includes('задайте сценарий'), 'не просит сценарий');
assert((await st()).mode === 'scenario' && (await st()).scenario.stage === 'scenario', 'стадия scenario');
let cmds = (await st()).buttonsRegistry;
assert(cmds.includes('/scenario auto'), 'нет кнопки придумать сценарий');

// 2. Генератор сценария ставит задачу scenario_generate
await hub.handleText('42', '/scenario auto', 2);
let job = await pollJob();
assert(job.kind === 'scenario_generate' && job.mode === 'scenario', 'задача генератора сценария');
await hub.submitResult({ jobId: job.id, text: 'Кира и София встречаются в кафе под дождём.', section: 'scenario' });
await hub.handleText('42', '/scenario Кира и София встречаются в кафе под дождём.', 3);
assert((await st()).scenario.stage === 'participants', 'переход к участникам');

// 3. Выбор существующих добавленных персонажей
await hub.handleText('42', '/scenadd Кира', 4);
await hub.handleText('42', '/scenadd София', 5);
let s = await st();
assert(s.scenario.participants.join(',') === 'Кира,София', 'участники не добавлены');
assert((await st()).buttonsRegistry.includes('/scenstart'), 'нет кнопки начать');

// 4. Старт → кнопки ответа, запуска сценария иmultiple
await hub.handleText('42', '/scenstart', 6);
assert((await st()).scenario.stage === 'running', 'не запущена стадия running');
cmds = (await st()).buttonsRegistry;
assert(cmds.includes('/scenreply') && cmds.includes('/scenrun') && cmds.includes('/scenmulti'), 'нет кнопок ответ/ран/мульти');

// 5. Ход сценария с подписью «🎬 Сценарий»
await hub.handleText('42', '/scenrun', 7);
job = await pollJob();
assert(job.kind === 'scenrun' && job.scenario.participants.length === 2, 'задача scenrun без снимка сценария');
await hub.submitResult({ jobId: job.id, text: 'Дверь кафе распахивается.', section: 'scenario', sender: 'Сценарий', senderLabel: '🎬 Сценарий' });
assert(lastText().includes('<b>🎬 Сценарий</b>: Дверь кафе'), 'нет подписи сценария в Telegram');

// 6. Ответ от имени актуального персонажа + ротация
await hub.handleText('42', '/scenreply', 8);
job = await pollJob();
assert(job.kind === 'scenreply' && job.character === 'Кира' && job.scenario.speaker === 'Кира', 'первый ответ не от Киры');
await hub.submitResult({ jobId: job.id, text: 'Ну привет.', section: 'scenario', sender: 'Кира', senderLabel: '🎭 Сценарий · Кира' });
assert(lastText().includes('<b>🎭 Сценарий · Кира</b>: Ну привет.'), 'нет имени Киры в ответе');
await hub.handleText('42', '/scenreply', 9);
job = await pollJob();
assert(job.character === 'София', 'не ротировался спикер на Софию');
await hub.submitResult({ jobId: job.id, text: 'Привет, я София.', section: 'scenario', sender: 'София', senderLabel: '🎭 Сценарий · София' });

// 7. Multiple reply и сброс
await hub.handleText('42', '/scenmulti', 10);
job = await pollJob();
assert(job.kind === 'scenmulti', 'не задача scenmulti');
await hub.submitResult({ jobId: job.id, text: '👥 Кира: раз\n\n👥 София: два', section: 'scenario' });
await hub.handleText('42', '/scenreset', 11);
assert((await st()).scenario.text === '' && (await st()).scenario.stage === 'scenario', 'не сбросился сценарий');

return { ok: true, sentCount: sent.length };
