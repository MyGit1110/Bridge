// Perchance-мост «Город» <-> Telegram Worker.
// Забирает очередь из Cloudflare Worker, генерирует ответ персонажа «Город»
// через ai-text-plugin и возвращает текст + раздел + кнопки.

import {
  BASE_GENERATOR_URL, SECTIONS, HELP_TEXT,
  deriveButtons, detectSection, normalizeCommand, commandArg,
} from '../shared/sections.js';

const LS_KEY = 'gorod-telegram-bridge-v1';
const $ = id => document.getElementById(id);

let cfg = {
  workerUrl: '', bridgeToken: '', connected: false,
  worlds: {}, feed: [], lastChatId: 'local',
};
try {
  const saved = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
  if (saved && typeof saved === 'object') cfg = { ...cfg, ...saved };
} catch (e) {}

let world = { locations: [], people: [], events: [] };
let lore = { locations: '', people: '', events: '' };
let pollAbort = null;
let loopActive = false;
let generating = false;
let stateTimer = null;
const pendingJobs = [];

function save() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(cfg)); } catch (e) {}
}

function setStatus(kind, text) {
  const el = $('statusBadgeEl');
  el.className = 'badge' + (kind ? ' ' + kind : '');
  el.querySelector('span').textContent = text;
}

function getWorld(chatId) {
  const id = String(chatId ?? cfg.lastChatId ?? 'local');
  cfg.lastChatId = id;
  if (!cfg.worlds[id]) {
    cfg.worlds[id] = {
      section: 'main', place: 'Улица', hour: 14, day: 1,
      openPlaces: world.locations.map(l => l.name),
      knownPeople: [], dialog: null, lastEvent: '', lastPerson: '',
      messages: [], summary: '', lastResponse: '',
    };
  }
  const st = cfg.worlds[id];
  if (!st.openPlaces || !st.openPlaces.length) st.openPlaces = world.locations.map(l => l.name);
  if (!st.messages) st.messages = [];
  return st;
}

function clock(st) {
  const h = ((Math.floor(st.hour) % 24) + 24) % 24;
  const part = h < 6 ? 'ночь' : h < 12 ? 'утро' : h < 18 ? 'день' : 'вечер';
  return `День ${st.day}, ${String(h).padStart(2, '0')}:00 (${part})`;
}

function findLocation(q) {
  const s = String(q || '').trim().toLowerCase();
  if (!s) return null;
  return world.locations.find(l => l.name.toLowerCase() === s)?.name
    || world.locations.find(l => l.name.toLowerCase().includes(s))?.name || null;
}

function findPerson(q) {
  const s = String(q || '').trim().toLowerCase();
  if (!s) return null;
  return world.people.find(p => p.name.toLowerCase() === s)
    || world.people.find(p => p.name.toLowerCase().includes(s)) || null;
}

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

