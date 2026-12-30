// Тест воркера: /as, /scenwho, /scennext Имя, /scenreply Имя.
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
const lastText = () => sent.filter(m => m.body.text).slice(-1)[0]?.body.text || '';
const pollJob = async () => { const j = await hub.poll(50); assert(j, 'нет задачи'); return j; };
const chatId = '42';
await hub.handleText(chatId, '/scenario auto', 1);
let job = await pollJob();
await hub.submitResult({ jobId: job.id, text: 'Видно всем: Кира и София в отеле.\n\nПравила сценария: Ведущий зачитывает задания, без повторов.', section: 'scenario' });
await hub.handleText(chatId, '/scenario Кира и София в отеле', 11);
await hub.handleText(chatId, '/scenrules Ведущий зачитывает задания, без повторов', 12);
await hub.handleText(chatId, '/scenadd Кира', 2);
await hub.handleText(chatId, '/scenadd София', 3);
await hub.handleText(chatId, '/scenstart', 4);
await hub.handleText(chatId, '/as Кира Привет от имени', 5);
assert(lastText().includes('От имени') && lastText().includes('Привет от имени'), 'воркер /as не записал реплику: ' + lastText());
await hub.handleText(chatId, '/scenwho Кира', 6);
assert(lastText().includes('Следующим в сценарии ответит') && lastText().includes('Кира'), 'воркер /scenwho не选ал Киру: ' + lastText());
await hub.handleText(chatId, '/scennext София подойди к окну', 7);
job = await pollJob();
assert(job.kind === 'scennext' && job.forceSpeaker === 'София' && job.text.includes('подойди к окну'), 'воркер /scennext Имя не передал forceSpeaker: ' + JSON.stringify(job));
await hub.submitResult({ jobId: job.id, text: 'Окно приоткрылось', section: 'scenario', sender: 'София', senderLabel: '🎭 Сценарий · София' });
await hub.handleText(chatId, '/scenreply Кира', 8);
job = await pollJob();
assert(job.kind === 'scenreply' && job.forceSpeaker === 'Кира', 'воркер /scenreply Имя не передал forceSpeaker: ' + JSON.stringify(job));
await hub.submitResult({ jobId: job.id, text: 'Кира: у окна', section: 'scenario', sender: 'Кира', senderLabel: '🎭 Сценарий · Кира' });
globalThis.fetch = realFetch;
