// Perchance-мост «Город» <-> Telegram Worker.
// Забирает очередь из Cloudflare Worker, выполняет команды «Города» точно по миру
// и генерирует живое повествование через ai-text-plugin; возвращает текст, раздел и кнопки.

import {
  BASE_GENERATOR_URL, SECTIONS,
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
const characterCards = {};
let pollAbort = null;
let loopActive = false;
let generating = false;
let stateTimer = null;
const pendingJobs = [];

function save() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(cfg)); } catch (e) {}
}

// superFetch обходит CORS, если воркер развёрнут без CORS-заголовков.
async function apiFetch(url, opts = {}) {
  const fn = window.root?.superFetch || window.fetch;
  return fn(url, opts);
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

// История разделена по собеседнику: Город, Кира и София не смешивают память.
function getHistory(st, mode = 'city', character = '') {
  if (mode === 'character') {
    if (!st.charMessages) st.charMessages = {};
    const key = String(character || 'generic');
    if (!st.charMessages[key]) st.charMessages[key] = [];
    return st.charMessages[key];
  }
  if (!st.messages) st.messages = [];
  return st.messages;
}

async function getCharacter(name) {
  const key = String(name || 'Кира');
  if (!characterCards[key]) {
    const file = /кира/i.test(key) ? 'kira' : 'sofia';
    characterCards[key] = await (await fetch(`src/characters/${file}.json`)).json();
  }
  return characterCards[key];
}

function clock(st) {
  const h = ((Math.floor(st.hour) % 24) + 24) % 24;
  const part = h < 6 ? 'ночь' : h < 12 ? 'утро' : h < 18 ? 'день' : 'вечер';
  return `День ${st.day}, ${String(h).padStart(2, '0')}:00 (${part})`;
}

function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
function mentions(text, name) {
  if (!name) return false;
  return new RegExp(`(?<![\\p{L}])${escapeRe(name)}(?![\\p{L}])`, 'iu').test(String(text || ''));
}
function findLocation(q) {
  const s = String(q || '').trim().toLowerCase();
  if (!s) return null;
  return world.locations.find(l => l.name.toLowerCase() === s)
    || world.locations.find(l => l.name.toLowerCase().includes(s)) || null;
}
function findPerson(q) {
  const s = String(q || '').trim().toLowerCase();
  if (!s) return null;
  return world.people.find(p => p.name.toLowerCase() === s)
    || world.people.find(p => p.name.toLowerCase().includes(s)) || null;
}
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

// Точные изменения мира до ответа. Возвращает контекст для ответа.
function applyCommand(st, text) {
  const cmd = normalizeCommand(text);
  const arg = commandArg(text);
  const ctx = { cmd, arg, notes: [], loc: null, person: null, event: null };
  st.section = detectSection(text, '', st.section);

  switch (cmd) {
    case '/go':
    case '/loc':
    case '/invite': {
      ctx.loc = findLocation(arg) || (cmd === '/go' || cmd === '/loc' ? pick(world.locations) : findLocation(st.place));
      if (ctx.loc) {
        st.place = ctx.loc.name;
        if (!st.openPlaces.some(x => x.toLowerCase() === ctx.loc.name.toLowerCase())) st.openPlaces.push(ctx.loc.name);
        if (cmd === '/invite' && st.dialog) st.dialog.place = st.place;
        ctx.notes.push(`Точное место: «${ctx.loc.name}». ${ctx.loc.info || ''}`);
      }
      break;
    }
    case '/open':
    case '/close': {
      ctx.loc = findLocation(arg) || findLocation(st.place);
      if (ctx.loc) {
        st.openPlaces = st.openPlaces.filter(x => x.toLowerCase() !== ctx.loc.name.toLowerCase());
        if (cmd === '/open') st.openPlaces.push(ctx.loc.name);
        ctx.notes.push(`«${ctx.loc.name}» теперь ${cmd === '/open' ? 'открыта' : 'закрыта'}`);
      }
      break;
    }
    case '/time': {
      const a = arg.toLowerCase();
      if (/^day|день|сутк/.test(a)) { st.day += 1; ctx.notes.push('Прошли полные сутки'); }
      else if (/^(\+\d+|\d+)/.test(a)) {
        const n = Number(a.match(/^(\+\d+|\d+)/)[1]);
        if (a.startsWith('+')) { st.hour += n; ctx.notes.push(`Время сдвинуто на +${n} ч`); }
        else { st.hour = n; ctx.notes.push(`Часы выставлены на ${n}:00`); }
      } else { st.hour += 1; ctx.notes.push('Прошёл 1 час'); }
      while (st.hour >= 24) { st.hour -= 24; st.day += 1; }
      break;
    }
    case '/event':
    case '/afisha': {
      ctx.event = (arg && /^\d+$/.test(arg))
        ? world.events[Number(arg) - 1]
        : pick(world.events);
      if (ctx.event) {
        st.lastEvent = ctx.event;
        ctx.notes.push(`Афиша анонсировала событие «${ctx.event}»; игрок остаётся в «${st.place}», не переноси его без команды перехода`);
      }
      break;
    }
    case '/newchar':
    case '/newchar2':
    case '/info': {
      ctx.person = findPerson(arg) || (cmd.startsWith('/newchar') ? pick(world.people) : null);
      if (ctx.person) {
        st.lastPerson = ctx.person.name;
        if (cmd.startsWith('/newchar') && !st.knownPeople.includes(ctx.person.name)) st.knownPeople.push(ctx.person.name);
        ctx.notes.push(`Персона: ${ctx.person.name} (${ctx.person.role || 'житель'}, ${ctx.person.trait || '—'})`);
      }
      break;
    }
    case '/dialog': {
      const names = arg.split(/[,;]|\s+и\s+/i).map(x => x.trim()).map(findPerson).filter(Boolean).map(p => p.name);
      const who = names.length ? names : [pick(world.people).name];
      st.dialog = { participants: who, place: st.place };
      for (const n of who) if (!st.knownPeople.includes(n)) st.knownPeople.push(n);
      ctx.notes.push(`Диалог в «${st.place}»: ${who.join(', ')}`);
      break;
    }
    case '/join': {
      ctx.person = findPerson(arg);
      if (!st.dialog) st.dialog = { participants: [], place: st.place };
      if (ctx.person && !st.dialog.participants.includes(ctx.person.name)) st.dialog.participants.push(ctx.person.name);
      ctx.notes.push(ctx.person ? `${ctx.person.name} присоединяется к диалогу` : 'К диалогу присоединяется новый участник');
      break;
    }
    case '/enddialog':
      ctx.notes.push(st.dialog ? `Диалог завершён: ${st.dialog.participants.join(', ') || 'участники'}` : 'Диалог не был открыт');
      st.dialog = null;
      st.section = 'main';
      break;
    case '/name':
      st.playerName = String(arg || '').slice(0, 40);
      ctx.notes.push(`Имя игрока: ${st.playerName || 'сброшено'}`);
      break;
    default: break;
  }
  ctx.notes = ctx.notes.join('; ');
  return ctx;
}

// Статический префикс не меняется между ходами -> работает prefix cache ИИ.
function staticPrefix(st, history) {
  const hist = st.summary ? `[Ранее: ${st.summary}]\n\n` : '';
  return `Ты — «Город», рассказчик живой городской песочницы. Пиши от третьего лица в настоящем времени, по-русски, конкретно и сдержанно: 2–3 предложения о том, что реально происходит в указанном месте в указанное время суток.
Опирайся ТОЛЬКО на состояние, описание места, афишу и персонажей из этого промта и на ход игрока.
Не выдумывай новые локации, имена, события и факты о персонажах; не меняй время и место сам; не пиши «Город:», команды и служебные заголовки; не задавай шаблонных вопросов вроде «Что дальше?» или «Что ищешь?».
Если в СЛУЖЕБНОМ РЕЗУЛЬТАТЕ дано точное название места, события или персоны — используй его дословно.

<ЛОКАЦИИ>
${lore.locations}
</ЛОКАЦИИ>

<ЖИТЕЛИ>
${lore.people}
</ЖИТЕЛИ>

<АФИША>
${lore.events}
</АФИША>

<ИСТОРИЯ>
${hist}${history.join('\n\n')}
</ИСТОРИЯ>`;
}

function stateBlock(st, userText, ctx, extra = '') {
  return `<СОСТОЯНИЕ>
Время: ${clock(st)}
Место: ${st.place}${st.placeInfo ? ' — ' + st.placeInfo : ''}
Открыто локаций: ${st.openPlaces.length} из ${world.locations.length}
В сцене: ${st.knownPeople.length ? st.knownPeople.join(', ') : 'никто дополнительно не введён'}
Диалог: ${st.dialog ? st.dialog.participants.join(', ') + ' @ ' + (st.dialog.place || st.place) : 'не открыт'}
Последнее событие: ${st.lastEvent || 'нет'}
</СОСТОЯНИЕ>
${extra}
ХОД ИГРОКА: ${userText}
${ctx?.notes ? 'СЛУЖЕБНЫЙ РЕЗУЛЬТАТ КОМАНДЫ (не показывай дословно, обыграй точно): ' + ctx.notes + '\n' : ''}`;
}

function trimHistory(history, maxChars = 16000) {
  if (history.length > 32) history.splice(0, history.length - 32);
  while (history.length > 8 && history.join('\n\n').length > maxChars) {
    history.splice(0, 2);
  }
}

// Команды не должны оседать в памяти диалога: оставляем только текущий ход
// и чистое повествование, без строк вида «Игрок: /map» и без /команд в тексте.
const INLINE_CMD_RE = /\/[a-zA-Zа-яА-ЯёЁ0-9_]+/g;
function cleanMemoryText(text) {
  return String(text || '')
    .split('\n')
    .filter(l => !/^\s*\//.test(l))
    .map(l => l.replace(INLINE_CMD_RE, '').replace(/[ \t]{2,}/g, ' ').trim())
    .filter(Boolean)
    .join(' ')
    .slice(0, 600);
}
function cleanHistory(messages) {
  const out = [];
  for (const line of messages || []) {
    const m = line.match(/^(Игрок|Город):\s*([\s\S]*)$/);
    if (!m) continue;
    if (m[1] === 'Игрок' && /^\//.test(m[2].trim())) continue;
    const clean = cleanMemoryText(m[2]);
    if (clean) out.push(`${m[1]}: ${clean}`);
  }
  return out.slice(-32);
}

async function waitForAiPlugin() {
  for (let i = 0; i < 40; i++) {
    if (window.root?.generateText) return window.root.generateText;
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error('ai-text-plugin ещё не загрузился');
}

async function narrate(st, userText, ctx, { short = false } = {}) {
  try {
    const generateText = await waitForAiPlugin();
    const meta = generateText({ getMetaObject: true });
    const budget = Math.min(meta.idealMaxContextTokens || 6000, 6800);
    const history = getHistory(st, 'city');
    const relevant = world.people.filter(p => mentions(userText, p.name) || mentions(ctx?.notes, p.name)).slice(0, 3);
    const extra = relevant.length
      ? '<ПЕРСОНЫ В ХОДЕ>\n' + relevant.map(p => `- ${p.name} — ${p.role || 'житель'}; ${p.trait || ''}; встречи: ${p.meet || ''}`).join('\n') + '\n</ПЕРСОНЫ В ХОДЕ>\n'
      : '';
    const build = () => staticPrefix(st, history) + '\n' + stateBlock(st, userText, ctx, extra)
      + (short ? 'Ответ Города (одно-два коротких предложения, без вопросов):' : 'Ответ Города (2–3 предложения):');
    let instruction = build();
    while (meta.countTokens(instruction) > budget && history.length > 2) {
      history.splice(0, 2);
      instruction = build();
    }
    const result = await generateText({
      instruction,
      stopSequences: ['\nИгрок:', '\nПользователь:', '\nХод игрока:'],
    });
    return String(result?.text ?? result ?? '').trim().replace(/^Город:\s*/i, '');
  } catch (e) {
    console.warn('AI generation failed, using local text:', e);
    return '';
  }
}

// Точные ответы на информационные команды (без галлюцинаций ИИ).
function commandTextRaw(st, ctx) {
  const { cmd, arg } = ctx;
  const locs = world.locations.map(l => l.name);
  const closed = locs.filter(n => !st.openPlaces.some(o => o.toLowerCase() === n.toLowerCase()));

  switch (cmd) {
    case '/map':
      return `🗺️ <b>Карта города</b> · ${clock(st)}\n📍 Вы: <b>${st.place}</b>\n🟢 Открыто: ${locs.length - closed.length} · 🔴 Закрыто: ${closed.length}\n\nЛокации: ${locs.join(', ')}${closed.length ? '\n\nЗакрыты: ' + closed.join(', ') : ''}\n\n/go &lt;место&gt; — перейти, /where — где вы сейчас.`;
    case '/where': {
      const l = findLocation(st.place);
      return `📍 Вы в «<b>${st.place}</b>» · ${clock(st)}\n${l ? l.info : 'Обычное место города.'}`;
    }
    case '/here': {
      const place = st.place.toLowerCase();
      let here = world.people.filter(p => (p.meet || '').toLowerCase().includes(place));
      if (!here.length) {
        const key = place.split(/\s+/)[0];
        here = world.people.filter(p => (p.meet || '').toLowerCase().includes(key));
      }
      const names = here.slice(0, 14).map(p => `${p.name} (${p.role || 'житель'})`);
      const dlg = st.dialog && st.dialog.place === st.place ? `\n💬 Сейчас идёт диалог: ${st.dialog.participants.join(', ')}.` : '';
      return `👥 <b>«${st.place}» · ${clock(st)}</b>\n${names.length ? names.join('\n') : 'Из библиотеки жителей здесь пока никто не отмечен — только прохожие.'}${dlg}\n\n/dialog &lt;имя&gt; — открыть диалог.`;
    }
    case '/people': {
      let list = arg ? world.people.filter(p => p.name.toLowerCase().includes(arg.toLowerCase())) : world.people;
      const shown = list.slice(0, 22).map(p => `• ${p.name} — ${p.role || 'житель'}`).join('\n');
      return `👥 <b>Жители города</b>: ${world.people.length}${arg ? ` (найдено: ${list.length})` : ''}\n${shown || 'Никого не найдено.'}\n\n/info &lt;имя&gt; — карточка, /newchar &lt;имя&gt; — ввести в сцену.`;
    }
    case '/info': {
      const p = ctx.person;
      if (!p) return `Не нашёл «${arg}» в библиотеке людей. Попробуйте /people ${arg || ''}`.trim();
      return `👤 <b>${p.name}</b>\nРоль: ${p.role || 'житель'}\nХарактер: ${p.trait || '—'}\nВстречи: ${p.meet || 'по городу'}\n\n/dialog ${p.name} — открыть диалог, /newchar ${p.name} — добавить в сцену.`;
    }
    case '/open':
    case '/close':
      return `${cmd === '/open' ? '🟢 Открыто' : '🔴 Закрыто'}: <b>${ctx.loc?.name || st.place}</b>. ${clock(st)}`;
    case '/time':
      return `🕒 <b>${clock(st)}</b>\nМесто: ${st.place}. ${ctx.notes || 'Время идёт своим чередом.'}\n/time +1 — сдвинуть ещё на час, /map — карта.`;
    case '/afisha':
      return `🎲 <b>Афиша города</b> (${world.events.length}):\n` + world.events.map((e, i) => `${i + 1}. ${e}`).join('\n') + '\n\n/event [номер] — запустить событие.';
    case '/event':
      return `🎲 <b>Анонс из афиши: «${ctx.event || 'случайное'}»</b>\nСейчас: ${st.place} · ${clock(st)}`;
    case '/dialog':
      return `💬 <b>Диалог открыт</b> в «${st.place}»: ${st.dialog?.participants.join(', ') || '—'}\nПишите реплики свободным текстом. /join &lt;имя&gt;, /invite &lt;место&gt;, /enddialog.`;
    case '/join':
      return `💬 ${ctx.person?.name || 'Новый участник'} присоединился к диалогу в «${st.dialog?.place || st.place}».`;
    case '/enddialog':
      return `🏁 Диалог завершён. ${clock(st)} · ${st.place}`;
    case '/mem':
    case '/summary':
      return `💾 <b>Память города</b> · ${clock(st)}\nМесто: ${st.place}\nВ сцене: ${st.knownPeople.length ? st.knownPeople.join(', ') : 'никто не введён'}\nДиалог: ${st.dialog ? st.dialog.participants.join(', ') : 'нет'}\nПоследнее событие: ${st.lastEvent || 'нет'}\nХодов в истории: ${Math.floor(getHistory(st, 'city').length / 2)}`;
    case '/savemem':
      return '💾 Состояние сессии сохранено. Полная JSON-память «город» и кнопка «💾 память» — в базовом генераторе: ' + BASE_GENERATOR_URL;
    case '/lore':
      return `📚 Лорбук: ${world.locations.length} локаций, ${world.people.length} жителей, ${world.events.length} событий.\nБазовый генератор: ${BASE_GENERATOR_URL}`;
    case '/name':
      return `🏷️ Имя игрока: ${st.playerName || 'не задано'}.`;
    case '/catalog':
    case '/model':
    case '/image':
    case '/face':
    case '/imagesex':
      return `Эта функция доступна в базовом генераторе: ${BASE_GENERATOR_URL}`;
    case '/scen':
      return `📜 ${arg || 'Ход сценария не указан.'}`;
    default:
      return '';
  }
}

// Убираем строки с /подсказками: они дублируют кнопки и засоряют память.
function commandText(st, ctx) {
  return commandTextRaw(st, ctx)
    .replace(/<\/?b>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .split('\n')
    .filter(l => !/\/[a-zA-Zа-яА-ЯёЁ0-9_]+/.test(l))
    .join('\n')
    .trim();
}

const NARRATIVE_COMMANDS = new Set(['/go', '/loc', '/invite', '/event', '/story', '/scen', '/ai', '/sys', '/user', '/newchar', '/newchar2', '/dialog']);

// Ответ выбранного персонажа (Кира / София) по его оригинальной карточке из ai-character-chat.
async function buildCharacterResponse(st, userText, job) {
  const card = await getCharacter(job.character || st.character || 'Кира');
  const history = getHistory(st, 'character', card.name);
  const isProactive = job.kind === 'proactive';
  let reply = '';
  try {
    const generateText = await waitForAiPlugin();
    const meta = generateText({ getMetaObject: true });
    const build = () => [
      card.persona,
      card.reminder ? `<НАПОМИНАНИЕ>\n${card.reminder}\n</НАПОМИНАНИЕ>` : '',
      `<ИСТОРИЯ ПЕРЕПИСКИ>\n${history.join('\n\n')}\n</ИСТОРИЯ ПЕРЕПИСКИ>`,
      `<КОНТЕКСТ>\nВремя: ${clock(st)} · Место: ${st.place}\n</КОНТЕКСТ>`,
      isProactive
        ? `ЗАДАЧА: напиши первой в образе ${card.name}, коротко и живо, без ответа на воображаемое сообщение, с учётом времени и места.`
        : `СООБЩЕНИЕ ИГРОКА: ${userText}\nОтвет ${card.name}:`,
    ].filter(Boolean).join('\n\n');
    let instruction = build();
    const budget = Math.min(meta.idealMaxContextTokens || 6000, 6800);
    while (meta.countTokens(instruction) > budget && history.length > 2) {
      history.splice(0, 2);
      instruction = build();
    }
    const result = await generateText({ instruction, stopSequences: ['\nИгрок:', '\nПользователь:'] });
    reply = String(result?.text ?? result ?? '').trim().replace(new RegExp('^' + escapeRe(card.name) + ':\\s*', 'i'), '');
  } catch (e) {
    console.warn('Character generation failed:', e);
  }
  if (!reply) reply = card.name === 'Кира'
    ? 'бля, связь подсекла… ну давай, пиши ещё раз, я тут 😏'
    : 'Прости, мысль рассыпалась. Давай с начала — ты был на чём-то интересном?';
  if (!isProactive) {
    const cleanUser = cleanMemoryText(userText);
    if (cleanUser) history.push('Игрок: ' + cleanUser);
  }
  const cleanReply = cleanMemoryText(reply);
  if (cleanReply) history.push(`${card.name}: ${cleanReply}`);
  if (history.length > 20) history.splice(0, history.length - 20);
  return { text: reply, card, history };
}

async function buildResponse(st, userText, ctx) {
  const cmd = ctx.cmd;
  // Воркер экранирует HTML для Telegram, поэтому командам отдаём чистый текст.
  const exactRaw = commandText(st, ctx);
  const exact = exactRaw ? exactRaw.replace(/<\/?b>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>') : '';

  // Информационные команды: точный ответ, без ИИ-фантазий.
  if (exact && !NARRATIVE_COMMANDS.has(cmd)) {
    return { text: exact, memoryText: '' };
  }
  // /scen — дословно, без ИИ.
  if (cmd === '/scen') return { text: exact, memoryText: '' };

  // Сюжетные команды и свободный текст: точный заголовок/факт + короткое повествование.
  const narration = await narrate(st, userText, ctx, {
    short: NARRATIVE_COMMANDS.has(cmd) || !!exact,
  });
  const fallback = exact || `🏙️ ${st.place} · ${clock(st)}. «${String(userText).replace(/[<>&]/g, '').slice(0, 140)}» — город продолжает жить.`;
  return narration
    ? { text: exact ? exact + '\n\n' + narration : narration, memoryText: narration }
    : { text: fallback, memoryText: '' };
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
  $('modeEl').textContent = st.mode === 'character' ? `💬 ${st.character || 'персонаж'}` : '🏙️ Город';
  $('sectionEl').textContent = SECTIONS[st.section]?.title || st.section;
  $('timeEl').textContent = clock(st);
  $('placeEl').textContent = st.place;
  $('dialogEl').textContent = st.dialog ? `${st.dialog.participants.join(', ')} @ ${st.dialog.place || st.place}` : 'не открыт';
  $('worldEl').textContent = `${world.locations.length} локаций · ${world.people.length} жителей · ${world.events.length} событий`;
  const chips = $('sectionChipsEl');
  chips.replaceChildren();
  for (const [label, cmd] of [['🏙️ Город', '/city'], ['💬 Кира', '/char Кира'], ['💬 София', '/char София']]) {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = () => testMessage(cmd);
    chips.append(b);
  }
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
  const list = buttons || (st.mode === 'character'
    ? deriveButtons({ section: 'char', mode: 'character', text: st.lastResponse || '' })
    : deriveButtons({
      section: st.section, text: st.lastResponse || '',
      state: { locations: st.openPlaces, people: st.knownPeople, place: st.place },
    }));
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
    const mode = job.mode || 'city';
    st.mode = mode;
    if (job.character) st.character = job.character;
    addFeed({ kind: 'user', tag: `${tag === 'Telegram' ? (mode === 'character' ? (job.character || 'Персонаж') : 'Telegram') : tag} · ${job.chatId}`, text: userText });

    let buttons, replyTag;
    if (mode === 'character') {
      const resp = await buildCharacterResponse(st, userText, job);
      st.character = resp.card.name;
      st.lastResponse = resp.text;
      st.section = 'char';
      buttons = deriveButtons({
        section: 'char', mode: 'character', text: st.lastResponse,
        extraButtons: (resp.card.quick || []).map(([label, cmd]) => ({ label, cmd })),
      });
      replyTag = resp.card.name;
    } else {
      const ctx = applyCommand(st, userText);
      const placeObj = findLocation(st.place);
      st.placeInfo = placeObj ? String(placeObj.info || '').replace(/\s+/g, ' ').slice(0, 200) : '';
      const resp = await buildResponse(st, userText, ctx);
      st.lastResponse = resp.text.replace(/<[^>]+>/g, '');
      const history = getHistory(st, 'city');
      const isCommand = !!normalizeCommand(userText);
      if (!isCommand) {
        const cleanUser = cleanMemoryText(userText);
        if (cleanUser) history.push('Игрок: ' + cleanUser);
      }
      if (resp.memoryText) {
        const cleanCity = cleanMemoryText(resp.memoryText);
        if (cleanCity) history.push('Город: ' + cleanCity);
      }
      st.messages = cleanHistory(history);
      trimHistory(st.messages);
      st.section = detectSection(userText, st.lastResponse, st.section, 'city');
      buttons = deriveButtons({
        section: st.section, text: st.lastResponse,
        state: { locations: st.openPlaces, people: st.knownPeople, place: st.place },
      });
      replyTag = 'Город';
    }
    save();

    addFeed({ kind: '', tag: replyTag, text: st.lastResponse, section: st.section, buttons });

    if (!isTest && cfg.connected && cfg.workerUrl && cfg.bridgeToken && job.id) {
      const res = await apiFetch(cfg.workerUrl.replace(/\/$/, '') + '/api/result', {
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
  const sel = $('testModeSelect')?.value || 'city';
  const [mode, character] = sel.split(':');
  const chatId = mode === 'character' ? `local:${character}` : 'local';
  await processJob({ chatId, text: text.trim(), mode, character, kind: 'message' }, { isTest: true, tag: 'Локальный тест' });
}

let tickTimer = null;
function stopPolling() {
  loopActive = false;
  if (pollAbort) { pollAbort.abort(); pollAbort = null; }
  if (stateTimer) { clearInterval(stateTimer); stateTimer = null; }
  if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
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
        const res = await apiFetch(cfg.workerUrl.replace(/\/$/, '') + '/api/poll?wait=8', {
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
      const res = await apiFetch(cfg.workerUrl.replace(/\/$/, '') + '/api/state', {
        headers: { authorization: 'Bearer ' + cfg.bridgeToken },
      });
      const data = await res.json();
      if (data.ok) {
        $('queueEl').textContent = `в очереди: ${data.queueLength} · в работе: ${data.inflight} · чатов: ${data.chatCount}`;
      }
    } catch (e) {}
  };
  refreshStatus();
  stateTimer = setInterval(refreshStatus, 12000);
  // Гарантированный 5-минутный триггер даже если тариф Cloudflare ограничивает Cron.
  tickTimer = setInterval(async () => {
    try {
      await apiFetch(cfg.workerUrl.replace(/\/$/, '') + '/api/tick', {
        method: 'POST', headers: { authorization: 'Bearer ' + cfg.bridgeToken },
      });
    } catch (e) {}
  }, 5 * 60 * 1000);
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
  let res;
  try {
    res = await apiFetch(url + '/api/state', { headers: { authorization: 'Bearer ' + token } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || 'HTTP ' + res.status);
    cfg.connected = true;
    save();
    startPolling();
    addFeed({ kind: 'sys', tag: 'Система', text: `Мост подключён к ${url}. Ожидание сообщений из Telegram…` });
  } catch (e) {
    cfg.connected = false;
    save();
    setStatus('err', res?.status === 401 ? 'неверный Bridge token (401)' : 'не подключено: ' + e.message);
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
  lore.locations = world.locations.map(l => `- ${l.name}: ${String(l.info || '').replace(/\s+/g, ' ').slice(0, 70)}`).join('\n');
  lore.people = world.people.slice(0, 45).map(p => `- ${p.name} — ${p.role || 'житель'}${p.trait ? '; ' + p.trait : ''}`).join('\n')
    + `\n(в библиотеке ${world.people.length} жителей; полный список — /people, карточка — /info <имя>)`;
  lore.events = world.events.map((e, i) => `${i + 1}. ${e}`).join('\n');

  // Очищаем накопленные команды из памяти прежних версий моста.
  for (const st of Object.values(cfg.worlds)) {
    st.messages = cleanHistory(st.messages || []);
    if (st.charMessages) for (const key of Object.keys(st.charMessages)) st.charMessages[key] = cleanHistory(st.charMessages[key] || []);
  }
  save();

  renderFeed();
  renderState();
  if (cfg.connected && cfg.workerUrl && cfg.bridgeToken) startPolling();
  else setStatus('', 'не подключено');
}

init();