// Детерминированные изменения мира до обращения к ИИ.
function applyCommand(st, text) {
  const cmd = normalizeCommand(text);
  const arg = commandArg(text);
  const notes = [];
  st.section = detectSection(text, '', st.section);

  switch (cmd) {
    case '/go':
    case '/loc':
    case '/invite': {
      const loc = findLocation(arg) || pick(world.locations).name;
      st.place = loc;
      if (!st.openPlaces.some(x => x.toLowerCase() === loc.toLowerCase())) st.openPlaces.push(loc);
      if (cmd === '/invite' && st.dialog) st.dialog.place = loc;
      notes.push(`Персонаж перешёл в «${loc}»`);
      break;
    }
    case '/open':
    case '/close': {
      const loc = findLocation(arg) || st.place;
      st.openPlaces = st.openPlaces.filter(x => x.toLowerCase() !== loc.toLowerCase());
      if (cmd === '/open') st.openPlaces.push(loc);
      notes.push(`«${loc}» теперь ${cmd === '/open' ? 'открыта' : 'закрыта'}`);
      break;
    }
    case '/time': {
      const a = arg.toLowerCase();
      if (/^day|день|сутк/.test(a)) { st.day += 1; notes.push('Прошли сутки'); }
      else if (/^(\+\d+|\d+)/.test(a)) {
        const n = Number(a.match(/^(\+\d+|\d+)/)[1]);
        if (a.startsWith('+')) { st.hour += n; notes.push(`Время сдвинуто на +${n} ч`); }
        else { st.hour = n; notes.push(`Часы выставлены на ${n}:00`); }
      } else { st.hour += 1; notes.push('Прошёл 1 час'); }
      while (st.hour >= 24) { st.hour -= 24; st.day += 1; }
      break;
    }
    case '/event':
    case '/afisha': {
      const ev = (arg && /^\d+$/.test(arg))
        ? world.events[Number(arg) - 1]
        : pick(world.events);
      if (ev) { st.lastEvent = ev; notes.push(`Из афиши выпало событие «${ev}»`); }
      break;
    }
    case '/newchar':
    case '/newchar2':
    case '/info': {
      const p = findPerson(arg) || (cmd.startsWith('/newchar') ? pick(world.people) : null);
      if (p) {
        st.lastPerson = p.name;
        if (cmd.startsWith('/newchar') && !st.knownPeople.includes(p.name)) st.knownPeople.push(p.name);
        notes.push(`Речь о персоне ${p.name} (${p.role || 'житель'}, ${p.trait || '—'})`);
      }
      break;
    }
    case '/dialog': {
      const names = arg.split(/[,;]|\s+и\s+/i).map(x => x.trim()).map(findPerson).filter(Boolean).map(p => p.name);
      const who = names.length ? names : [pick(world.people).name];
      st.dialog = { participants: who, place: st.place };
      for (const n of who) if (!st.knownPeople.includes(n)) st.knownPeople.push(n);
      notes.push(`Открыт диалог: ${who.join(', ')} в «${st.place}»`);
      break;
    }
    case '/join': {
      const p = findPerson(arg);
      if (!st.dialog) st.dialog = { participants: [], place: st.place };
      if (p && !st.dialog.participants.includes(p.name)) st.dialog.participants.push(p.name);
      notes.push(p ? `${p.name} присоединяется к диалогу` : 'К диалогу присоединяется новый участник');
      break;
    }
    case '/enddialog':
      notes.push(st.dialog ? `Диалог завершён (${st.dialog.participants.join(', ')})` : 'Диалог не был открыт');
      st.dialog = null;
      st.section = 'main';
      break;
    default: break;
  }
  return notes.join('; ');
}

// Статический префикс промта постоянный между ходами -> работает prefix cache.
function staticPrefix(st) {
  const state = st.summary ? `[Ранее в истории:\n${st.summary}]\n\n` : '';
  return `Ты — «Город», живой Narrator и вершитель городской песочницы из генератора ${BASE_GENERATOR_URL}.
Отвечай на русском, от первого лица или в живой прозе от имени Города, atmospheric, конкретно, не скатывайся в общие фразы.
Учитывай время суток, место, открытость локаций, характер жителей и предыдущие ходы. Не выдумывай новых локаций и персонажей без необходимости.
Не переписывай сообщение игрока, не добавляй заголовки «Город:» и служебные пометки. Длина ответа — 2–5 предложений, иногда короткий диалог.
Если игрок дал команду (/map, /go, /event, /time, /people, /dialog и т.п.), обыграй её результат в повествовании, не показывая сырую команду.
Заканчивай ответ так, чтобы у игрока был повод выбрать следующую кнопку или действие.

<ЛОКАЦИИ ГОРОДА>
${lore.locations}
</ЛОКАЦИИ ГОРОДА>

<ЖИТЕЛИ (БИБЛИОТЕКА)>
${lore.people}
</ЖИТЕЛИ (БИБЛИОТЕКА)>

<АФИША СОБЫТИЙ>
${lore.events}
</АФИША СОБЫТИЙ>

<ИСТОРИЯ>
${state}${st.messages.join('\n\n')}
</ИСТОРИЯ>`;
}

