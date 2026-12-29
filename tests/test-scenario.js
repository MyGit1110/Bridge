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
assert(lastText().includes('два шага') || lastText().includes('шаг 1'), 'не просит сценарий в два шага');
assert((await st()).mode === 'scenario' && (await st()).scenario.stage === 'scenario', 'стадия scenario');
let cmds = (await st()).buttonsRegistry;
assert(cmds.includes('/scenario auto'), 'нет кнопки придумать сценарий');

// 2. Генератор сценария ставит задачу scenario_generate
await hub.handleText('42', '/scenario auto', 2);
let job = await pollJob();
assert(job.kind === 'scenario_generate' && job.mode === 'scenario', 'задача генератора сценария');
await hub.submitResult({ jobId: job.id, text: 'Видно всем: Кира и София встречаются в кафе под дождём.\n\nПравила сценария: Ведущий определяет кто что с кем когда и как.', section: 'scenario' });
await hub.handleText('42', '/scenario Кира и София встречаются в кафе под дождём.', 3);
assert((await st()).scenario.stage === 'rules', 'после шага 1 ждём шаг 2 (правила)');
await hub.handleText('42', '/scenrules Ведущий определяет кто что с кем когда и как.', 31);
assert((await st()).scenario.stage === 'participants', 'переход к участникам после правил');
assert((await st()).scenario.rules.includes('Ведущий'), 'правила сохранены');
// Текст правил/сценария не превращается в участников
await hub.handleText('42', '/scenadd выбор вслух, да или нет, до четырёх пар, B в комнаты, номер четыре, номер один, ты, вещь за вещью', 32);
assert((await st()).scenario.participants.length === 0, 'фразы из правил не стали участниками');
assert(lastText().includes('Похоже на текст'), 'есть предупреждение о мусоре');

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
assert(cmds.includes('/scennext') && cmds.includes('/scenreply') && cmds.includes('/scenrun') && cmds.includes('/scenmulti'), 'нет кнопок далее/ответ/ран/мульти');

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
await hub.submitResult({ jobId: job.id, text: 'Кира: Ну привет.', section: 'scenario', sender: 'Кира', senderLabel: '🎭 Сценарий · Кира', state: { scenario: { active: ['Кира', 'София'], activeIdx: 1, stage: 'running', participants: ['Кира', 'София'] } } });
assert(lastText().includes('<b>🎭 Сценарий · Кира</b>') && lastText().includes('Кира: Ну привет.'), 'нет имени Киры в ответе');
await hub.handleText('42', '/scenreply', 9);
job = await pollJob();
assert(job.character === 'София', 'не ротировался спикер на Софию');
await hub.submitResult({ jobId: job.id, text: 'София: Привет, я София.', section: 'scenario', sender: 'София', senderLabel: '🎭 Сценарий · София', state: { scenario: { active: ['Кира', 'София'], activeIdx: 0, stage: 'running', participants: ['Кира', 'София'] } } });

// 7. «Далее» = ход сцены + ответ следующего активного участника
await hub.handleText('42', '/scennext', 10);
job = await pollJob();
assert(job.kind === 'scennext' && job.character === 'Кира', 'scennext не даёт ход Кире');
await hub.submitResult({ jobId: job.id, text: '🎬 Сценарий\nВ кафе погас свет.\n\nКира: Подожди секунду.', section: 'scenario', sender: 'Кира', senderLabel: '⏭ Далее · Кира', state: { scenario: { active: ['Кира', 'София'], activeIdx: 1, stage: 'running', participants: ['Кира', 'София'] } } });

// 8. Строгий активный чат / сводка / multiple / сброс
await hub.handleText('42', '/scenstatus София', 11);
assert((await st()).scenario.active.join(',') === 'Кира', 'София не убрана из активного чата');
await hub.handleText('42', '/scenreply', 12);
job = await pollJob();
assert(job.character === 'Кира', 'неактивный участник не должен отвечать');
await hub.submitResult({ jobId: job.id, text: 'Кира: Я одна тут.', section: 'scenario', sender: 'Кира', state: { scenario: { active: ['Кира'], activeIdx: 0, stage: 'running', participants: ['Кира', 'София'] } } });
await hub.handleText('42', '/scenstatus София', 13);
assert((await st()).scenario.active.join(',') === 'Кира,София', 'София не возвращена в активный чат');
await hub.handleText('42', '/scensummary', 14);
job = await pollJob();
assert(job.kind === 'scensummary', 'нет задачи сводки');
await hub.submitResult({ jobId: job.id, text: '🌫 Что происходит вокруг\nВ кафе погас свет, на улице дождь.', section: 'scenario' });
await hub.handleText('42', '/scenmulti', 15);
job = await pollJob();
assert(job.kind === 'scenmulti', 'не задача scenmulti');
await hub.submitResult({ jobId: job.id, text: '👥 Кира: раз\n\n👥 София: два', section: 'scenario' });
await hub.handleText('42', '/scenreset', 16);
assert((await st()).scenario.text === '' && (await st()).scenario.stage === 'scenario', 'не сбросился сценарий');

return { ok: true, sentCount: sent.length };