function buildInstruction(st, userText, notes) {
  const state = `<СОСТОЯНИЕ>
Время: ${clock(st)}
Место: ${st.place}
Открытые локации: ${st.openPlaces.length} из ${world.locations.length}
В сцене: ${st.knownPeople.length ? st.knownPeople.join(', ') : 'никто дополнительно не введён'}
Диалог: ${st.dialog ? st.dialog.participants.join(', ') + ' @ ' + (st.dialog.place || st.place) : 'не открыт'}
Последнее событие: ${st.lastEvent || 'нет'}
</СОСТОЯНИЕ>

ХОД ИГРОКА: ${userText}
${notes ? 'СЛУЖЕБНЫЙ РЕЗУЛЬТАТ КОМАНДЫ (обыграй в ответе): ' + notes + '\n' : ''}
Ответ Города:`;
  return staticPrefix(st) + '\n' + state;
}

function trimHistory(st, maxChars = 22000) {
  while (st.messages.length > 8 && st.messages.join('\n\n').length > maxChars) {
    st.messages.splice(0, 2);
  }
}

async function waitForAiPlugin() {
  for (let i = 0; i < 40; i++) {
    if (window.root?.generateText) return window.root.generateText;
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error('ai-text-plugin ещё не загрузился');
}

function localReply(st, userText, notes) {
  const clean = String(userText || '').replace(/[<>&]/g, '').slice(0, 160);
  if (notes) return `🏙️ ${clock(st)} · ${st.place}.\n${notes}. Город реагирует на происходящее: тени на стенах меняются, кто-то из прохожих оборачивается. Чем займёмся дальше?`;
  return `🏙️ ${st.place} · ${clock(st)}.\n«${clean}» — Город прислушивается и отвечает: впереди уже видны перемены, и от вашего выбора зависит, кто окажется рядом.`;
}

async function generateReply(st, userText, notes) {
  try {
    const generateText = await waitForAiPlugin();
    const meta = generateText({ getMetaObject: true });
    const budget = Math.min(meta.idealMaxContextTokens || 6000, 6800);
    let instruction = buildInstruction(st, userText, notes);
    while (meta.countTokens(instruction) > budget && st.messages.length > 2) {
      st.messages.splice(0, 2);
      instruction = buildInstruction(st, userText, notes);
    }
    const result = await generateText({
      instruction,
      stopSequences: ['\nИгрок:', '\nПользователь:', '\nХод игрока:'],
    });
    const text = String(result?.text ?? result ?? '').trim().replace(/^Город:\s*/i, '');
    if (text) return text;
  } catch (e) {
    console.warn('AI generation failed, using local reply:', e);
  }
  return localReply(st, userText, notes);
}

function addFeed(entry) {
  cfg.feed.push({ ...entry, ts: Date.now() });
  if (cfg.feed.length > 60) cfg.feed = cfg.feed.slice(-60);
  save();
  renderFeed();
}

function renderFeed() {
  const el = $('feedEl');
  el.replaceChildren();
  if (!cfg.feed.length) {
    const d = document.createElement('div');
    d.className = 'msg sys';
    d.textContent = 'Здесь появятся сообщения из Telegram и локальные тесты. Подключите воркер выше, чтобы принимать реальные сообщения.';
    el.append(d);
    return;
  }
  for (const item of cfg.feed) {
    const d = document.createElement('div');
    d.className = 'msg ' + (item.kind || '');
    const meta = document.createElement('div');
    meta.className = 'meta';
    const tag = document.createElement('span');
    tag.textContent = item.tag || '';
    meta.append(tag);
    if (item.section) {
      const sec = document.createElement('span');
      sec.textContent = 'раздел: ' + (SECTIONS[item.section]?.title || item.section);
      meta.append(sec);
    }
    d.append(meta);
    const body = document.createElement('div');
    body.textContent = item.text;
    d.append(body);
    if (item.buttons?.length) {
      const kb = document.createElement('div');
      kb.className = 'kb';
      for (const b of item.buttons) {
        const s = document.createElement('span');
        s.textContent = b.label + '  ·  ' + b.cmd;
        kb.append(s);
      }
      d.append(kb);
    }
    el.append(d);
  }
  el.scrollTop = el.scrollHeight;
}

function renderState() {
  const st = getWorld(cfg.lastChatId);
  $('sectionEl').textContent = SECTIONS[st.section]?.title || st.section;
  $('timeEl').textContent = clock(st);
  $('placeEl').textContent = st.place;
  $('dialogEl').textContent = st.dialog ? `${st.dialog.participants.join(', ')} @ ${st.dialog.place || st.place}` : 'не открыт';
  $('worldEl').textContent = `${world.locations.length} локаций · ${world.people.length} жителей · ${world.events.length} событий`;
  const chips = $('sectionChipsEl');
  chips.replaceChildren();
  for (const [key, sec] of Object.entries(SECTIONS)) {
    const b = document.createElement('button');
    b.textContent = sec.title;
    b.onclick = () => testMessage('/section ' + key);
    chips.append(b);
  }
  renderKeyboardPreview();
}

function renderKeyboardPreview(buttons) {
  const el = $('keyboardPreviewEl');
  el.replaceChildren();
  const st = getWorld(cfg.lastChatId);
  const list = buttons || deriveButtons({
    section: st.section, text: st.lastResponse || '',
    state: { locations: st.openPlaces, people: st.knownPeople, place: st.place },
  });
  for (const b of list) {
    const s = document.createElement('span');
    s.title = b.cmd;
    s.textContent = b.label;
    el.append(s);
  }
}

async function processJob(job, { isTest = false, tag = 'Telegram' } = {}) {
  if (generating) {
    pendingJobs.push({ job, options: { isTest, tag } });
    return;
  }
  generating = true;
  $('loadingEl').classList.add('show');
  try {
    const st = getWorld(job.chatId);
    const userText = String(job.text || '').trim();
    addFeed({ kind: 'user', tag: `${tag} · ${job.chatId}`, text: userText });

    const notes = applyCommand(st, userText);
    if (normalizeCommand(userText) === '/help' || normalizeCommand(userText) === '/start') {
      st.section = 'main';
      st.lastResponse = HELP_TEXT.replace(/<[^>]+>/g, '');
    } else {
      st.lastResponse = await generateReply(st, userText, notes);
    }

    st.messages.push(`Игрок: ${userText}`, `Город: ${st.lastResponse}`);
    trimHistory(st);
    st.section = detectSection(userText, st.lastResponse, st.section);
    save();

    const buttons = deriveButtons({
      section: st.section, text: st.lastResponse,
      state: { locations: st.openPlaces, people: st.knownPeople, place: st.place },
    });
    addFeed({ kind: '', tag: 'Город', text: st.lastResponse, section: st.section, buttons });

    if (!isTest && cfg.connected && cfg.workerUrl && cfg.bridgeToken && job.id) {
      const res = await fetch(cfg.workerUrl.replace(/\/$/, '') + '/api/result', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + cfg.bridgeToken },
        body: JSON.stringify({
          jobId: job.id,
          text: st.lastResponse,
          section: st.section,
          buttons,
          state: {
            place: st.place, hour: st.hour, day: st.day,
            openPlaces: st.openPlaces, knownPeople: st.knownPeople, dialog: st.dialog,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) console.warn('Result delivery failed:', data);
    }
    renderState();
    renderKeyboardPreview(buttons);
  } finally {
    generating = false;
    $('loadingEl').classList.remove('show');
    if (pendingJobs.length) {
      const next = pendingJobs.shift();
      setTimeout(() => processJob(next.job, next.options), 0);
    }
  }
}

async function testMessage(text) {
  if (!text?.trim()) return;
  await processJob({ chatId: 'local', text: text.trim() }, { isTest: true, tag: 'Локальный тест' });
}

function stopPolling() {
  loopActive = false;
  if (pollAbort) { pollAbort.abort(); pollAbort = null; }
  if (stateTimer) { clearInterval(stateTimer); stateTimer = null; }
}

function startPolling() {
  stopPolling();
  if (!cfg.connected || !cfg.workerUrl || !cfg.bridgeToken) return;
  loopActive = true;
  pollAbort = new AbortController();
  setStatus('busy', 'ожидание сообщений…');

  (async () => {
    while (loopActive && cfg.connected) {
      try {
        const res = await fetch(cfg.workerUrl.replace(/\/$/, '') + '/api/poll', {
          headers: { authorization: 'Bearer ' + cfg.bridgeToken },
          signal: pollAbort.signal,
        });
        if (res.status === 401 || res.status === 403) {
          throw new Error('неверный Bridge token');
        }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        setStatus('ok', 'подключено');
        if (data.job) await processJob(data.job, { tag: 'Telegram' });
      } catch (e) {
        if (!loopActive || !cfg.connected) break;
        if (e.name === 'AbortError') break;
        setStatus('err', 'ошибка: ' + e.message);
        $('queueEl').textContent = 'нет связи с воркером';
        await new Promise(r => setTimeout(r, 4000));
      }
    }
  })();

  const refreshStatus = async () => {
    try {
      const res = await fetch(cfg.workerUrl.replace(/\/$/, '') + '/api/state', {
        headers: { authorization: 'Bearer ' + cfg.bridgeToken },
      });
      const data = await res.json();
      if (data.ok) {
        $('queueEl').textContent = `в очереди: ${data.queueLength} · чатов: ${data.chatCount} · ${data.bridgeConnected ? 'мост активен' : 'мост недавно отключался'}`;
      }
    } catch (e) {}
  };
  refreshStatus();
  stateTimer = setInterval(refreshStatus, 12000);
}

async function connect() {
  const url = $('workerUrlInput').value.trim().replace(/\/$/, '');
  const token = $('bridgeTokenInput').value.trim();
  if (!url || !token) { setStatus('err', 'укажите Worker URL и Bridge token'); return; }
  cfg.workerUrl = url;
  cfg.bridgeToken = token;
  save();
  $('connectBtn').disabled = true;
  setStatus('busy', 'проверка…');
  try {
    const res = await fetch(url + '/api/state', { headers: { authorization: 'Bearer ' + token } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || 'HTTP ' + res.status);
    cfg.connected = true;
    save();
    startPolling();
    addFeed({ kind: 'sys', tag: 'Система', text: `Мост подключён к ${url}. Ожидание сообщений из Telegram…` });
  } catch (e) {
    cfg.connected = false;
    save();
    setStatus('err', 'не подключено: ' + e.message);
  } finally {
    $('connectBtn').disabled = false;
  }
}

function disconnect() {
  cfg.connected = false;
  save();
  stopPolling();
  setStatus('', 'не подключено');
  $('queueEl').textContent = '—';
}

async function init() {
  $('workerUrlInput').value = cfg.workerUrl || '';
  $('bridgeTokenInput').value = cfg.bridgeToken || '';
  $('connectBtn').onclick = connect;
  $('disconnectBtn').onclick = disconnect;
  $('testSendBtn').onclick = () => {
    const v = $('testInput').value.trim();
    if (!v) return;
    $('testInput').value = '';
    testMessage(v);
  };
  $('testInput').addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('testSendBtn').click(); }
  });

  try {
    world = await (await fetch('src/world/world.json')).json();
  } catch (e) {
    console.error('world.json load failed', e);
    setStatus('err', 'не загрузился мир');
  }
  lore.locations = world.locations.map(l => `- ${l.name}: ${String(l.info || '').replace(/\s+/g, ' ').slice(0, 85)}`).join('\n');
  lore.people = 'Все имена: ' + world.people.map(p => p.name).join(', ') + '\n'
    + 'Подробно (первые 30):\n'
    + world.people.slice(0, 30).map(p => `- ${p.name} — ${p.role || 'житель'}${p.trait ? '; ' + p.trait : ''}`).join('\n')
    + '\nПолные карточки всех жителей доступны по команде /info <имя>.';
  lore.events = world.events.map((e, i) => `${i + 1}. ${e}`).join('\n');

  renderFeed();
  renderState();
  if (cfg.connected && cfg.workerUrl && cfg.bridgeToken) startPolling();
  else setStatus('', 'не подключено');
}

init();
