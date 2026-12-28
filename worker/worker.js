// ============================================================================
// Город + Кира + София — Telegram <-> Perchance (единый файл воркера)
// Деплой: wrangler.toml рядом; секреты: BOT_TOKEN, WEBHOOK_SECRET,
// BRIDGE_TOKEN, ADMIN_TOKEN. Всё в одном JS-файле, без внешних импортов.
// ============================================================================

const TG_API = 'https://api.telegram.org/bot';
const BRIDGE_OFFLINE_MS = 90_000;
const MAX_TEXT = 4000;
const BASE_GENERATOR_URL = 'https://perchance.org/8q91f25mcn';
const DEFAULT_BRIDGE_GENERATOR = 'jc6mqkf21q';

const SECTIONS = {
  main: {
    title: '🏙️ Главное меню',
    quick: [
      { label: '🏙️ Город', cmd: '/city' },
      { label: '💬 Кира', cmd: '/char Кира' },
      { label: '💬 София', cmd: '/char София' },
      { label: '🗺️ Карта', cmd: '/map' },
      { label: '👥 Люди', cmd: '/people' },
      { label: '🎲 Событие', cmd: '/event' },
      { label: '🕒 Время', cmd: '/time' },
      { label: '❓ Команды', cmd: '/help' },
    ],
  },
  char: {
    title: '💬 Персонаж',
    quick: [
      { label: '⏭️ Ход перса', cmd: '/proactive' },
      { label: '👤 Сменить перса', cmd: '/char' },
      { label: '🏙️ К Городу', cmd: '/city' },
    ],
  },
  map: {
    title: '🗺️ Карта города',
    quick: [
      { label: '📍 Где я', cmd: '/where' },
      { label: '👥 Кто здесь', cmd: '/here' },
      { label: '🎲 Событие', cmd: '/event' },
      { label: '🕒 Время', cmd: '/time' },
      { label: '🏙️ К Городу', cmd: '/city' },
      { label: '⬅️ Меню', cmd: '/menu' },
    ],
  },
  people: {
    title: '👥 Жители города',
    quick: [
      { label: '📋 Список', cmd: '/people' },
      { label: '➕ Новый персонаж', cmd: '/newchar' },
      { label: '💬 Открыть диалог', cmd: '/dialog' },
      { label: '🗺️ Карта', cmd: '/map' },
      { label: '⬅️ Меню', cmd: '/menu' },
    ],
  },
  dialog: {
    title: '💬 Диалог',
    quick: [
      { label: '➕ Присоединиться', cmd: '/join' },
      { label: '📍 Сменить место', cmd: '/invite' },
      { label: '🏁 Завершить', cmd: '/enddialog' },
      { label: '🗺️ Карта', cmd: '/map' },
      { label: '⬅️ Меню', cmd: '/menu' },
    ],
  },
  event: {
    title: '🎲 События города',
    quick: [
      { label: '🎲 Ещё событие', cmd: '/event' },
      { label: '📖 Сюжет', cmd: '/story' },
      { label: '🕒 Время +1', cmd: '/time +1' },
      { label: '🗺️ Карта', cmd: '/map' },
      { label: '⬅️ Меню', cmd: '/menu' },
    ],
  },
  time: {
    title: '🕒 Время города',
    quick: [
      { label: '⏩ +1 час', cmd: '/time +1' },
      { label: '⏩ +3 часа', cmd: '/time +3' },
      { label: '🌅 Утро', cmd: '/time 8' },
      { label: '🌇 Вечер', cmd: '/time 19' },
      { label: '🌙 Ночь', cmd: '/time 23' },
      { label: '🗺️ Карта', cmd: '/map' },
      { label: '⬅️ Меню', cmd: '/menu' },
    ],
  },
  story: {
    title: '📖 Режиссёр сюжета',
    quick: [
      { label: '📖 Дальше', cmd: '/story' },
      { label: '🎲 Событие', cmd: '/event' },
      { label: '💾 Память', cmd: '/mem' },
      { label: '⬅️ Меню', cmd: '/menu' },
    ],
  },
  memory: {
    title: '💾 Память города',
    quick: [
      { label: '📝 Сводка', cmd: '/summary' },
      { label: '💾 Сохранить', cmd: '/savemem' },
      { label: '📚 Лор', cmd: '/lore' },
      { label: '⬅️ Меню', cmd: '/menu' },
    ],
  },
};

const HELP_TEXT = [
  '🏙️ <b>Город · Кира · София</b>',
  '',
  '<b>Выбор собеседника:</b>',
  '🏙️ /city — вернуться к «Городу»',
  '💬 /char Кира — переписка с Кирой',
  '💬 /char София — переписка с Софией',
  '👤 /char — показать выбор персонажей',
  '⏭️ /proactive — ход персонажа прямо сейчас',
  '🤖 /auto on | off — автозаход раз в 5 минут (по умолчанию вкл.)',
  '❓ /who — кто сейчас на связи',
  '',
  '<b>Разделы «Города»:</b>',
  '🗺️ /map, /go &lt;место&gt;, /where, /here',
  '👥 /people, /info &lt;имя&gt;, /newchar [Имя | роль | характер] — создать нового жителя',
  '💬 /dialog, /join, /invite, /enddialog',
  '🕒 /time [+N | час | day] · 🎲 /event [номер] · 📖 /story',
  '💾 /mem, /savemem, /summary, /lore · 🔄 /menu',
  '',
  '<b>Фото и промты:</b>',
  '🖼️ /image &lt;описание&gt; — фото через «18 image generator 💋 🔥» в этот чат',
  '🔍 /prompt — промт последнего ответа (кнопка «🔍 Промт» есть на каждом ответе)',
  '🗑️ /del [N] — удалить последнее (или N последних) сообщение бота и свою команду; кнопки «🗑» и «🗑 Моё» — под каждым ответом',
  '🆕 /new [all] — начать диалог с начала: удалить старые сообщения из Telegram, очистить историю, лор и сводки; /lore [текст|clear] — лор чата',
  '🔄 /refreshchar — подтянуть актуальную карточку из gz; /loadchar <share-ссылка> — загрузить любого персонажа',
  '📅 /view — Кира: суммаризация переписки в скрытый лор',
  '⚡ /initiative, /resetproactive, /proactiveinfo — PROACTIVE ENGINE Софии',
  '',
  'В режиме персонажа любой свободный текст — реплика ему.',
].join('\n');

const COMMAND_SECTION = {
  '/city': 'main', '/char': 'char', '/who': 'char', '/auto': 'char', '/proactive': 'char',
  '/image': 'char', '/photo': 'char', '/img': 'char', '/prompt': 'char', '/view': 'char',
  '/initiative': 'char', '/resetproactive': 'char', '/proactiveinfo': 'char',
  '/new': 'char', '/newchat': 'char', '/reset': 'char', '/lore': 'char',
  '/refreshchar': 'char', '/reloadchar': 'char', '/loadchar': 'char',
  '/start': 'main', '/help': 'main', '/menu': 'main', '/section': 'main',
  '/map': 'map', '/go': 'map', '/where': 'map', '/here': 'map', '/open': 'map', '/close': 'map', '/loc': 'map',
  '/people': 'people', '/newchar': 'people', '/newchar2': 'people', '/info': 'people', '/catalog': 'people',
  '/dialog': 'dialog', '/say': 'dialog', '/join': 'dialog', '/invite': 'dialog', '/enddialog': 'dialog',
  '/event': 'event', '/afisha': 'event', '/time': 'time',
  '/story': 'story', '/scen': 'story',
  '/mem': 'memory', '/savemem': 'memory', '/summary': 'memory', '/lore': 'memory',
};
const CHAR_CONTROL_COMMANDS = new Set(['/city', '/char', '/who', '/auto', '/proactive', '/start', '/help', '/menu', '/section']);
const CHARACTERS = {
  'кира': 'Кира',
  'софия': 'София',
  '18 image generator 💋 🔥': '18 image generator 💋 🔥',
  '18 image generator': '18 image generator 💋 🔥',
  'image generator': '18 image generator 💋 🔥',
  'генератор': '18 image generator 💋 🔥',
  'img': '18 image generator 💋 🔥',
  'image': '18 image generator 💋 🔥',
};
const IMAGE_COMMANDS = new Set(['/image', '/photo', '/img', '/фото', '/картинка']);
const CHAR_CONTROL_COMMANDS_EXTRA = new Set(['/prompt', '/view', '/initiative', '/resetproactive', '/proactiveinfo', '/new', '/newchat', '/reset', '/lore', '/refreshchar', '/reloadchar', '/loadchar']);
const MINI_LOCATIONS = ['Общежитие','Кампус','Университет','Библиотека','Школа','Бар','Кафе','Кино','Музей','Клуб','Рынок','Парк','Набережная','Пляж','Вокзал','Больница','Отель','Улица','Дом','Двор','Дача','Подвал','Крыша дома','Стадион','Ресторан','Магазин','Офис','Храм','Торговый центр','Актовый зал'];
const MINI_PEOPLE = ['Катя Римова','Амина Котова','Алина Соколова','Софья Громова','Артём Власов','Максим Орлов','Егор Лебедев','Полина Крылова','Дарья Миронова','Илья Морозов','Марина Волкова','Ксения Павлова','Кира','София'];
const MINI_EVENTS = ['Пьянка на пляже','Ночная велопрогулка','Шашлыки на пустыре','Караоке в подвале','День рождения в баре','Киносеанс на ангаре','Вечеринка на заброшке','День студента'];

function normalizeCommand(text) {
  const m = String(text || '').trim().match(/^\/([a-zA-Zа-яА-ЯёЁ0-9_]+)(?:\s|$)/);
  return m ? '/' + m[1].toLowerCase() : '';
}
function commandArg(text) {
  return String(text || '').trim().replace(/^\/[a-zA-Zа-яА-ЯёЁ0-9_]+\s*/, '').trim();
}
function escHtml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function cleanMemoryText(s) {
  return String(s ?? '')
    .split('\n')
    .filter(l => !/^\s*\//.test(l))
    .map(l => l.replace(/\/[\p{L}\d_]+/gu, '').replace(/[ \t]{2,}/g, ' ').trim())
    .filter(Boolean)
    .join(' ')
    .slice(0, 600);
}
function safeText(s, isHtml = false) {
  let out = String(s ?? '').trim();
  if (!isHtml) out = escHtml(out);
  if (out.length > MAX_TEXT) out = out.slice(0, MAX_TEXT - 1) + '…';
  return out || '…';
}
function corsHeaders(req) {
  const origin = req.headers.get('origin');
  const allowOrigin = origin && /^https:\/\/([a-z0-9-]+\.)?perchance\.org$/i.test(origin) ? origin : '*';
  return {
    'access-control-allow-origin': allowOrigin,
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type, authorization, x-bridge-token, x-telegram-bot-api-secret-token',
    'access-control-max-age': '86400',
    vary: 'Origin',
  };
}
function jsonResponse(req, data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...corsHeaders(req), ...extra } });
}
function withCors(req, res) {
  const h = new Headers(res.headers);
  for (const [k, v] of Object.entries(corsHeaders(req))) h.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}
function bearer(req) {
  const h = req.headers.get('authorization') || '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : (req.headers.get('x-bridge-token') || '').trim();
}
function checkToken(req, expected) {
  return !!expected && bearer(req) === expected;
}
async function tg(token, method, body = {}) {
  if (!token) return { ok: false, description: 'BOT_TOKEN not set' };
  try {
    const res = await fetch(TG_API + token + '/' + method, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(12000),
    });
    const data = await res.json();
    if (!data.ok) console.error('Telegram', method, data.description || data);
    return data;
  } catch (e) {
    console.error('Telegram', method, String(e));
    return { ok: false, description: String(e) };
  }
}
// Отправка сгенерированного фото через multipart (без публичного хостинга файла).
async function tgPhoto(token, chatId, photoBase64, { caption = '', replyMarkup = null } = {}) {
  if (!token) return { ok: false, description: 'BOT_TOKEN not set' };
  try {
    const bin = atob(String(photoBase64 || ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const fd = new FormData();
    fd.append('chat_id', chatId);
    fd.append('photo', new Blob([bytes], { type: 'image/jpeg' }), 'photo.jpg');
    if (caption) {
      fd.append('caption', safeText(caption, false));
      fd.append('parse_mode', 'HTML');
    }
    if (replyMarkup) fd.append('reply_markup', JSON.stringify(replyMarkup));
    const res = await fetch(TG_API + token + '/sendPhoto', { method: 'POST', body: fd, signal: AbortSignal.timeout(20000) });
    const data = await res.json();
    if (!data.ok) console.error('Telegram sendPhoto', data.description || data);
    return data;
  } catch (e) {
    console.error('Telegram sendPhoto', String(e));
    return { ok: false, description: String(e) };
  }
}

const KEYWORD_SECTIONS = [
  ['event', /событ\w*|афиш\w*|происшеств\w*|мероприят\w*|вечеринк\w*|фестивал\w*|бросок/iu],
  ['time', /(?<![\p{L}])(время|времени|час|часа|часов|утро|утром|день|днём|вечер|вечером|ночь|ночью|полночь|завтра)(?![\p{L}])|продвинуть|перевести\s+часы/iu],
  ['map', /карт|локац|перейт|переход|место|адрес|закрыт|открыт|войти|выйти|находиться|где\s+я|куда/i],
  ['dialog', /диалог|поговор|разговор|сказать|ответить|реплик|бесед/i],
  ['people', /люд|персон|жител|кто\s+есть|список|новый\s+герой/i],
  ['story', /сюжет|дальше|продолж|режиссёр|что\s+дальше/i],
  ['memory', /памят|сохран|сводк|итог|лорбук|запомни/i],
];
function detectSection(commandText, responseText = '', currentSection = 'main', mode = 'city') {
  if (mode === 'character') return 'char';
  const cmd = normalizeCommand(commandText);
  if (cmd === '/section') {
    const s = commandArg(commandText).toLowerCase();
    return SECTIONS[s] ? s : 'main';
  }
  if (COMMAND_SECTION[cmd]) return COMMAND_SECTION[cmd];
  const userText = commandArg(commandText) || String(commandText || '');
  for (const [section, re] of KEYWORD_SECTIONS) if (re.test(userText)) return section;
  for (const [section, re] of KEYWORD_SECTIONS) {
    if (section === 'time') continue;
    if (re.test(String(responseText || ''))) return section;
  }
  return SECTIONS[currentSection] && currentSection !== 'char' ? currentSection : 'main';
}
function escapeRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function mentions(text, name) {
  return !!name && new RegExp(`(?<![\\p{L}])${escapeRe(name)}(?![\\p{L}])`, 'iu').test(String(text || ''));
}
function dedupeButtons(buttons) {
  const seen = new Set(); const out = [];
  for (const b of buttons) {
    if (!b?.label || !b?.cmd) continue;
    const key = String(b.cmd).trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ label: String(b.label).slice(0, 58), cmd: String(b.cmd).slice(0, 180) });
  }
  return out;
}
function deriveButtons({ section = 'main', text = '', state = {}, extraButtons = [], mode = 'city', character = '' } = {}) {
  if (mode === 'character') {
    const buttons = [
      ...(extraButtons || []).slice(0, 5),
      { label: '🖼️ Фото', cmd: '/image ' + (commandArg(text).slice(0, 60) || 'селфи') },
      { label: '⏭️ Ход перса', cmd: '/proactive' },
      { label: '🆕 С начала', cmd: '/new' },
      { label: '👤 Сменить перса', cmd: '/char' },
      { label: '🏙️ К Городу', cmd: '/city' },
    ];
    if (/[?？]/.test(String(text || ''))) buttons.push({ label: '✅ Да', cmd: 'Да' }, { label: '❌ Нет', cmd: 'Нет' });
    buttons.push({ label: '🔄 Меню', cmd: '/menu' });
    return dedupeButtons(buttons).slice(0, 10);
  }
  const sec = SECTIONS[section] ? section : 'main';
  const response = String(text || '');
  const prioritised = []; const stateButtons = [];
  const baseQuick = [...(SECTIONS[sec].quick || [])];
  const locations = Array.isArray(state.locations) ? state.locations : [];
  const people = Array.isArray(state.people) ? state.people : [];
  const curPlace = String(state.place || '').toLowerCase();
  if (sec === 'map') {
    for (const loc of locations.slice(0, 6)) stateButtons.push({ label: (loc.toLowerCase() === curPlace ? '📍 ' : '🏛️ ') + loc, cmd: '/go ' + loc });
  }
  if (sec === 'people' || sec === 'dialog') {
    for (const p of people.slice(0, 6)) stateButtons.push({ label: '👤 ' + p, cmd: sec === 'dialog' ? '/dialog ' + p : '/info ' + p });
  }
  for (const loc of locations) if (mentions(response, loc)) prioritised.push({ label: '➡️ ' + loc, cmd: '/go ' + loc });
  for (const p of people) if (mentions(response, p)) prioritised.push({ label: '💬 ' + p, cmd: '/dialog ' + p });
  const mentioned = [...response.matchAll(/\/[a-zA-Zа-яА-ЯёЁ0-9_]+/g)].map(m => m[0])
    .filter(c => Object.prototype.hasOwnProperty.call(COMMAND_SECTION, c.toLowerCase())
      && !['/city', '/char', '/who', '/auto', '/proactive'].includes(c.toLowerCase())).slice(0, 2);
  for (const c of mentioned) prioritised.push({ label: '▶️ ' + c, cmd: c });
  if (/[?？]/.test(response)) prioritised.push({ label: '✅ Да', cmd: 'Да' }, { label: '❌ Нет', cmd: 'Нет' }, { label: '➡️ Продолжай', cmd: 'Продолжай' });
  const buttons = [...prioritised.slice(0, 4), ...baseQuick.slice(0, sec === 'main' ? 8 : 4), ...extraButtons, ...stateButtons];
  if (sec !== 'main' && !buttons.some(b => b.cmd === '/menu')) buttons.push({ label: '🔄 Меню', cmd: '/menu' });
  return dedupeButtons(buttons).slice(0, 10);
}
function telegramKeyboard(flatButtons, chatState) {
  const items = flatButtons.slice(0, 10);
  const registry = []; const rows = [];
  for (let i = 0; i < items.length; i += 2) {
    const row = [];
    for (const b of items.slice(i, i + 2)) {
      const idx = registry.length;
      registry.push(b.cmd);
      row.push({ text: b.label, callback_data: 'b:' + idx });
    }
    rows.push(row);
  }
  if (chatState) chatState.buttonsRegistry = registry;
  return { inline_keyboard: rows };
}
function withDeleteRow(keyboard, userMessageId = null) {
  const row = [{ text: '🗑 Удалить', callback_data: 'd:self' }];
  if (userMessageId) row.push({ text: '🗑 Моё', callback_data: 'du:' + userMessageId });
  return { inline_keyboard: [...(keyboard?.inline_keyboard || []), row] };
}
function trackBotMessage(st, messageId) {
  if (!messageId) return;
  if (!Array.isArray(st.botMessageIds)) st.botMessageIds = [];
  st.botMessageIds.push(Number(messageId));
  if (st.botMessageIds.length > 60) st.botMessageIds = st.botMessageIds.slice(-60);
  st.lastBotMessageId = Number(messageId);
}
function trackUserMessage(st, messageId) {
  if (!messageId) return;
  const id = Number(messageId);
  st.lastUserMessageId = id;
  if (!Array.isArray(st.recentUserMessageIds)) st.recentUserMessageIds = [];
  st.recentUserMessageIds.push(id);
  if (st.recentUserMessageIds.length > 20) st.recentUserMessageIds = st.recentUserMessageIds.slice(-20);
}
function trackMessageMemory(st, messageId, info) {
  if (!messageId) return;
  if (!st.messageMemory) st.messageMemory = {};
  st.messageMemory[Number(messageId)] = {
    messageId: Number(messageId),
    userText: cleanMemoryText(info.userText || ''),
    replyText: cleanMemoryText(info.replyText || ''),
    mode: info.mode || st.mode,
    character: info.character || st.character || '',
    ts: Date.now(),
  };
  const keys = Object.keys(st.messageMemory).map(Number).sort((a, b) => a - b);
  for (const k of keys.slice(0, -60)) delete st.messageMemory[k];
}
function trackUserMemory(st, messageId, info) {
  if (!messageId) return;
  if (!st.userMessageMemory) st.userMessageMemory = {};
  st.userMessageMemory[Number(messageId)] = {
    messageId: Number(messageId),
    userText: cleanMemoryText(info.userText || ''),
    mode: info.mode || st.mode,
    character: info.character || st.character || '',
    ts: Date.now(),
  };
  const keys = Object.keys(st.userMessageMemory).map(Number).sort((a, b) => a - b);
  for (const k of keys.slice(0, -30)) delete st.userMessageMemory[k];
}

// Локальная симуляция, пока мост не подключён (бот не молчит).
function respondLocally(commandText, st) {
  const raw = String(commandText || '').trim();
  const cmd = normalizeCommand(raw);
  const arg = commandArg(raw);
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  if (st.mode === 'character') {
    const who = st.character || 'Кира';
    if (who === 'Кира') {
      const lines = ['бля, опять ты 😏 ну давай, пиши, я на связи', 'сижу в опенспейсе, Марсик опять разнёс пакет с едой, а у меня дедлайн burning 🔥', 'ладно, дам тебе задание: придумай мне оправдание, почему я сегодня не пошла к Димке )))'];
      return { text: '💬 <b>Кира</b>: ' + pick(lines), section: 'char' };
    }
    const lines = ['Привет. Я София. Да, та самая, про которую Амина наверняка уже рассказала лишнего.', 'Слушай, а у тебя тоже бывают дни, когда рукав виноват во всём? 😌', 'Давай без давления, ок? Я тут просто поболтать.'];
    return { text: '💬 <b>София</b>: ' + pick(lines), section: 'char' };
  }
  if (!st.openPlaces?.length) st.openPlaces = [...MINI_LOCATIONS];
  if (!st.history) st.history = [];
  const clock = () => `День ${st.day}, ${String(st.hour).padStart(2, '0')}:00`;
  switch (cmd) {
    case '/help': case '/start': return { text: HELP_TEXT, section: 'main', isHtml: true };
    case '/menu': return { text: `🏙️ <b>Город</b> · ${clock()}\nВы здесь: <b>${escHtml(st.place)}</b>. Выберите собеседника или раздел.`, section: 'main', isHtml: true };
    case '/city': return { text: `🏙️ Вы в режиме «Город» · ${clock()}. Место: <b>${escHtml(st.place)}</b>`, section: 'main', isHtml: true };
    case '/who': return { text: `Сейчас на связи: <b>Город</b>. Кнопки /char Кира или /char София — переключиться.`, section: 'main', isHtml: true };
    case '/map': return { text: `🗺️ <b>Карта города</b> · ${clock()}\n📍 Вы: <b>${escHtml(st.place)}</b>\nЛокаций: ${MINI_LOCATIONS.length}. /go &lt;место&gt; — перейти.`, section: 'map', isHtml: true };
    case '/go': case '/loc': {
      const q = arg.toLowerCase();
      st.place = MINI_LOCATIONS.find(n => n.toLowerCase() === q) || MINI_LOCATIONS.find(n => n.toLowerCase().includes(q)) || pick(MINI_LOCATIONS);
      return { text: `🚶 Вы перешли в <b>${escHtml(st.place)}</b>. ${clock()}`, section: 'map', isHtml: true };
    }
    case '/where': return { text: `📍 Вы в «<b>${escHtml(st.place)}</b>» · ${clock()}`, section: 'map', isHtml: true };
    case '/here': return { text: `👥 В «${escHtml(st.place)}»: ${MINI_PEOPLE.slice(0, 8).join(', ')}. /dialog &lt;имя&gt; — заговорить.`, section: 'map', isHtml: true };
    case '/people': return { text: `👥 Жители: ${MINI_PEOPLE.join(', ')}${st.customPeople?.length ? ', ' + st.customPeople.map(p => p.name).join(', ') : ''}. /info <имя>, /newchar [Имя | роль | характер]`, section: 'people', isHtml: true };
    case '/newchar': case '/newchar2': {
      if (!Array.isArray(st.customPeople)) st.customPeople = [];
      if (!Array.isArray(st.knownPeople)) st.knownPeople = [];
      const parts = String(arg).split(/\s*[|—]\s*/).map(s => s.trim()).filter(Boolean);
      let name = parts[0] || '';
      if (!name) {
        for (let i = 0; i < 20; i++) {
          const c = `${pick(MINI_PEOPLE.map(n => n.split(' ')[0]))} ${pick(['Римова', 'Котова', 'Соколова', 'Власов', 'Орлов', 'Миронова', 'Белова', 'Морозов'])}`;
          if (!st.customPeople.some(p => p.name === c)) { name = c; break; }
        }
        name = name || 'Новый житель';
      }
      const role = parts[1] || 'житель города, 25 лет';
      const trait = parts[2] || 'любопытный, разговорчивый';
      let person = st.customPeople.find(p => p.name.toLowerCase() === name.toLowerCase());
      if (!person) {
        person = { name, role, trait, meet: `${st.place} 60%, ${st.place.toLowerCase() === 'улица' ? 'кафе 20%, парк 20%' : 'улица 20%, кафе 20%'}` };
        st.customPeople.push(person);
      }
      if (!st.knownPeople.includes(person.name)) st.knownPeople.push(person.name);
      return { text: `➕ <b>Создан новый персонаж: ${escHtml(person.name)}</b>\nРоль: ${escHtml(person.role)}\nХарактер: ${escHtml(person.trait)}\nВ сцене: ${st.knownPeople.map(escHtml).join(', ')}`, section: 'people', isHtml: true };
    }
    case '/time': {
      const a = arg.toLowerCase();
      if (/^day|день/.test(a)) st.day += 1;
      else if (/^\+\d+/.test(a)) st.hour += Number(a.match(/^\+(\d+)/)[1]);
      else if (/^\d+/.test(a)) st.hour = Number(a.match(/^(\d+)/)[1]);
      else st.hour += 1;
      while (st.hour >= 24) { st.hour -= 24; st.day += 1; }
      return { text: `🕒 ${clock()} · ${escHtml(st.place)}`, section: 'time', isHtml: true };
    }
    case '/event': return { text: `🎲 Событие из афиши: «${pick(MINI_EVENTS)}»\n${escHtml(st.place)} · ${clock()}`, section: 'event', isHtml: true };
    case '/story': return { text: `📖 ${escHtml(st.place)}, ${clock()}. ${escHtml(arg || 'Город готовит новый поворот событий.')}`, section: 'story', isHtml: true };
    case '/mem': case '/summary': return { text: `💾 Память: ${escHtml(st.place)} · ${clock()}. Полная JSON-память — в ${BASE_GENERATOR_URL}`, section: 'memory', isHtml: true };
    default: return { text: `🏙️ <b>${escHtml(st.place)}</b> · ${clock()}\nПодключите мост, чтобы «Город», Кира и София отвечали живой речью.`, section: 'main', isHtml: true };
  }
}

export class BridgeHub {
  constructor(state, env) {
    this.state = state; this.env = env;
    this._chain = Promise.resolve(); this._waiters = new Set();
  }
  async load() {
    if (this._loaded) return;
    const saved = await this.state.storage.get('state');
    this._data = saved && typeof saved === 'object' ? saved : { chats: {}, queue: [], inflight: {}, lastBridgePoll: 0, config: {} };
    if (!this._data.chats) this._data.chats = {};
    if (!this._data.queue) this._data.queue = [];
    if (!this._data.inflight) this._data.inflight = {};
    if (!this._data.config) this._data.config = {};
    for (const st of Object.values(this._data.chats)) {
      if (Array.isArray(st.history)) {
        st.history = st.history.filter(h => !(h.role === 'user' && normalizeCommand(h.text)))
          .map(h => ({ role: h.role, text: cleanMemoryText(h.text) })).filter(h => h.text).slice(-24);
      }
    }
    this._loaded = true;
  }
  async withState(fn) {
    const prev = this._chain;
    let release; this._chain = new Promise(r => (release = r));
    if (prev) await prev;
    try { await this.load(); const result = await fn(this._data); await this.state.storage.put('state', this._data); return result; }
    finally { release(); }
  }
  chat(chatId) {
    const id = String(chatId);
    if (!this._data.chats[id]) {
      this._data.chats[id] = {
        mode: 'city', character: '', auto: true, lastProactive: 0,
        section: 'main', place: 'Улица', hour: 14, day: 1,
        openPlaces: [...MINI_LOCATIONS], knownPeople: [], customPeople: [], dialog: null,
        history: [], lastResponse: '', buttonsRegistry: [], pendingMessageId: null, lastUpdate: Date.now(),
        lastActivity: Date.now(), lastSpeaker: 'ai', promptLog: {}, promptSeq: 0,
        botMessageIds: [], recentUserMessageIds: [], lastUserMessageId: null,
        messageMemory: {}, userMessageMemory: {},
        sofiaProactive: { aiCountSinceLast: 0, threshold: 12, countTotal: 0, lastType: null },
      };
    }
    const st = this._data.chats[id];
    if (!st.history) st.history = [];
    if (!st.promptLog) st.promptLog = {};
    if (!Array.isArray(st.botMessageIds)) st.botMessageIds = [];
    if (!Array.isArray(st.recentUserMessageIds)) st.recentUserMessageIds = [];
    if (!Array.isArray(st.customPeople)) st.customPeople = [];
    if (!st.messageMemory) st.messageMemory = {};
    if (!st.userMessageMemory) st.userMessageMemory = {};
    if (!st.sofiaProactive) st.sofiaProactive = { aiCountSinceLast: 0, threshold: 12, countTotal: 0, lastType: null };
    return st;
  }
  _takeNextJob() {
    const job = this._data.queue.shift();
    if (job) this._data.inflight[job.id] = job;
    return job;
  }
  _flushWaiters() {
    for (const w of [...this._waiters]) {
      if (!this._data.queue.length) break;
      this._waiters.delete(w);
      w(this._takeNextJob());
    }
  }
  async poll(maxWaitMs = 22000) {
    let waiterPromise = null;
    await this.withState(() => {
      this._data.lastBridgePoll = Date.now();
      const stale = Date.now() - 60_000;
      for (const [id, job] of Object.entries(this._data.inflight)) {
        if ((job.ts || 0) < stale) { delete this._data.inflight[id]; this._data.queue.push(job); }
      }
      // Проактивные задачи старше 10 минут не посылаем — они уже не актуальны.
      this._data.queue = this._data.queue.filter(j => j.kind !== 'proactive' || Date.now() - (j.ts || 0) < 600_000);
      if (this._data.queue.length) return;
      waiterPromise = new Promise(resolve => {
        const w = job => resolve(job || null);
        this._waiters.add(w);
        setTimeout(() => { if (this._waiters.delete(w)) w(null); }, maxWaitMs);
      });
    });
    return waiterPromise ? await waiterPromise : await this.withState(() => this._takeNextJob() || null);
  }
  async deliver(chatId, text, { section, buttons, statePatch, isHtml = false, job = null, replaceMessageId = null, mode, character, prompt = '', promptMeta = null, photoBase64 = '', userMessageId = null } = {}) {
    const prepared = await this.withState(() => {
      const st = this.chat(chatId);
      if (mode) st.mode = mode;
      if (character) st.character = character;
      const finalSection = section && SECTIONS[section]
        ? section
        : detectSection(job?.text || '', text, st.section, st.mode);
      st.section = finalSection;
      st.lastResponse = text;
      st.lastUpdate = Date.now();
      if (statePatch && typeof statePatch === 'object') {
        for (const key of ['place', 'hour', 'day', 'openPlaces', 'knownPeople', 'dialog']) {
          if (statePatch[key] !== undefined) st[key] = statePatch[key];
        }
      }
      if (job) {
        const isCommand = !!normalizeCommand(job.text) || job.kind === 'proactive';
        if (!isCommand) {
          const cu = cleanMemoryText(job.text);
          if (cu) st.history.push({ role: 'user', text: cu });
          const cc = cleanMemoryText(text);
          if (cc) st.history.push({ role: 'city', text: cc });
        }
        if (st.history.length > 24) st.history = st.history.slice(-24);
        delete this._data.inflight[job.id];
      }
      st.lastActivity = Date.now();
      if (job || st.mode === 'character') st.lastSpeaker = 'ai';
      const flat = (Array.isArray(buttons) && buttons.length)
        ? buttons.slice(0, 10).map(b => ({ label: String(b.label || '').slice(0, 58), cmd: String(b.cmd || '').slice(0, 180) }))
        : deriveButtons({
          section: finalSection, text, mode: st.mode, character: st.character,
          state: { locations: st.mode === 'character' ? [] : st.openPlaces, people: st.mode === 'character' ? [] : st.knownPeople, place: st.place },
        });
      let promptId = 0;
      if (prompt) {
        promptId = (st.promptSeq || 0) + 1;
        st.promptSeq = promptId;
        st.promptLog[promptId] = { text: String(prompt).slice(0, 24000), meta: promptMeta || {}, ts: Date.now() };
        const keys = Object.keys(st.promptLog).map(Number).sort((a, b) => a - b);
        for (const k of keys.slice(0, -20)) delete st.promptLog[k];
      }
      const finalFlat = promptId ? [...flat.slice(0, 9), { label: '🔍 Промт', cmd: 'p:' + promptId }] : flat;
      const sourceUserId = job?.userMessageId || userMessageId || (!job && st.lastUserMessageId) || null;
      return {
        finalSection, flat: finalFlat,
        markup: withDeleteRow(telegramKeyboard(finalFlat, st), sourceUserId),
        targetId: replaceMessageId || null, sourceUserId,
      };
    });
    let res;
    if (photoBase64) {
      if (prepared.targetId) await tg(this.env.BOT_TOKEN, 'deleteMessage', { chat_id: chatId, message_id: prepared.targetId });
      res = await tgPhoto(this.env.BOT_TOKEN, chatId, photoBase64, {
        caption: text || '📸', replyMarkup: prepared.markup,
      });
      if (!res.ok && text) res = await this.deliver(chatId, text, { section: prepared.finalSection, buttons: prepared.flat.slice(0, -1), isHtml, mode, character, userMessageId: prepared.sourceUserId });
    } else {
      const body = { chat_id: chatId, text: safeText(text, isHtml), parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: prepared.markup };
      if (prepared.targetId) {
        res = await tg(this.env.BOT_TOKEN, 'editMessageText', { ...body, message_id: prepared.targetId });
        if (!res.ok) res = await tg(this.env.BOT_TOKEN, 'sendMessage', body);
      } else res = await tg(this.env.BOT_TOKEN, 'sendMessage', body);
    }
    const messageId = res?.result?.message_id || res?.messageId || prepared.targetId || null;
    await this.withState(() => {
      const s = this.chat(chatId);
      s.pendingMessageId = null;
      trackBotMessage(s, messageId);
      if (messageId) trackMessageMemory(s, messageId, {
        userText: job?.text || '', replyText: text, mode: s.mode, character: s.character,
      });
    });
    return { ok: !!res.ok, section: prepared.finalSection, buttons: prepared.flat.length, sent: !!res.ok, messageId };
  }
  async sendPrompt(chatId, id) {
    const entry = await this.withState(() => this.chat(chatId).promptLog?.[String(id)] || null);
    if (!entry?.text) return this.deliver(chatId, 'Промт для этого сообщения уже вытеснен из истории (хранятся последние 20).', { section: 'char' });
    const head = entry.meta?.label ? `<b>🔍 Промт · ${escHtml(entry.meta.label)}</b>` : '<b>🔍 Что отправлено модели</b>';
    const info = entry.meta?.tokens ? `\n≈${Number(entry.meta.tokens)} токенов` : '';
    const full = `${head}${info}\n<pre>${escHtml(entry.text).slice(0, 3800)}</pre>`;
    const res = await tg(this.env.BOT_TOKEN, 'sendMessage', {
      chat_id: chatId, text: full, parse_mode: 'HTML', disable_web_page_preview: true,
      reply_markup: withDeleteRow({ inline_keyboard: [] }),
    });
    if (res?.result?.message_id) await this.withState(() => trackBotMessage(this.chat(chatId), res.result.message_id));
    return res;
  }
  async enqueue(chatId, text, { mode, character, kind = 'message', userMessageId = null, resetScope = '', start = false } = {}) {
    const st = this.chat(chatId);
    if (userMessageId) trackUserMemory(st, userMessageId, { userText: text, mode: mode || st.mode, character: character || st.character });
    const job = {
      id: crypto.randomUUID(), chatId, text,
      mode: mode || st.mode, character: character || st.character,
      section: st.mode === 'character' ? 'char' : detectSection(text, '', st.section),
      kind, ts: Date.now(), placeholderId: null, userMessageId, resetScope, start,
    };
    const placeholder = await tg(this.env.BOT_TOKEN, 'sendMessage', {
      chat_id: chatId, text: kind === 'image' ? '⏳ Фото генерируется…' : (kind === 'proactive' || kind === 'greeting') ? '⏳ Пишет…' : '⏳ Город отвечает…', disable_web_page_preview: true,
    });
    if (placeholder.ok && placeholder.result?.message_id) job.placeholderId = placeholder.result.message_id;
    await this.withState(() => { this._data.queue.push(job); this._flushWaiters(); });
    return { queued: true, jobId: job.id };
  }
  async handleUpdate(update) {
    if (update.callback_query) {
      const cq = update.callback_query;
      const chatId = String(cq.message?.chat?.id ?? cq.from?.id);
      let commandText = '';
      const data = String(cq.data || '');
      if (data.startsWith('d:') || data.startsWith('du:')) {
        const answer = await this.deleteCallback(chatId, data, cq.message?.message_id);
        return tg(this.env.BOT_TOKEN, 'answerCallbackQuery', {
          callback_query_id: cq.id,
          ...(answer.ok ? {} : { text: answer.error || 'Не удалось удалить (нужны права или сообщение старше 48 ч)' }),
        });
      }
      await tg(this.env.BOT_TOKEN, 'answerCallbackQuery', { callback_query_id: cq.id });
      await tg(this.env.BOT_TOKEN, 'editMessageReplyMarkup', { chat_id: chatId, message_id: cq.message?.message_id, reply_markup: { inline_keyboard: [] } });
      if (data.startsWith('p:')) {
        return this.sendPrompt(chatId, data.slice(2));
      } else if (data.startsWith('b:')) {
        const idx = Number(data.slice(2));
        commandText = await this.withState(() => this.chat(chatId).buttonsRegistry?.[idx] || '/menu');
      } else commandText = data.startsWith('s:') ? '/section ' + data.slice(2) : '/menu';
      if (commandText.startsWith('p:')) return this.sendPrompt(chatId, commandText.slice(2));
      return this.handleText(chatId, commandText || '/menu');
    }
    const msg = update.message || update.edited_message;
    if (!msg?.chat) return { ignored: true };
    const chatId = String(msg.chat.id);
    const text = String(msg.text || msg.caption || '').trim();
    if (!text) return this.deliver(chatId, 'Напишите текст или нажмите кнопку.', { section: 'main' });
    return this.handleText(chatId, text, msg.message_id);
  }
  async deleteCallback(chatId, data, callbackMessageId) {
    const st = await this.withState(() => ({ ...this.chat(chatId) }));
    const isUser = data.startsWith('du:');
    const target = isUser ? Number(data.slice(3)) : (data === 'd:self' ? Number(callbackMessageId) : Number(data.slice(2)));
    const allowed = isUser ? st.recentUserMessageIds.includes(target) : (st.botMessageIds.includes(target) || target === st.lastBotMessageId);
    if (!allowed || !target) return { ok: false, error: 'Сообщение уже удалено или недоступно' };
    const res = await tg(this.env.BOT_TOKEN, 'deleteMessage', { chat_id: chatId, message_id: target });
    if (res.ok) {
      const forget = await this.withState(() => {
        const s = this.chat(chatId);
        s.botMessageIds = s.botMessageIds.filter(id => id !== target);
        s.recentUserMessageIds = s.recentUserMessageIds.filter(id => id !== target);
        if (s.lastBotMessageId === target) s.lastBotMessageId = s.botMessageIds.slice(-1)[0] || null;
        const entry = isUser ? s.userMessageMemory?.[target] : s.messageMemory?.[target];
        if (isUser) delete s.userMessageMemory?.[target]; else delete s.messageMemory?.[target];
        return entry ? [entry] : [];
      });
      await this.enqueueForget(chatId, forget);
    }
    return { ok: !!res.ok, error: res.description };
  }
  async enqueueForget(chatId, forget) {
    const list = (forget || []).filter(f => f && (f.userText || f.replyText));
    if (!list.length) return;
    await this.withState(() => {
      const s = this.chat(chatId);
      const texts = new Set(list.flatMap(f => [f.userText, f.replyText]).map(cleanMemoryText).filter(Boolean));
      if (texts.size) s.history = (s.history || []).filter(h => !texts.has(cleanMemoryText(h.text)));
      this._data.queue.push({ id: crypto.randomUUID(), chatId, kind: 'forget', forget: list, ts: Date.now() });
      this._flushWaiters();
    });
  }
  // При начале диалога удаляем старые сообщения из Telegram и из памяти воркера,
  // чтобы персонаж начал с самого начала, без прошлой переписки и лора.
  async clearChatMessages(chatId) {
    const ids = await this.withState(() => {
      const s = this.chat(chatId);
      const set = new Set([...s.botMessageIds, ...s.recentUserMessageIds]);
      if (s.lastUserMessageId) set.add(s.lastUserMessageId);
      if (s.lastBotMessageId) set.add(s.lastBotMessageId);
      return [...set];
    });
    let deleted = 0;
    for (const id of ids) {
      const r = await tg(this.env.BOT_TOKEN, 'deleteMessage', { chat_id: chatId, message_id: id });
      if (r.ok) deleted++;
    }
    await this.withState(() => {
      const s = this.chat(chatId);
      s.history = [];
      s.botMessageIds = [];
      s.recentUserMessageIds = [];
      s.lastBotMessageId = null;
      s.lastUserMessageId = null;
      s.pendingMessageId = null;
      s.messageMemory = {};
      s.userMessageMemory = {};
      s.promptLog = {};
      s.promptSeq = 0;
      s.sofiaProactive = { aiCountSinceLast: 0, threshold: 12, countTotal: 0, lastType: null };
      s.lastActivity = Date.now();
    });
    return deleted;
  }
  async handleText(chatId, text, userMessageId = null) {
    const cmd = normalizeCommand(text);
    const arg = commandArg(text);
    const st = await this.withState(() => ({ ...this.chat(chatId) }));
    if (userMessageId) await this.withState(() => {
      const s = this.chat(chatId);
      trackUserMessage(s, userMessageId);
      trackUserMemory(s, userMessageId, { userText: text, mode: s.mode, character: s.character });
    });
    if (!cmd) await this.withState(() => {
      const s = this.chat(chatId);
      s.lastActivity = Date.now();
      s.lastSpeaker = 'user';
    });

    if (cmd === '/del' || cmd === '/delete') {
      const n = Math.min(Math.max(parseInt(arg, 10) || 1, 1), 20);
      const ids = await this.withState(() => {
        const s = this.chat(chatId);
        return { bot: (s.botMessageIds || []).slice(-n), user: userMessageId };
      });
      const deletedIds = [];
      let deleted = 0;
      for (const id of ids.bot) {
        const r = await tg(this.env.BOT_TOKEN, 'deleteMessage', { chat_id: chatId, message_id: id });
        if (r.ok) { deleted++; deletedIds.push(id); }
      }
      if (ids.user) {
        const r = await tg(this.env.BOT_TOKEN, 'deleteMessage', { chat_id: chatId, message_id: ids.user });
        if (r.ok) deletedIds.push(ids.user);
      }
      if (!deleted && !ids.user) return this.deliver(chatId, 'Нечего удалять (или сообщения старше 48 часов).', { section: 'char' });
      const forget = await this.withState(() => {
        const s = this.chat(chatId);
        s.botMessageIds = s.botMessageIds.filter(id => !ids.bot.includes(id));
        s.lastBotMessageId = s.botMessageIds.slice(-1)[0] || null;
        const list = deletedIds.map(id => (s.messageMemory?.[id] || s.userMessageMemory?.[id] || null)).filter(Boolean);
        for (const id of deletedIds) { delete s.messageMemory?.[id]; delete s.userMessageMemory?.[id]; }
        s.recentUserMessageIds = s.recentUserMessageIds.filter(id => !deletedIds.includes(id));
        return list;
      });
      await this.enqueueForget(chatId, forget);
      return { ok: true, deleted };
    }

    if (cmd === '/prompt') {
      const last = await this.withState(() => {
        const s = this.chat(chatId);
        const key = Math.max(...Object.keys(s.promptLog || {}).map(Number), 0);
        return s.promptLog?.[key] ? { key, text: s.promptLog[key].text } : null;
      });
      if (!last?.text) return this.deliver(chatId, 'Промт пока не сохранялся — дождитесь ответа моста.', { section: 'char' });
      return this.sendPrompt(chatId, last.key);
    }

    if (cmd === '/start' || cmd === '/help') return this.deliver(chatId, HELP_TEXT, { section: 'main', isHtml: true });
    if (cmd === '/menu') {
      const cur = await this.withState(() => { const s = this.chat(chatId); s.section = 'main'; return s; });
      const label = cur.mode === 'character' ? `💬 <b>${escHtml(cur.character || 'персонаж')}</b> на связи.` : `🏙️ <b>Город</b> · ${cur.place}`;
      return this.deliver(chatId, `${label}\nВыберите собеседника или раздел:`, { section: 'main', isHtml: true, mode: cur.mode, character: cur.character });
    }
    if (cmd === '/section' && SECTIONS[arg.toLowerCase()]) {
      return this.deliver(chatId, `Раздел: <b>${SECTIONS[arg.toLowerCase()].title}</b>`, { section: arg.toLowerCase(), isHtml: true });
    }
    if (cmd === '/city') {
      const cur = await this.withState(() => { const s = this.chat(chatId); s.mode = 'city'; s.character = ''; s.section = 'main'; return s; });
      return this.deliver(chatId, `🏙️ Вы вернулись к <b>Городу</b>. ${cur.place}`, { section: 'main', isHtml: true, mode: 'city', character: '' });
    }
    if (cmd === '/who') {
      return this.deliver(chatId, st.mode === 'character'
        ? `Сейчас на связи: <b>${escHtml(st.character)}</b>. Автозаход раз в 5 мин: ${st.auto ? 'вкл' : 'выкл'}. /city — к Городу.`
        : `Сейчас на связи: <b>Город</b>. /char Кира или /char София — переключиться.`,
        { section: st.mode === 'character' ? 'char' : 'main', isHtml: true });
    }
    if (cmd === '/auto') {
      const on = !/^off|0|выкл/i.test(arg);
      const cur = await this.withState(() => { const s = this.chat(chatId); s.auto = on; return s; });
      return this.deliver(chatId, `🤖 Автозаход персонажа раз в 5 минут: <b>${on ? 'включён' : 'выключен'}</b>.`, { section: 'char', isHtml: true, mode: cur.mode, character: cur.character });
    }
    if (cmd === '/char') {
      if (/^https?:\/\/\S+[?&](?:data|char)=/i.test(arg)) {
        return this.enqueue(chatId, text, { mode: st.mode, character: st.character, kind: 'charload', userMessageId });
      }
      const key = arg.trim().toLowerCase();
      const name = CHARACTERS[key];
      const dynamicName = !name && /^[\p{L}\d_\s\-]{2,60}$/u.test(arg.trim()) ? arg.trim() : null;
      if (!name && !dynamicName) {
        return this.deliver(chatId, '💬 <b>Выберите персонажа:</b>\n/char Кира — дерзкая SMM-менеджерка, 24\n/char София — подруга Амины, 18, саркастичная\n🖼️ /char генератор — «18 image generator 💋 🔥»\n\n/city — вернуться к «Городу».', {
          section: 'main', isHtml: true,
          buttons: [
            { label: '💬 Кира', cmd: '/char Кира' },
            { label: '💬 София', cmd: '/char София' },
            { label: '🖼️ Генератор фото', cmd: '/char генератор' },
            { label: '🏙️ Город', cmd: '/city' },
            { label: '🔄 Меню', cmd: '/menu' },
          ],
        });
      }
      const chosen = name || dynamicName;
      await this.withState(() => { const s = this.chat(chatId); s.mode = 'character'; s.character = chosen; s.section = 'char'; s.lastActivity = Date.now(); });
      await this.clearChatMessages(chatId);
      const offline = await this.withState(() => Date.now() - (this._data.lastBridgePoll || 0) > BRIDGE_OFFLINE_MS);
      if (offline) {
        const local = respondLocally('', await this.withState(() => this.chat(chatId)));
        return this.deliver(chatId, `Переключено на <b>${escHtml(chosen)}</b>.\n${local.text.replace(/^💬 <b>[^<]+<\/b>: /, '')}`, { section: 'char', isHtml: true, mode: 'character', character: chosen });
      }
      if (chosen === '18 image generator 💋 🔥') {
        return this.deliver(chatId, '🖼️ <b>18 image generator 💋 🔥</b> на связи. Опишите фото — сгенерирую и пришлю сюда.\nПример: /image рыжая девушка в кафе у окна, вечерний свет', { section: 'char', isHtml: true, mode: 'character', character: chosen });
      }
      return this.enqueue(chatId, `(приветствие: напиши первой в образе ${chosen})`, { mode: 'character', character: chosen, kind: 'greeting', start: true });
    }
    if (cmd === '/proactive') {
      const cur = await this.withState(() => this.chat(chatId));
      if (cur.mode !== 'character') return this.deliver(chatId, 'Сначала выберите персонажа: /char Кира или /char София.', { section: 'main' });
      const offline = await this.withState(() => Date.now() - (this._data.lastBridgePoll || 0) > BRIDGE_OFFLINE_MS);
      if (offline) {
        const local = respondLocally('', cur);
        return this.deliver(chatId, local.text, { section: 'char', isHtml: true, mode: 'character', character: cur.character });
      }
      return this.enqueue(chatId, '(проактивный ход: напиши первой)', { mode: 'character', character: cur.character, kind: 'proactive', userMessageId });
    }

    if (cmd === '/new' || cmd === '/newchat' || cmd === '/reset') {
      await this.clearChatMessages(chatId);
      const offline = await this.withState(() => Date.now() - (this._data.lastBridgePoll || 0) > BRIDGE_OFFLINE_MS);
      if (offline) {
        return this.deliver(chatId, '🆕 Старые сообщения удалены, память очищена (локальный режим воркера).', { section: 'char' });
      }
      await this.withState(() => {
        const s = this.chat(chatId);
        s.history = []; s.messageMemory = {}; s.userMessageMemory = {};
      });
      return this.enqueue(chatId, text, {
        mode: st.mode, character: st.character,
        kind: st.mode === 'character' && st.character !== '18 image generator 💋 🔥' ? 'greeting' : 'reset', start: true,
        resetScope: 'all', userMessageId: null,
      });
    }
    if (cmd === '/lore') {
      const offline = await this.withState(() => Date.now() - (this._data.lastBridgePoll || 0) > BRIDGE_OFFLINE_MS);
      if (offline) return this.deliver(chatId, '📚 Лор доступен при подключённом мосте Perchance.', { section: 'char' });
      return this.enqueue(chatId, text, { mode: st.mode, character: st.character, kind: 'lore', userMessageId });
    }
    if (cmd === '/refreshchar' || cmd === '/reloadchar' || cmd === '/loadchar' || (cmd === '/char' && /^https?:\/\//i.test(arg))) {
      if (cmd === '/loadchar' && !/^https?:\/\/\S+[?&](?:data|char)=/i.test(arg)) {
        return this.deliver(chatId, 'Укажите share-ссылку ai-character-chat с параметром ?data=...gz', { section: 'char' });
      }
      return this.enqueue(chatId, text, { mode: st.mode, character: st.character, kind: 'charload', userMessageId });
    }

    const current = await this.withState(() => this.chat(chatId));
    const offline = await this.withState(() => Date.now() - (this._data.lastBridgePoll || 0) > BRIDGE_OFFLINE_MS);
    if (IMAGE_COMMANDS.has(cmd)) {
      if (offline) return this.deliver(chatId, 'Для генерации фото нужна открытая вкладка моста (Perchance).', { section: 'char' });
      return this.enqueue(chatId, text, { mode: current.mode, character: current.character, kind: 'image', userMessageId });
    }
    const isCharMessage = current.mode === 'character' && (!cmd || (!CHAR_CONTROL_COMMANDS.has(cmd) && !CHAR_CONTROL_COMMANDS_EXTRA.has(cmd) && !IMAGE_COMMANDS.has(cmd)));
    if (offline) {
      const local = respondLocally(text, current);
      return this.deliver(chatId, local.text, { section: local.section || (isCharMessage ? 'char' : local.section), isHtml: true, mode: current.mode, character: current.character });
    }
    return this.enqueue(chatId, text, { mode: current.mode, character: current.character, kind: 'message', userMessageId });
  }
  async submitResult(payload) {
    const jobId = String(payload?.jobId || '');
    if (!jobId) return { ok: false, error: 'jobId required' };
    const job = await this.withState(() => this._data.inflight[jobId] || this._data.queue.find(j => j.id === jobId) || null);
    if (!job) return { ok: false, error: 'unknown or already answered jobId' };
    const text = String(payload.text || '').trim();
    if (!text) return { ok: false, error: 'empty text' };
    const section = payload.section || (job.mode === 'character' ? 'char' : detectSection(job.text, text, 'main', 'city'));
    if (payload.charProactive && typeof payload.charProactive === 'object') {
      await this.withState(() => {
        const s = this.chat(job.chatId);
        s.sofiaProactive = {
          aiCountSinceLast: Number(payload.charProactive.aiCountSinceLast) || 0,
          threshold: Number(payload.charProactive.threshold) || 12,
          countTotal: Number(payload.charProactive.countTotal) || 0,
          lastType: payload.charProactive.lastType || null,
        };
      });
    }
    return this.deliver(job.chatId, text, {
      section, buttons: payload.buttons, statePatch: payload.state, isHtml: false, job,
      mode: job.mode, character: job.character, replaceMessageId: job.placeholderId || null,
      prompt: payload.prompt || '', promptMeta: payload.promptMeta || null,
      photoBase64: payload.photoBase64 || '',
      userMessageId: job.userMessageId || null,
    });
  }
  async deleteMessages(body) {
    const chatId = String(body?.chatId || '');
    if (!chatId) return { ok: false, error: 'chatId required' };
    const st = await this.withState(() => this.chat(chatId));
    const deleted = [];
    const tryDelete = async (id, allowed) => {
      const n = Number(id);
      if (!n || !allowed.includes(n) || deleted.includes(n)) return;
      const res = await tg(this.env.BOT_TOKEN, 'deleteMessage', { chat_id: chatId, message_id: n });
      if (res.ok) deleted.push(n);
    };
    if (body.botMessageId) await tryDelete(body.botMessageId, st.botMessageIds);
    if (body.userMessageId) await tryDelete(body.userMessageId, st.recentUserMessageIds);
    if (deleted.length) {
      const forget = await this.withState(() => {
        const s = this.chat(chatId);
        s.botMessageIds = s.botMessageIds.filter(id => !deleted.includes(id));
        s.recentUserMessageIds = s.recentUserMessageIds.filter(id => !deleted.includes(id));
        s.lastBotMessageId = s.botMessageIds.slice(-1)[0] || null;
        const list = deleted.map(id => (s.messageMemory?.[id] || s.userMessageMemory?.[id] || null)).filter(Boolean);
        for (const id of deleted) { delete s.messageMemory?.[id]; delete s.userMessageMemory?.[id]; }
        return list;
      });
      await this.enqueueForget(chatId, forget);
    }
    return { ok: true, deleted };
  }
  // Решения проактивности из customCode карточек (Кира: /view-движок; София: PROACTIVE ENGINE v3.2).
  shouldProactive(st, now) {
    const who = st.character || '';
    if (/18 image generator/i.test(who)) return false;
    const minutes = (now - (st.lastActivity || now)) / 60000;
    if (who === 'Кира') {
      // CONFIG.proactive из customCode Киры
      const isFinished = st.lastSpeaker === 'ai' && minutes > 5;
      let probability = 0;
      if (isFinished) {
        if (minutes >= 16 * 60) probability = 1.00;
        else if (minutes >= 30) probability = 0.20;
      } else {
        if (minutes >= 60) probability = 1.00;
        else if (minutes >= 5) probability = 0.20;
      }
      return Math.random() < probability;
    }
    if (who === 'София') {
      const P = st.sofiaProactive || { aiCountSinceLast: 0, threshold: 12 };
      // canFire(): последнее сообщение не от игрока, счётчик реплик достиг порога
      return st.lastSpeaker !== 'user' && P.aiCountSinceLast >= (P.threshold || 12);
    }
    return true;
  }
  async tick() {
    const offline = await this.withState(() => Date.now() - (this._data.lastBridgePoll || 0) > BRIDGE_OFFLINE_MS);
    const result = [];
    const now = Date.now();
    for (const [chatId, st] of Object.entries(this._data.chats || {})) {
      if (st.mode !== 'character' || st.auto === false) continue;
      if (!this.shouldProactive(st, now)) continue;
      if (now - (st.lastProactive || 0) < 4 * 60 * 1000) continue;
      const pendingProactive = this._data.queue.some(j => j.chatId === chatId && j.kind === 'proactive');
      if (pendingProactive) continue;
      await this.withState(() => {
        const s = this.chat(chatId);
        s.lastProactive = now;
        if (s.sofiaProactive) {
          s.sofiaProactive.aiCountSinceLast = 0;
          s.sofiaProactive.threshold = Math.max(8, Math.round(15 - (69 / 100) * 5) + Math.floor(Math.random() * 3) - 1);
        }
      });
      if (offline) {
        const local = respondLocally('', st);
        await this.deliver(chatId, local.text, { section: 'char', isHtml: true, mode: 'character', character: st.character });
        result.push({ chatId, via: 'local' });
      } else {
        await this.enqueue(chatId, '(проактивный ход: напиши первой)', { mode: 'character', character: st.character, kind: 'proactive' });
        result.push({ chatId, via: 'bridge' });
      }
    }
    return { ok: true, triggered: result };
  }
  async getState(req) {
    const url = new URL(req.url);
    if (req.method === 'POST') {
      const body = await req.json().catch(() => ({}));
      if (body.action === 'reset' && body.chatId) {
        await this.withState(() => { delete this._data.chats[String(body.chatId)]; });
        return { ok: true };
      }
      if (body.action === 'forceBridge') {
        await this.withState(() => { this._data.lastBridgePoll = Date.now(); });
        return { ok: true };
      }
      return { ok: false, error: 'unknown action' };
    }
    await this.load();
    const chatId = url.searchParams.get('chatId');
    const chats = chatId ? { [chatId]: this._data.chats[chatId] || null } : this._data.chats;
    return {
      ok: true,
      bridgeConnected: Date.now() - (this._data.lastBridgePoll || 0) < BRIDGE_OFFLINE_MS,
      queueLength: this._data.queue.length,
      inflight: Object.keys(this._data.inflight).length,
      inflightJobs: Object.values(this._data.inflight).map(j => ({ id: j.id, text: j.text, chatId: j.chatId, mode: j.mode, character: j.character, kind: j.kind, ts: j.ts })),
      chatCount: Object.keys(this._data.chats).length,
      chats,
    };
  }
  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === '/api/config' && request.method === 'GET') {
      await this.load();
      return jsonResponse(request, { ok: true, bridgeGenerator: this._data.config.bridgeGenerator || DEFAULT_BRIDGE_GENERATOR });
    }
    if (path === '/api/config' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      if (body.bridgeGenerator) {
        await this.withState(() => { this._data.config.bridgeGenerator = String(body.bridgeGenerator).trim(); });
      }
      return jsonResponse(request, { ok: true, bridgeGenerator: this._data.config.bridgeGenerator || DEFAULT_BRIDGE_GENERATOR });
    }
    if (path === '/api/poll' && request.method === 'GET') {
      const waitSec = Number(url.searchParams.get('wait') || 22);
      const waitMs = Math.min(Math.max(Number.isFinite(waitSec) ? waitSec : 22, 1), 25) * 1000;
      return jsonResponse(request, { ok: true, job: await this.poll(waitMs) }, 200, { 'cache-control': 'no-store' });
    }
    if (path === '/api/result' && request.method === 'POST') {
      const r = await this.submitResult(await request.json().catch(() => ({})));
      return jsonResponse(request, r, r.ok ? 200 : 400);
    }
    if (path === '/api/delete' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      return jsonResponse(request, await this.deleteMessages(body));
    }
    if (path === '/api/tick' && request.method === 'POST') return jsonResponse(request, await this.tick());
    if (path === '/cron' && request.method === 'POST') return jsonResponse(request, await this.tick());
    if (path === '/api/state') return jsonResponse(request, await this.getState(request));
    if (path === '/telegram/webhook' && request.method === 'POST') {
      return jsonResponse(request, await this.handleUpdate(await request.json().catch(() => ({}))));
    }
    return jsonResponse(request, { ok: false, error: 'not found' }, 404);
  }
}

// ============================================================================
// Город + Кира + София — Telegram <-> Perchance (единый файл воркера)
// Деплой: wrangler.toml рядом; секреты: BOT_TOKEN, WEBHOOK_SECRET,
// BRIDGE_TOKEN, ADMIN_TOKEN. Всё в одном JS-файле, без внешних импортов.
// ============================================================================

const TG_API = 'https://api.telegram.org/bot';
const BRIDGE_OFFLINE_MS = 90_000;
const MAX_TEXT = 4000;
const BASE_GENERATOR_URL = 'https://perchance.org/8q91f25mcn';
const DEFAULT_BRIDGE_GENERATOR = 'jc6mqkf21q';

const SECTIONS = {
  main: {
    title: '🏙️ Главное меню',
    quick: [
      { label: '🏙️ Город', cmd: '/city' },
      { label: '💬 Кира', cmd: '/char Кира' },
      { label: '💬 София', cmd: '/char София' },
      { label: '🗺️ Карта', cmd: '/map' },
      { label: '👥 Люди', cmd: '/people' },
      { label: '🎲 Событие', cmd: '/event' },
      { label: '🕒 Время', cmd: '/time' },
      { label: '❓ Команды', cmd: '/help' },
    ],
  },
  char: {
    title: '💬 Персонаж',
    quick: [
      { label: '⏭️ Ход перса', cmd: '/proactive' },
      { label: '👤 Сменить перса', cmd: '/char' },
      { label: '🏙️ К Городу', cmd: '/city' },
    ],
  },
  map: {
    title: '🗺️ Карта города',
    quick: [
      { label: '📍 Где я', cmd: '/where' },
      { label: '👥 Кто здесь', cmd: '/here' },
      { label: '🎲 Событие', cmd: '/event' },
      { label: '🕒 Время', cmd: '/time' },
      { label: '🏙️ К Городу', cmd: '/city' },
      { label: '⬅️ Меню', cmd: '/menu' },
    ],
  },
  people: {
    title: '👥 Жители города',
    quick: [
      { label: '📋 Список', cmd: '/people' },
      { label: '➕ Новый персонаж', cmd: '/newchar' },
      { label: '💬 Открыть диалог', cmd: '/dialog' },
      { label: '🗺️ Карта', cmd: '/map' },
      { label: '⬅️ Меню', cmd: '/menu' },
    ],
  },
  dialog: {
    title: '💬 Диалог',
    quick: [
      { label: '➕ Присоединиться', cmd: '/join' },
      { label: '📍 Сменить место', cmd: '/invite' },
      { label: '🏁 Завершить', cmd: '/enddialog' },
      { label: '🗺️ Карта', cmd: '/map' },
      { label: '⬅️ Меню', cmd: '/menu' },
    ],
  },
  event: {
    title: '🎲 События города',
    quick: [
      { label: '🎲 Ещё событие', cmd: '/event' },
      { label: '📖 Сюжет', cmd: '/story' },
      { label: '🕒 Время +1', cmd: '/time +1' },
      { label: '🗺️ Карта', cmd: '/map' },
      { label: '⬅️ Меню', cmd: '/menu' },
    ],
  },
  time: {
    title: '🕒 Время города',
    quick: [
      { label: '⏩ +1 час', cmd: '/time +1' },
      { label: '⏩ +3 часа', cmd: '/time +3' },
      { label: '🌅 Утро', cmd: '/time 8' },
      { label: '🌇 Вечер', cmd: '/time 19' },
      { label: '🌙 Ночь', cmd: '/time 23' },
      { label: '🗺️ Карта', cmd: '/map' },
      { label: '⬅️ Меню', cmd: '/menu' },
    ],
  },
  story: {
    title: '📖 Режиссёр сюжета',
    quick: [
      { label: '📖 Дальше', cmd: '/story' },
      { label: '🎲 Событие', cmd: '/event' },
      { label: '💾 Память', cmd: '/mem' },
      { label: '⬅️ Меню', cmd: '/menu' },
    ],
  },
  memory: {
    title: '💾 Память города',
    quick: [
      { label: '📝 Сводка', cmd: '/summary' },
      { label: '💾 Сохранить', cmd: '/savemem' },
      { label: '📚 Лор', cmd: '/lore' },
      { label: '⬅️ Меню', cmd: '/menu' },
    ],
  },
};

const HELP_TEXT = [
  '🏙️ <b>Город · Кира · София</b>',
  '',
  '<b>Выбор собеседника:</b>',
  '🏙️ /city — вернуться к «Городу»',
  '💬 /char Кира — переписка с Кирой',
  '💬 /char София — переписка с Софией',
  '👤 /char — показать выбор персонажей',
  '⏭️ /proactive — ход персонажа прямо сейчас',
  '🤖 /auto on | off — автозаход раз в 5 минут (по умолчанию вкл.)',
  '❓ /who — кто сейчас на связи',
  '',
  '<b>Разделы «Города»:</b>',
  '🗺️ /map, /go &lt;место&gt;, /where, /here',
  '👥 /people, /info &lt;имя&gt;, /newchar [Имя | роль | характер] — создать нового жителя',
  '💬 /dialog, /join, /invite, /enddialog',
  '🕒 /time [+N | час | day] · 🎲 /event [номер] · 📖 /story',
  '💾 /mem, /savemem, /summary, /lore · 🔄 /menu',
  '',
  '<b>Фото и промты:</b>',
  '🖼️ /image &lt;описание&gt; — фото через «18 image generator 💋 🔥» в этот чат',
  '🔍 /prompt — промт последнего ответа (кнопка «🔍 Промт» есть на каждом ответе)',
  '🗑️ /del [N] — удалить последнее (или N последних) сообщение бота и свою команду; кнопки «🗑» и «🗑 Моё» — под каждым ответом',
  '🆕 /new [all] — начать диалог с начала: удалить старые сообщения из Telegram, очистить историю, лор и сводки; /lore [текст|clear] — лор чата',
  '🔄 /refreshchar — подтянуть актуальную карточку из gz; /loadchar <share-ссылка> — загрузить любого персонажа',
  '📅 /view — Кира: суммаризация переписки в скрытый лор',
  '⚡ /initiative, /resetproactive, /proactiveinfo — PROACTIVE ENGINE Софии',
  '',
  '👥 /general [Имя1, Имя2] — общий чат персонажей (личные диалоги хранятся отдельно)',
  'В режиме персонажа любой свободный текст — реплика ему.',
].join('\n');

const COMMAND_SECTION = {
  '/city': 'main', '/char': 'char', '/who': 'char', '/auto': 'char', '/proactive': 'char',
  '/general': 'char', '/group': 'char', '/общий': 'char',
  '/image': 'char', '/photo': 'char', '/img': 'char', '/prompt': 'char', '/view': 'char',
  '/initiative': 'char', '/resetproactive': 'char', '/proactiveinfo': 'char',
  '/new': 'char', '/newchat': 'char', '/reset': 'char', '/lore': 'char',
  '/refreshchar': 'char', '/reloadchar': 'char', '/loadchar': 'char',
  '/start': 'main', '/help': 'main', '/menu': 'main', '/section': 'main',
  '/map': 'map', '/go': 'map', '/where': 'map', '/here': 'map', '/open': 'map', '/close': 'map', '/loc': 'map',
  '/people': 'people', '/newchar': 'people', '/newchar2': 'people', '/info': 'people', '/catalog': 'people',
  '/dialog': 'dialog', '/say': 'dialog', '/join': 'dialog', '/invite': 'dialog', '/enddialog': 'dialog',
  '/event': 'event', '/afisha': 'event', '/time': 'time',
  '/story': 'story', '/scen': 'story',
  '/mem': 'memory', '/savemem': 'memory', '/summary': 'memory', '/lore': 'memory',
};
const CHAR_CONTROL_COMMANDS = new Set(['/city', '/char', '/who', '/auto', '/proactive', '/general', '/group', '/общий', '/start', '/help', '/menu', '/section']);
const CHARACTERS = {
  'кира': 'Кира',
  'софия': 'София',
  '18 image generator 💋 🔥': '18 image generator 💋 🔥',
  '18 image generator': '18 image generator 💋 🔥',
  'image generator': '18 image generator 💋 🔥',
  'генератор': '18 image generator 💋 🔥',
  'img': '18 image generator 💋 🔥',
  'image': '18 image generator 💋 🔥',
};
const IMAGE_COMMANDS = new Set(['/image', '/photo', '/img', '/фото', '/картинка']);
const CHAR_CONTROL_COMMANDS_EXTRA = new Set(['/prompt', '/view', '/initiative', '/resetproactive', '/proactiveinfo', '/new', '/newchat', '/reset', '/lore', '/refreshchar', '/reloadchar', '/loadchar']);
const MINI_LOCATIONS = ['Общежитие','Кампус','Университет','Библиотека','Школа','Бар','Кафе','Кино','Музей','Клуб','Рынок','Парк','Набережная','Пляж','Вокзал','Больница','Отель','Улица','Дом','Двор','Дача','Подвал','Крыша дома','Стадион','Ресторан','Магазин','Офис','Храм','Торговый центр','Актовый зал'];
const MINI_PEOPLE = ['Катя Римова','Амина Котова','Алина Соколова','Софья Громова','Артём Власов','Максим Орлов','Егор Лебедев','Полина Крылова','Дарья Миронова','Илья Морозов','Марина Волкова','Ксения Павлова','Кира','София'];
const MINI_EVENTS = ['Пьянка на пляже','Ночная велопрогулка','Шашлыки на пустыре','Караоке в подвале','День рождения в баре','Киносеанс на ангаре','Вечеринка на заброшке','День студента'];

function normalizeCommand(text) {
  const m = String(text || '').trim().match(/^\/([a-zA-Zа-яА-ЯёЁ0-9_]+)(?:\s|$)/);
  return m ? '/' + m[1].toLowerCase() : '';
}
function commandArg(text) {
  return String(text || '').trim().replace(/^\/[a-zA-Zа-яА-ЯёЁ0-9_]+\s*/, '').trim();
}
function escHtml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function cleanMemoryText(s) {
  return String(s ?? '')
    .split('\n')
    .filter(l => !/^\s*\//.test(l))
    .map(l => l.replace(/\/[\p{L}\d_]+/gu, '').replace(/[ \t]{2,}/g, ' ').trim())
    .filter(Boolean)
    .join(' ')
    .slice(0, 600);
}
function safeText(s, isHtml = false) {
  let out = String(s ?? '').trim();
  if (!isHtml) out = escHtml(out);
  if (out.length > MAX_TEXT) out = out.slice(0, MAX_TEXT - 1) + '…';
  return out || '…';
}
function corsHeaders(req) {
  const origin = req.headers.get('origin');
  const allowOrigin = origin && /^https:\/\/([a-z0-9-]+\.)?perchance\.org$/i.test(origin) ? origin : '*';
  return {
    'access-control-allow-origin': allowOrigin,
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type, authorization, x-bridge-token, x-telegram-bot-api-secret-token',
    'access-control-max-age': '86400',
    vary: 'Origin',
  };
}
function jsonResponse(req, data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...corsHeaders(req), ...extra } });
}
function withCors(req, res) {
  const h = new Headers(res.headers);
  for (const [k, v] of Object.entries(corsHeaders(req))) h.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}
function bearer(req) {
  const h = req.headers.get('authorization') || '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : (req.headers.get('x-bridge-token') || '').trim();
}
function checkToken(req, expected) {
  return !!expected && bearer(req) === expected;
}
async function tg(token, method, body = {}) {
  if (!token) return { ok: false, description: 'BOT_TOKEN not set' };
  try {
    const res = await fetch(TG_API + token + '/' + method, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(12000),
    });
    const data = await res.json();
    if (!data.ok) console.error('Telegram', method, data.description || data);
    return data;
  } catch (e) {
    console.error('Telegram', method, String(e));
    return { ok: false, description: String(e) };
  }
}
// Отправка сгенерированного фото через multipart (без публичного хостинга файла).
async function tgPhoto(token, chatId, photoBase64, { caption = '', replyMarkup = null } = {}) {
  if (!token) return { ok: false, description: 'BOT_TOKEN not set' };
  try {
    const bin = atob(String(photoBase64 || ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const fd = new FormData();
    fd.append('chat_id', chatId);
    fd.append('photo', new Blob([bytes], { type: 'image/jpeg' }), 'photo.jpg');
    if (caption) {
      fd.append('caption', safeText(caption, false));
      fd.append('parse_mode', 'HTML');
    }
    if (replyMarkup) fd.append('reply_markup', JSON.stringify(replyMarkup));
    const res = await fetch(TG_API + token + '/sendPhoto', { method: 'POST', body: fd, signal: AbortSignal.timeout(20000) });
    const data = await res.json();
    if (!data.ok) console.error('Telegram sendPhoto', data.description || data);
    return data;
  } catch (e) {
    console.error('Telegram sendPhoto', String(e));
    return { ok: false, description: String(e) };
  }
}

const KEYWORD_SECTIONS = [
  ['event', /событ\w*|афиш\w*|происшеств\w*|мероприят\w*|вечеринк\w*|фестивал\w*|бросок/iu],
  ['time', /(?<![\p{L}])(время|времени|час|часа|часов|утро|утром|день|днём|вечер|вечером|ночь|ночью|полночь|завтра)(?![\p{L}])|продвинуть|перевести\s+часы/iu],
  ['map', /карт|локац|перейт|переход|место|адрес|закрыт|открыт|войти|выйти|находиться|где\s+я|куда/i],
  ['dialog', /диалог|поговор|разговор|сказать|ответить|реплик|бесед/i],
  ['people', /люд|персон|жител|кто\s+есть|список|новый\s+герой/i],
  ['story', /сюжет|дальше|продолж|режиссёр|что\s+дальше/i],
  ['memory', /памят|сохран|сводк|итог|лорбук|запомни/i],
];
function detectSection(commandText, responseText = '', currentSection = 'main', mode = 'city') {
  if (mode === 'character') return 'char';
  const cmd = normalizeCommand(commandText);
  if (cmd === '/section') {
    const s = commandArg(commandText).toLowerCase();
    return SECTIONS[s] ? s : 'main';
  }
  if (COMMAND_SECTION[cmd]) return COMMAND_SECTION[cmd];
  const userText = commandArg(commandText) || String(commandText || '');
  for (const [section, re] of KEYWORD_SECTIONS) if (re.test(userText)) return section;
  for (const [section, re] of KEYWORD_SECTIONS) {
    if (section === 'time') continue;
    if (re.test(String(responseText || ''))) return section;
  }
  return SECTIONS[currentSection] && currentSection !== 'char' ? currentSection : 'main';
}
function escapeRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function mentions(text, name) {
  return !!name && new RegExp(`(?<![\\p{L}])${escapeRe(name)}(?![\\p{L}])`, 'iu').test(String(text || ''));
}
function dedupeButtons(buttons) {
  const seen = new Set(); const out = [];
  for (const b of buttons) {
    if (!b?.label || !b?.cmd) continue;
    const key = String(b.cmd).trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ label: String(b.label).slice(0, 58), cmd: String(b.cmd).slice(0, 180) });
  }
  return out;
}
function deriveButtons({ section = 'main', text = '', state = {}, extraButtons = [], mode = 'city', character = '' } = {}) {
  if (mode === 'general') {
    const buttons = [
      ...(extraButtons || []).slice(0, 4),
      { label: '🖼️ Фото', cmd: '/image ' + (commandArg(text).slice(0, 60) || 'селфи') },
      { label: '👥 Участники', cmd: '/general' },
      { label: '💬 Личный чат', cmd: '/char' },
      { label: '🆕 С начала', cmd: '/new' },
      { label: '🏙️ К Городу', cmd: '/city' },
      { label: '🔄 Меню', cmd: '/menu' },
    ];
    return dedupeButtons(buttons).slice(0, 10);
  }
  if (mode === 'character') {
    const buttons = [
      ...(extraButtons || []).slice(0, 5),
      { label: '🖼️ Фото', cmd: '/image ' + (commandArg(text).slice(0, 60) || 'селфи') },
      { label: '⏭️ Ход перса', cmd: '/proactive' },
      { label: '🆕 С начала', cmd: '/new' },
      { label: '👥 Общий чат', cmd: '/general' },
      { label: '👤 Сменить перса', cmd: '/char' },
      { label: '🏙️ К Городу', cmd: '/city' },
    ];
    if (/[?？]/.test(String(text || ''))) buttons.push({ label: '✅ Да', cmd: 'Да' }, { label: '❌ Нет', cmd: 'Нет' });
    buttons.push({ label: '🔄 Меню', cmd: '/menu' });
    return dedupeButtons(buttons).slice(0, 10);
  }
  const sec = SECTIONS[section] ? section : 'main';
  const response = String(text || '');
  const prioritised = []; const stateButtons = [];
  const baseQuick = [...(SECTIONS[sec].quick || [])];
  const locations = Array.isArray(state.locations) ? state.locations : [];
  const people = Array.isArray(state.people) ? state.people : [];
  const curPlace = String(state.place || '').toLowerCase();
  if (sec === 'map') {
    for (const loc of locations.slice(0, 6)) stateButtons.push({ label: (loc.toLowerCase() === curPlace ? '📍 ' : '🏛️ ') + loc, cmd: '/go ' + loc });
  }
  if (sec === 'people' || sec === 'dialog') {
    for (const p of people.slice(0, 6)) stateButtons.push({ label: '👤 ' + p, cmd: sec === 'dialog' ? '/dialog ' + p : '/info ' + p });
  }
  for (const loc of locations) if (mentions(response, loc)) prioritised.push({ label: '➡️ ' + loc, cmd: '/go ' + loc });
  for (const p of people) if (mentions(response, p)) prioritised.push({ label: '💬 ' + p, cmd: '/dialog ' + p });
  const mentioned = [...response.matchAll(/\/[a-zA-Zа-яА-ЯёЁ0-9_]+/g)].map(m => m[0])
    .filter(c => Object.prototype.hasOwnProperty.call(COMMAND_SECTION, c.toLowerCase())
      && !['/city', '/char', '/who', '/auto', '/proactive'].includes(c.toLowerCase())).slice(0, 2);
  for (const c of mentioned) prioritised.push({ label: '▶️ ' + c, cmd: c });
  if (/[?？]/.test(response)) prioritised.push({ label: '✅ Да', cmd: 'Да' }, { label: '❌ Нет', cmd: 'Нет' }, { label: '➡️ Продолжай', cmd: 'Продолжай' });
  const buttons = [...prioritised.slice(0, 4), ...baseQuick.slice(0, sec === 'main' ? 8 : 4), ...extraButtons, ...stateButtons];
  if (sec !== 'main' && !buttons.some(b => b.cmd === '/menu')) buttons.push({ label: '🔄 Меню', cmd: '/menu' });
  return dedupeButtons(buttons).slice(0, 10);
}
function telegramKeyboard(flatButtons, chatState) {
  const items = flatButtons.slice(0, 10);
  const registry = []; const rows = [];
  for (let i = 0; i < items.length; i += 2) {
    const row = [];
    for (const b of items.slice(i, i + 2)) {
      const idx = registry.length;
      registry.push(b.cmd);
      row.push({ text: b.label, callback_data: 'b:' + idx });
    }
    rows.push(row);
  }
  if (chatState) chatState.buttonsRegistry = registry;
  return { inline_keyboard: rows };
}
function withDeleteRow(keyboard, userMessageId = null) {
  const row = [{ text: '🗑 Удалить', callback_data: 'd:self' }];
  if (userMessageId) row.push({ text: '🗑 Моё', callback_data: 'du:' + userMessageId });
  return { inline_keyboard: [...(keyboard?.inline_keyboard || []), row] };
}
function trackBotMessage(st, messageId) {
  if (!messageId) return;
  if (!Array.isArray(st.botMessageIds)) st.botMessageIds = [];
  st.botMessageIds.push(Number(messageId));
  if (st.botMessageIds.length > 60) st.botMessageIds = st.botMessageIds.slice(-60);
  st.lastBotMessageId = Number(messageId);
}
function trackUserMessage(st, messageId) {
  if (!messageId) return;
  const id = Number(messageId);
  st.lastUserMessageId = id;
  if (!Array.isArray(st.recentUserMessageIds)) st.recentUserMessageIds = [];
  st.recentUserMessageIds.push(id);
  if (st.recentUserMessageIds.length > 20) st.recentUserMessageIds = st.recentUserMessageIds.slice(-20);
}
function trackMessageMemory(st, messageId, info) {
  if (!messageId) return;
  if (!st.messageMemory) st.messageMemory = {};
  st.messageMemory[Number(messageId)] = {
    messageId: Number(messageId),
    userText: cleanMemoryText(info.userText || ''),
    replyText: cleanMemoryText(info.replyText || ''),
    mode: info.mode || st.mode,
    character: info.character || st.character || '',
    ts: Date.now(),
  };
  const keys = Object.keys(st.messageMemory).map(Number).sort((a, b) => a - b);
  for (const k of keys.slice(0, -60)) delete st.messageMemory[k];
}
function trackUserMemory(st, messageId, info) {
  if (!messageId) return;
  if (!st.userMessageMemory) st.userMessageMemory = {};
  st.userMessageMemory[Number(messageId)] = {
    messageId: Number(messageId),
    userText: cleanMemoryText(info.userText || ''),
    mode: info.mode || st.mode,
    character: info.character || st.character || '',
    ts: Date.now(),
  };
  const keys = Object.keys(st.userMessageMemory).map(Number).sort((a, b) => a - b);
  for (const k of keys.slice(0, -30)) delete st.userMessageMemory[k];
}

// Локальная симуляция, пока мост не подключён (бот не молчит).
function respondLocally(commandText, st) {
  const raw = String(commandText || '').trim();
  const cmd = normalizeCommand(raw);
  const arg = commandArg(raw);
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  if (st.mode === 'character') {
    const who = st.character || 'Кира';
    if (who === 'Кира') {
      const lines = ['бля, опять ты 😏 ну давай, пиши, я на связи', 'сижу в опенспейсе, Марсик опять разнёс пакет с едой, а у меня дедлайн burning 🔥', 'ладно, дам тебе задание: придумай мне оправдание, почему я сегодня не пошла к Димке )))'];
      return { text: '💬 <b>Кира</b>: ' + pick(lines), section: 'char' };
    }
    const lines = ['Привет. Я София. Да, та самая, про которую Амина наверняка уже рассказала лишнего.', 'Слушай, а у тебя тоже бывают дни, когда рукав виноват во всём? 😌', 'Давай без давления, ок? Я тут просто поболтать.'];
    return { text: '💬 <b>София</b>: ' + pick(lines), section: 'char' };
  }
  if (st.mode === 'general') {
    const names = Array.isArray(st.generalParticipants) && st.generalParticipants.length ? st.generalParticipants : ['Кира', 'София'];
    const who = pick(names);
    const line = who === 'Кира'
      ? 'бля, опять ты 😏 ну давай, пиши, я на связи'
      : who === 'София' ? 'Привет. Я София. Да, та самая, про которую Амина наверняка уже рассказала лишнего.' : `Привет, тут ${who}.`;
    return { text: `👥 <b>Общий чат · ${escHtml(who)}</b>: ${line}`, section: 'char', isHtml: true };
  }
  if (!st.openPlaces?.length) st.openPlaces = [...MINI_LOCATIONS];
  if (!st.history) st.history = [];
  const clock = () => `День ${st.day}, ${String(st.hour).padStart(2, '0')}:00`;
  switch (cmd) {
    case '/help': case '/start': return { text: HELP_TEXT, section: 'main', isHtml: true };
    case '/menu': return { text: `🏙️ <b>Город</b> · ${clock()}\nВы здесь: <b>${escHtml(st.place)}</b>. Выберите собеседника или раздел.`, section: 'main', isHtml: true };
    case '/city': return { text: `🏙️ Вы в режиме «Город» · ${clock()}. Место: <b>${escHtml(st.place)}</b>`, section: 'main', isHtml: true };
    case '/who': return { text: `Сейчас на связи: <b>Город</b>. Кнопки /char Кира или /char София — переключиться.`, section: 'main', isHtml: true };
    case '/map': return { text: `🗺️ <b>Карта города</b> · ${clock()}\n📍 Вы: <b>${escHtml(st.place)}</b>\nЛокаций: ${MINI_LOCATIONS.length}. /go &lt;место&gt; — перейти.`, section: 'map', isHtml: true };
    case '/go': case '/loc': {
      const q = arg.toLowerCase();
      st.place = MINI_LOCATIONS.find(n => n.toLowerCase() === q) || MINI_LOCATIONS.find(n => n.toLowerCase().includes(q)) || pick(MINI_LOCATIONS);
      return { text: `🚶 Вы перешли в <b>${escHtml(st.place)}</b>. ${clock()}`, section: 'map', isHtml: true };
    }
    case '/where': return { text: `📍 Вы в «<b>${escHtml(st.place)}</b>» · ${clock()}`, section: 'map', isHtml: true };
    case '/here': return { text: `👥 В «${escHtml(st.place)}»: ${MINI_PEOPLE.slice(0, 8).join(', ')}. /dialog &lt;имя&gt; — заговорить.`, section: 'map', isHtml: true };
    case '/people': return { text: `👥 Жители: ${MINI_PEOPLE.join(', ')}${st.customPeople?.length ? ', ' + st.customPeople.map(p => p.name).join(', ') : ''}. /info <имя>, /newchar [Имя | роль | характер]`, section: 'people', isHtml: true };
    case '/newchar': case '/newchar2': {
      if (!Array.isArray(st.customPeople)) st.customPeople = [];
      if (!Array.isArray(st.knownPeople)) st.knownPeople = [];
      const parts = String(arg).split(/\s*[|—]\s*/).map(s => s.trim()).filter(Boolean);
      let name = parts[0] || '';
      if (!name) {
        for (let i = 0; i < 20; i++) {
          const c = `${pick(MINI_PEOPLE.map(n => n.split(' ')[0]))} ${pick(['Римова', 'Котова', 'Соколова', 'Власов', 'Орлов', 'Миронова', 'Белова', 'Морозов'])}`;
          if (!st.customPeople.some(p => p.name === c)) { name = c; break; }
        }
        name = name || 'Новый житель';
      }
      const role = parts[1] || 'житель города, 25 лет';
      const trait = parts[2] || 'любопытный, разговорчивый';
      let person = st.customPeople.find(p => p.name.toLowerCase() === name.toLowerCase());
      if (!person) {
        person = { name, role, trait, meet: `${st.place} 60%, ${st.place.toLowerCase() === 'улица' ? 'кафе 20%, парк 20%' : 'улица 20%, кафе 20%'}` };
        st.customPeople.push(person);
      }
      if (!st.knownPeople.includes(person.name)) st.knownPeople.push(person.name);
      return { text: `➕ <b>Создан новый персонаж: ${escHtml(person.name)}</b>\nРоль: ${escHtml(person.role)}\nХарактер: ${escHtml(person.trait)}\nВ сцене: ${st.knownPeople.map(escHtml).join(', ')}`, section: 'people', isHtml: true };
    }
    case '/time': {
      const a = arg.toLowerCase();
      if (/^day|день/.test(a)) st.day += 1;
      else if (/^\+\d+/.test(a)) st.hour += Number(a.match(/^\+(\d+)/)[1]);
      else if (/^\d+/.test(a)) st.hour = Number(a.match(/^(\d+)/)[1]);
      else st.hour += 1;
      while (st.hour >= 24) { st.hour -= 24; st.day += 1; }
      return { text: `🕒 ${clock()} · ${escHtml(st.place)}`, section: 'time', isHtml: true };
    }
    case '/event': return { text: `🎲 Событие из афиши: «${pick(MINI_EVENTS)}»\n${escHtml(st.place)} · ${clock()}`, section: 'event', isHtml: true };
    case '/story': return { text: `📖 ${escHtml(st.place)}, ${clock()}. ${escHtml(arg || 'Город готовит новый поворот событий.')}`, section: 'story', isHtml: true };
    case '/mem': case '/summary': return { text: `💾 Память: ${escHtml(st.place)} · ${clock()}. Полная JSON-память — в ${BASE_GENERATOR_URL}`, section: 'memory', isHtml: true };
    default: return { text: `🏙️ <b>${escHtml(st.place)}</b> · ${clock()}\nПодключите мост, чтобы «Город», Кира и София отвечали живой речью.`, section: 'main', isHtml: true };
  }
}

export class BridgeHub {
  constructor(state, env) {
    this.state = state; this.env = env;
    this._chain = Promise.resolve(); this._waiters = new Set();
  }
  async load() {
    if (this._loaded) return;
    const saved = await this.state.storage.get('state');
    this._data = saved && typeof saved === 'object' ? saved : { chats: {}, queue: [], inflight: {}, lastBridgePoll: 0, config: {} };
    if (!this._data.chats) this._data.chats = {};
    if (!this._data.queue) this._data.queue = [];
    if (!this._data.inflight) this._data.inflight = {};
    if (!this._data.config) this._data.config = {};
    for (const st of Object.values(this._data.chats)) {
      if (Array.isArray(st.history)) {
        st.history = st.history.filter(h => !(h.role === 'user' && normalizeCommand(h.text)))
          .map(h => ({ role: h.role, text: cleanMemoryText(h.text) })).filter(h => h.text).slice(-24);
      }
    }
    this._loaded = true;
  }
  async withState(fn) {
    const prev = this._chain;
    let release; this._chain = new Promise(r => (release = r));
    if (prev) await prev;
    try { await this.load(); const result = await fn(this._data); await this.state.storage.put('state', this._data); return result; }
    finally { release(); }
  }
  chat(chatId) {
    const id = String(chatId);
    if (!this._data.chats[id]) {
      this._data.chats[id] = {
        mode: 'city', character: '', auto: true, lastProactive: 0,
        section: 'main', place: 'Улица', hour: 14, day: 1,
        openPlaces: [...MINI_LOCATIONS], knownPeople: [], customPeople: [], dialog: null,
        generalParticipants: ['Кира', 'София'], generalSpeakerIdx: 0,
        history: [], lastResponse: '', buttonsRegistry: [], pendingMessageId: null, lastUpdate: Date.now(),
        lastActivity: Date.now(), lastSpeaker: 'ai', promptLog: {}, promptSeq: 0,
        botMessageIds: [], recentUserMessageIds: [], lastUserMessageId: null,
        messageMemory: {}, userMessageMemory: {},
        sofiaProactive: { aiCountSinceLast: 0, threshold: 12, countTotal: 0, lastType: null },
      };
    }
    const st = this._data.chats[id];
    if (!st.history) st.history = [];
    if (!st.promptLog) st.promptLog = {};
    if (!Array.isArray(st.botMessageIds)) st.botMessageIds = [];
    if (!Array.isArray(st.recentUserMessageIds)) st.recentUserMessageIds = [];
    if (!Array.isArray(st.customPeople)) st.customPeople = [];
    if (!Array.isArray(st.generalParticipants) || !st.generalParticipants.length) st.generalParticipants = ['Кира', 'София'];
    if (typeof st.generalSpeakerIdx !== 'number') st.generalSpeakerIdx = 0;
    if (!st.messageMemory) st.messageMemory = {};
    if (!st.userMessageMemory) st.userMessageMemory = {};
    if (!st.sofiaProactive) st.sofiaProactive = { aiCountSinceLast: 0, threshold: 12, countTotal: 0, lastType: null };
    return st;
  }
  _takeNextJob() {
    const job = this._data.queue.shift();
    if (job) this._data.inflight[job.id] = job;
    return job;
  }
  _flushWaiters() {
    for (const w of [...this._waiters]) {
      if (!this._data.queue.length) break;
      this._waiters.delete(w);
      w(this._takeNextJob());
    }
  }
  async poll(maxWaitMs = 22000) {
    let waiterPromise = null;
    await this.withState(() => {
      this._data.lastBridgePoll = Date.now();
      const stale = Date.now() - 60_000;
      for (const [id, job] of Object.entries(this._data.inflight)) {
        if ((job.ts || 0) < stale) { delete this._data.inflight[id]; this._data.queue.push(job); }
      }
      // Проактивные задачи старше 10 минут не посылаем — они уже не актуальны.
      this._data.queue = this._data.queue.filter(j => j.kind !== 'proactive' || Date.now() - (j.ts || 0) < 600_000);
      if (this._data.queue.length) return;
      waiterPromise = new Promise(resolve => {
        const w = job => resolve(job || null);
        this._waiters.add(w);
        setTimeout(() => { if (this._waiters.delete(w)) w(null); }, maxWaitMs);
      });
    });
    return waiterPromise ? await waiterPromise : await this.withState(() => this._takeNextJob() || null);
  }
  async deliver(chatId, text, { section, buttons, statePatch, isHtml = false, job = null, replaceMessageId = null, mode, character, prompt = '', promptMeta = null, photoBase64 = '', userMessageId = null } = {}) {
    const prepared = await this.withState(() => {
      const st = this.chat(chatId);
      if (mode) st.mode = mode;
      if (character) st.character = character;
      const finalSection = section && SECTIONS[section]
        ? section
        : detectSection(job?.text || '', text, st.section, st.mode);
      st.section = finalSection;
      st.lastResponse = text;
      st.lastUpdate = Date.now();
      if (statePatch && typeof statePatch === 'object') {
        for (const key of ['place', 'hour', 'day', 'openPlaces', 'knownPeople', 'dialog']) {
          if (statePatch[key] !== undefined) st[key] = statePatch[key];
        }
      }
      if (job) {
        const isCommand = !!normalizeCommand(job.text) || job.kind === 'proactive';
        if (!isCommand) {
          const cu = cleanMemoryText(job.text);
          if (cu) st.history.push({ role: 'user', text: cu });
          const cc = cleanMemoryText(text);
          if (cc) st.history.push({ role: 'city', text: cc });
        }
        if (st.history.length > 24) st.history = st.history.slice(-24);
        delete this._data.inflight[job.id];
      }
      st.lastActivity = Date.now();
      if (job || st.mode === 'character' || st.mode === 'general') st.lastSpeaker = 'ai';
      const flat = (Array.isArray(buttons) && buttons.length)
        ? buttons.slice(0, 10).map(b => ({ label: String(b.label || '').slice(0, 58), cmd: String(b.cmd || '').slice(0, 180) }))
        : deriveButtons({
          section: finalSection, text, mode: st.mode, character: st.character,
          state: { locations: st.mode === 'character' ? [] : st.openPlaces, people: st.mode === 'character' ? [] : st.knownPeople, place: st.place },
        });
      let promptId = 0;
      if (prompt) {
        promptId = (st.promptSeq || 0) + 1;
        st.promptSeq = promptId;
        st.promptLog[promptId] = { text: String(prompt).slice(0, 24000), meta: promptMeta || {}, ts: Date.now() };
        const keys = Object.keys(st.promptLog).map(Number).sort((a, b) => a - b);
        for (const k of keys.slice(0, -20)) delete st.promptLog[k];
      }
      const finalFlat = promptId ? [...flat.slice(0, 9), { label: '🔍 Промт', cmd: 'p:' + promptId }] : flat;
      const sourceUserId = job?.userMessageId || userMessageId || (!job && st.lastUserMessageId) || null;
      return {
        finalSection, flat: finalFlat,
        markup: withDeleteRow(telegramKeyboard(finalFlat, st), sourceUserId),
        targetId: replaceMessageId || null, sourceUserId,
      };
    });
    let res;
    if (photoBase64) {
      if (prepared.targetId) await tg(this.env.BOT_TOKEN, 'deleteMessage', { chat_id: chatId, message_id: prepared.targetId });
      res = await tgPhoto(this.env.BOT_TOKEN, chatId, photoBase64, {
        caption: text || '📸', replyMarkup: prepared.markup,
      });
      if (!res.ok && text) res = await this.deliver(chatId, text, { section: prepared.finalSection, buttons: prepared.flat.slice(0, -1), isHtml, mode, character, userMessageId: prepared.sourceUserId });
    } else {
      const body = { chat_id: chatId, text: safeText(text, isHtml), parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: prepared.markup };
      if (prepared.targetId) {
        res = await tg(this.env.BOT_TOKEN, 'editMessageText', { ...body, message_id: prepared.targetId });
        if (!res.ok) res = await tg(this.env.BOT_TOKEN, 'sendMessage', body);
      } else res = await tg(this.env.BOT_TOKEN, 'sendMessage', body);
    }
    const messageId = res?.result?.message_id || res?.messageId || prepared.targetId || null;
    await this.withState(() => {
      const s = this.chat(chatId);
      s.pendingMessageId = null;
      trackBotMessage(s, messageId);
      if (messageId) trackMessageMemory(s, messageId, {
        userText: job?.text || '', replyText: text, mode: s.mode, character: s.character,
      });
    });
    return { ok: !!res.ok, section: prepared.finalSection, buttons: prepared.flat.length, sent: !!res.ok, messageId };
  }
  async sendPrompt(chatId, id) {
    const entry = await this.withState(() => this.chat(chatId).promptLog?.[String(id)] || null);
    if (!entry?.text) return this.deliver(chatId, 'Промт для этого сообщения уже вытеснен из истории (хранятся последние 20).', { section: 'char' });
    const head = entry.meta?.label ? `<b>🔍 Промт · ${escHtml(entry.meta.label)}</b>` : '<b>🔍 Что отправлено модели</b>';
    const info = entry.meta?.tokens ? `\n≈${Number(entry.meta.tokens)} токенов` : '';
    const full = `${head}${info}\n<pre>${escHtml(entry.text).slice(0, 3800)}</pre>`;
    const res = await tg(this.env.BOT_TOKEN, 'sendMessage', {
      chat_id: chatId, text: full, parse_mode: 'HTML', disable_web_page_preview: true,
      reply_markup: withDeleteRow({ inline_keyboard: [] }),
    });
    if (res?.result?.message_id) await this.withState(() => trackBotMessage(this.chat(chatId), res.result.message_id));
    return res;
  }
  async enqueue(chatId, text, { mode, character, kind = 'message', userMessageId = null, resetScope = '', start = false } = {}) {
    const st = this.chat(chatId);
    if (userMessageId) trackUserMemory(st, userMessageId, { userText: text, mode: mode || st.mode, character: character || st.character });
    const job = {
      id: crypto.randomUUID(), chatId, text,
      mode: mode || st.mode, character: character || st.character,
      section: st.mode === 'character' ? 'char' : detectSection(text, '', st.section),
      kind, ts: Date.now(), placeholderId: null, userMessageId, resetScope, start,
    };
    const placeholder = await tg(this.env.BOT_TOKEN, 'sendMessage', {
      chat_id: chatId, text: kind === 'image' ? '⏳ Фото генерируется…' : (kind === 'proactive' || kind === 'greeting') ? '⏳ Пишет…' : '⏳ Город отвечает…', disable_web_page_preview: true,
    });
    if (placeholder.ok && placeholder.result?.message_id) job.placeholderId = placeholder.result.message_id;
    await this.withState(() => { this._data.queue.push(job); this._flushWaiters(); });
    return { queued: true, jobId: job.id };
  }
  async handleUpdate(update) {
    if (update.callback_query) {
      const cq = update.callback_query;
      const chatId = String(cq.message?.chat?.id ?? cq.from?.id);
      let commandText = '';
      const data = String(cq.data || '');
      if (data.startsWith('d:') || data.startsWith('du:')) {
        const answer = await this.deleteCallback(chatId, data, cq.message?.message_id);
        return tg(this.env.BOT_TOKEN, 'answerCallbackQuery', {
          callback_query_id: cq.id,
          ...(answer.ok ? {} : { text: answer.error || 'Не удалось удалить (нужны права или сообщение старше 48 ч)' }),
        });
      }
      await tg(this.env.BOT_TOKEN, 'answerCallbackQuery', { callback_query_id: cq.id });
      await tg(this.env.BOT_TOKEN, 'editMessageReplyMarkup', { chat_id: chatId, message_id: cq.message?.message_id, reply_markup: { inline_keyboard: [] } });
      if (data.startsWith('p:')) {
        return this.sendPrompt(chatId, data.slice(2));
      } else if (data.startsWith('b:')) {
        const idx = Number(data.slice(2));
        commandText = await this.withState(() => this.chat(chatId).buttonsRegistry?.[idx] || '/menu');
      } else commandText = data.startsWith('s:') ? '/section ' + data.slice(2) : '/menu';
      if (commandText.startsWith('p:')) return this.sendPrompt(chatId, commandText.slice(2));
      return this.handleText(chatId, commandText || '/menu');
    }
    const msg = update.message || update.edited_message;
    if (!msg?.chat) return { ignored: true };
    const chatId = String(msg.chat.id);
    const text = String(msg.text || msg.caption || '').trim();
    if (!text) return this.deliver(chatId, 'Напишите текст или нажмите кнопку.', { section: 'main' });
    return this.handleText(chatId, text, msg.message_id);
  }
  async deleteCallback(chatId, data, callbackMessageId) {
    const st = await this.withState(() => ({ ...this.chat(chatId) }));
    const isUser = data.startsWith('du:');
    const target = isUser ? Number(data.slice(3)) : (data === 'd:self' ? Number(callbackMessageId) : Number(data.slice(2)));
    const allowed = isUser ? st.recentUserMessageIds.includes(target) : (st.botMessageIds.includes(target) || target === st.lastBotMessageId);
    if (!allowed || !target) return { ok: false, error: 'Сообщение уже удалено или недоступно' };
    const res = await tg(this.env.BOT_TOKEN, 'deleteMessage', { chat_id: chatId, message_id: target });
    if (res.ok) {
      const forget = await this.withState(() => {
        const s = this.chat(chatId);
        s.botMessageIds = s.botMessageIds.filter(id => id !== target);
        s.recentUserMessageIds = s.recentUserMessageIds.filter(id => id !== target);
        if (s.lastBotMessageId === target) s.lastBotMessageId = s.botMessageIds.slice(-1)[0] || null;
        const entry = isUser ? s.userMessageMemory?.[target] : s.messageMemory?.[target];
        if (isUser) delete s.userMessageMemory?.[target]; else delete s.messageMemory?.[target];
        return entry ? [entry] : [];
      });
      await this.enqueueForget(chatId, forget);
    }
    return { ok: !!res.ok, error: res.description };
  }
  async enqueueForget(chatId, forget) {
    const list = (forget || []).filter(f => f && (f.userText || f.replyText));
    if (!list.length) return;
    await this.withState(() => {
      const s = this.chat(chatId);
      const texts = new Set(list.flatMap(f => [f.userText, f.replyText]).map(cleanMemoryText).filter(Boolean));
      if (texts.size) s.history = (s.history || []).filter(h => !texts.has(cleanMemoryText(h.text)));
      this._data.queue.push({ id: crypto.randomUUID(), chatId, kind: 'forget', forget: list, ts: Date.now() });
      this._flushWaiters();
    });
  }
  // При начале диалога удаляем старые сообщения из Telegram и из памяти воркера,
  // чтобы персонаж начал с самого начала, без прошлой переписки и лора.
  async clearChatMessages(chatId) {
    const ids = await this.withState(() => {
      const s = this.chat(chatId);
      const set = new Set([...s.botMessageIds, ...s.recentUserMessageIds]);
      if (s.lastUserMessageId) set.add(s.lastUserMessageId);
      if (s.lastBotMessageId) set.add(s.lastBotMessageId);
      return [...set];
    });
    let deleted = 0;
    for (const id of ids) {
      const r = await tg(this.env.BOT_TOKEN, 'deleteMessage', { chat_id: chatId, message_id: id });
      if (r.ok) deleted++;
    }
    await this.withState(() => {
      const s = this.chat(chatId);
      s.history = [];
      s.botMessageIds = [];
      s.recentUserMessageIds = [];
      s.lastBotMessageId = null;
      s.lastUserMessageId = null;
      s.pendingMessageId = null;
      s.messageMemory = {};
      s.userMessageMemory = {};
      s.promptLog = {};
      s.promptSeq = 0;
      s.sofiaProactive = { aiCountSinceLast: 0, threshold: 12, countTotal: 0, lastType: null };
      s.lastActivity = Date.now();
    });
    return deleted;
  }
  async handleText(chatId, text, userMessageId = null) {
    const cmd = normalizeCommand(text);
    const arg = commandArg(text);
    const st = await this.withState(() => ({ ...this.chat(chatId) }));
    if (userMessageId) await this.withState(() => {
      const s = this.chat(chatId);
      trackUserMessage(s, userMessageId);
      trackUserMemory(s, userMessageId, { userText: text, mode: s.mode, character: s.character });
    });
    if (!cmd) await this.withState(() => {
      const s = this.chat(chatId);
      s.lastActivity = Date.now();
      s.lastSpeaker = 'user';
    });

    if (cmd === '/del' || cmd === '/delete') {
      const n = Math.min(Math.max(parseInt(arg, 10) || 1, 1), 20);
      const ids = await this.withState(() => {
        const s = this.chat(chatId);
        return { bot: (s.botMessageIds || []).slice(-n), user: userMessageId };
      });
      const deletedIds = [];
      let deleted = 0;
      for (const id of ids.bot) {
        const r = await tg(this.env.BOT_TOKEN, 'deleteMessage', { chat_id: chatId, message_id: id });
        if (r.ok) { deleted++; deletedIds.push(id); }
      }
      if (ids.user) {
        const r = await tg(this.env.BOT_TOKEN, 'deleteMessage', { chat_id: chatId, message_id: ids.user });
        if (r.ok) deletedIds.push(ids.user);
      }
      if (!deleted && !ids.user) return this.deliver(chatId, 'Нечего удалять (или сообщения старше 48 часов).', { section: 'char' });
      const forget = await this.withState(() => {
        const s = this.chat(chatId);
        s.botMessageIds = s.botMessageIds.filter(id => !ids.bot.includes(id));
        s.lastBotMessageId = s.botMessageIds.slice(-1)[0] || null;
        const list = deletedIds.map(id => (s.messageMemory?.[id] || s.userMessageMemory?.[id] || null)).filter(Boolean);
        for (const id of deletedIds) { delete s.messageMemory?.[id]; delete s.userMessageMemory?.[id]; }
        s.recentUserMessageIds = s.recentUserMessageIds.filter(id => !deletedIds.includes(id));
        return list;
      });
      await this.enqueueForget(chatId, forget);
      return { ok: true, deleted };
    }

    if (cmd === '/prompt') {
      const last = await this.withState(() => {
        const s = this.chat(chatId);
        const key = Math.max(...Object.keys(s.promptLog || {}).map(Number), 0);
        return s.promptLog?.[key] ? { key, text: s.promptLog[key].text } : null;
      });
      if (!last?.text) return this.deliver(chatId, 'Промт пока не сохранялся — дождитесь ответа моста.', { section: 'char' });
      return this.sendPrompt(chatId, last.key);
    }

    if (cmd === '/start' || cmd === '/help') return this.deliver(chatId, HELP_TEXT, { section: 'main', isHtml: true });
    if (cmd === '/menu') {
      const cur = await this.withState(() => { const s = this.chat(chatId); s.section = 'main'; return s; });
      const label = cur.mode === 'general'
        ? `👥 <b>Общий чат</b>: ${(cur.generalParticipants || ['Кира', 'София']).map(escHtml).join(', ')}.`
        : cur.mode === 'character' ? `💬 <b>${escHtml(cur.character || 'персонаж')}</b> на связи.` : `🏙️ <b>Город</b> · ${cur.place}`;
      return this.deliver(chatId, `${label}\nВыберите собеседника или раздел:`, { section: 'main', isHtml: true, mode: cur.mode, character: cur.character });
    }
    if (cmd === '/section' && SECTIONS[arg.toLowerCase()]) {
      return this.deliver(chatId, `Раздел: <b>${SECTIONS[arg.toLowerCase()].title}</b>`, { section: arg.toLowerCase(), isHtml: true });
    }
    if (cmd === '/city') {
      const cur = await this.withState(() => { const s = this.chat(chatId); s.mode = 'city'; s.character = ''; s.section = 'main'; return s; });
      return this.deliver(chatId, `🏙️ Вы вернулись к <b>Городу</b>. ${cur.place}`, { section: 'main', isHtml: true, mode: 'city', character: '' });
    }
    if (cmd === '/who') {
      return this.deliver(chatId, st.mode === 'general'
        ? `👥 <b>Общий чат</b>: ${(st.generalParticipants || ['Кира', 'София']).map(escHtml).join(', ')}. Личные диалоги не смешиваются. /char <имя> — личный чат, /city — к Городу.`
        : st.mode === 'character'
          ? `Сейчас на связи: <b>${escHtml(st.character)}</b>. Автозаход раз в 5 мин: ${st.auto ? 'вкл' : 'выкл'}. /general — общий чат, /city — к Городу.`
          : `Сейчас на связи: <b>Город</b>. /char Кира, /char София или /general — общий чат.`,
        { section: st.mode === 'city' ? 'main' : 'char', isHtml: true, mode: st.mode, character: st.character });
    }
    if (cmd === '/general' || cmd === '/group' || cmd === '/общий') {
      const parts = arg.trim().split(/[,;]|\s+и\s+|\s+/).map(s => s.trim()).filter(Boolean).slice(0, 6);
      const s = await this.withState(() => {
        const c = this.chat(chatId);
        c.mode = 'general'; c.section = 'char'; c.lastActivity = Date.now();
        if (parts.length) c.generalParticipants = parts;
        if (!Array.isArray(c.generalParticipants) || !c.generalParticipants.length) c.generalParticipants = ['Кира', 'София'];
        return { ...c };
      });
      return this.deliver(chatId, `👥 <b>Общий чат</b>: ${s.generalParticipants.map(escHtml).join(', ')}.\nОбщий контекст здесь свой; личные диалоги каждого персонажа хранятся отдельно. Пишите свободно (отвечает следующий участник) или упомяните @имя. /char <имя> — личный чат, /general <Имя1, Имя2> — сменить состав.`, {
        section: 'char', isHtml: true, mode: 'general', character: '',
      });
    }
    if (cmd === '/auto') {
      const on = !/^off|0|выкл/i.test(arg);
      const cur = await this.withState(() => { const s = this.chat(chatId); s.auto = on; return s; });
      return this.deliver(chatId, `🤖 Автозаход персонажа раз в 5 минут: <b>${on ? 'включён' : 'выключен'}</b>.`, { section: 'char', isHtml: true, mode: cur.mode, character: cur.character });
    }
    if (cmd === '/char') {
      if (/^https?:\/\/\S+[?&](?:data|char)=/i.test(arg)) {
        return this.enqueue(chatId, text, { mode: st.mode, character: st.character, kind: 'charload', userMessageId });
      }
      const key = arg.trim().toLowerCase();
      const name = CHARACTERS[key];
      const dynamicName = !name && /^[\p{L}\d_\s\-]{2,60}$/u.test(arg.trim()) ? arg.trim() : null;
      if (!name && !dynamicName) {
        return this.deliver(chatId, '💬 <b>Выберите персонажа:</b>\n/char Кира — дерзкая SMM-менеджерка, 24\n/char София — подруга Амины, 18, саркастичная\n🖼️ /char генератор — «18 image generator 💋 🔥»\n\n/city — вернуться к «Городу».', {
          section: 'main', isHtml: true,
          buttons: [
            { label: '💬 Кира', cmd: '/char Кира' },
            { label: '💬 София', cmd: '/char София' },
            { label: '🖼️ Генератор фото', cmd: '/char генератор' },
            { label: '👥 Общий чат', cmd: '/general' },
            { label: '🏙️ Город', cmd: '/city' },
            { label: '🔄 Меню', cmd: '/menu' },
          ],
        });
      }
      const chosen = name || dynamicName;
      await this.withState(() => { const s = this.chat(chatId); s.mode = 'character'; s.character = chosen; s.section = 'char'; s.lastActivity = Date.now(); });
      if (st.mode !== 'general') await this.clearChatMessages(chatId);
      const offline = await this.withState(() => Date.now() - (this._data.lastBridgePoll || 0) > BRIDGE_OFFLINE_MS);
      if (offline) {
        const local = respondLocally('', await this.withState(() => this.chat(chatId)));
        return this.deliver(chatId, `Переключено на <b>${escHtml(chosen)}</b>.\n${local.text.replace(/^💬 <b>[^<]+<\/b>: /, '')}`, { section: 'char', isHtml: true, mode: 'character', character: chosen });
      }
      if (chosen === '18 image generator 💋 🔥') {
        return this.deliver(chatId, '🖼️ <b>18 image generator 💋 🔥</b> на связи. Опишите фото — сгенерирую и пришлю сюда.\nПример: /image рыжая девушка в кафе у окна, вечерний свет', { section: 'char', isHtml: true, mode: 'character', character: chosen });
      }
      return this.enqueue(chatId, `(приветствие: напиши первой в образе ${chosen})`, { mode: 'character', character: chosen, kind: 'greeting', start: true });
    }
    if (cmd === '/proactive') {
      const cur = await this.withState(() => this.chat(chatId));
      if (cur.mode !== 'character' && cur.mode !== 'general') return this.deliver(chatId, 'Сначала выберите персонажа: /char Кира, /char София или /general.', { section: 'main' });
      const offline = await this.withState(() => Date.now() - (this._data.lastBridgePoll || 0) > BRIDGE_OFFLINE_MS);
      if (offline) {
        const local = respondLocally('', cur);
        return this.deliver(chatId, local.text, { section: 'char', isHtml: true, mode: cur.mode, character: cur.character });
      }
      return this.enqueue(chatId, '(проактивный ход: напиши первой)', { mode: cur.mode, character: cur.character, kind: 'proactive', userMessageId });
    }

    if (cmd === '/new' || cmd === '/newchat' || cmd === '/reset') {
      await this.clearChatMessages(chatId);
      const offline = await this.withState(() => Date.now() - (this._data.lastBridgePoll || 0) > BRIDGE_OFFLINE_MS);
      if (offline) {
        return this.deliver(chatId, '🆕 Старые сообщения удалены, память очищена (локальный режим воркера).', { section: 'char' });
      }
      await this.withState(() => {
        const s = this.chat(chatId);
        s.history = []; s.messageMemory = {}; s.userMessageMemory = {};
      });
      return this.enqueue(chatId, text, {
        mode: st.mode, character: st.character,
        kind: st.mode === 'character' && st.character !== '18 image generator 💋 🔥' ? 'greeting' : 'reset',
        start: st.mode === 'character' && st.character !== '18 image generator 💋 🔥',
        resetScope: st.mode === 'general' ? 'general' : 'all', userMessageId: null,
      });
    }
    if (cmd === '/lore') {
      const offline = await this.withState(() => Date.now() - (this._data.lastBridgePoll || 0) > BRIDGE_OFFLINE_MS);
      if (offline) return this.deliver(chatId, '📚 Лор доступен при подключённом мосте Perchance.', { section: 'char' });
      return this.enqueue(chatId, text, { mode: st.mode, character: st.character, kind: 'lore', userMessageId });
    }
    if (cmd === '/refreshchar' || cmd === '/reloadchar' || cmd === '/loadchar' || (cmd === '/char' && /^https?:\/\//i.test(arg))) {
      if (cmd === '/loadchar' && !/^https?:\/\/\S+[?&](?:data|char)=/i.test(arg)) {
        return this.deliver(chatId, 'Укажите share-ссылку ai-character-chat с параметром ?data=...gz', { section: 'char' });
      }
      return this.enqueue(chatId, text, { mode: st.mode, character: st.character, kind: 'charload', userMessageId });
    }

    const current = await this.withState(() => this.chat(chatId));
    const offline = await this.withState(() => Date.now() - (this._data.lastBridgePoll || 0) > BRIDGE_OFFLINE_MS);
    if (IMAGE_COMMANDS.has(cmd)) {
      if (offline) return this.deliver(chatId, 'Для генерации фото нужна открытая вкладка моста (Perchance).', { section: 'char' });
      return this.enqueue(chatId, text, { mode: current.mode, character: current.character, kind: 'image', userMessageId });
    }
    const isCharMessage = (current.mode === 'character' || current.mode === 'general')
      && (!cmd || (!CHAR_CONTROL_COMMANDS.has(cmd) && !CHAR_CONTROL_COMMANDS_EXTRA.has(cmd) && !IMAGE_COMMANDS.has(cmd)));
    if (offline) {
      const local = respondLocally(text, current);
      return this.deliver(chatId, local.text, { section: local.section || (isCharMessage ? 'char' : local.section), isHtml: true, mode: current.mode, character: current.character });
    }
    return this.enqueue(chatId, text, { mode: current.mode, character: current.character, kind: 'message', userMessageId });
  }
  async submitResult(payload) {
    const jobId = String(payload?.jobId || '');
    if (!jobId) return { ok: false, error: 'jobId required' };
    const job = await this.withState(() => this._data.inflight[jobId] || this._data.queue.find(j => j.id === jobId) || null);
    if (!job) return { ok: false, error: 'unknown or already answered jobId' };
    const text = String(payload.text || '').trim();
    if (!text) return { ok: false, error: 'empty text' };
    const section = payload.section || (job.mode === 'character' ? 'char' : detectSection(job.text, text, 'main', 'city'));
    if (payload.charProactive && typeof payload.charProactive === 'object') {
      await this.withState(() => {
        const s = this.chat(job.chatId);
        s.sofiaProactive = {
          aiCountSinceLast: Number(payload.charProactive.aiCountSinceLast) || 0,
          threshold: Number(payload.charProactive.threshold) || 12,
          countTotal: Number(payload.charProactive.countTotal) || 0,
          lastType: payload.charProactive.lastType || null,
        };
      });
    }
    return this.deliver(job.chatId, text, {
      section, buttons: payload.buttons, statePatch: payload.state, isHtml: false, job,
      mode: job.mode, character: job.character, replaceMessageId: job.placeholderId || null,
      prompt: payload.prompt || '', promptMeta: payload.promptMeta || null,
      photoBase64: payload.photoBase64 || '',
      userMessageId: job.userMessageId || null,
    });
  }
  async deleteMessages(body) {
    const chatId = String(body?.chatId || '');
    if (!chatId) return { ok: false, error: 'chatId required' };
    const st = await this.withState(() => this.chat(chatId));
    const deleted = [];
    const tryDelete = async (id, allowed) => {
      const n = Number(id);
      if (!n || !allowed.includes(n) || deleted.includes(n)) return;
      const res = await tg(this.env.BOT_TOKEN, 'deleteMessage', { chat_id: chatId, message_id: n });
      if (res.ok) deleted.push(n);
    };
    if (body.botMessageId) await tryDelete(body.botMessageId, st.botMessageIds);
    if (body.userMessageId) await tryDelete(body.userMessageId, st.recentUserMessageIds);
    if (deleted.length) {
      const forget = await this.withState(() => {
        const s = this.chat(chatId);
        s.botMessageIds = s.botMessageIds.filter(id => !deleted.includes(id));
        s.recentUserMessageIds = s.recentUserMessageIds.filter(id => !deleted.includes(id));
        s.lastBotMessageId = s.botMessageIds.slice(-1)[0] || null;
        const list = deleted.map(id => (s.messageMemory?.[id] || s.userMessageMemory?.[id] || null)).filter(Boolean);
        for (const id of deleted) { delete s.messageMemory?.[id]; delete s.userMessageMemory?.[id]; }
        return list;
      });
      await this.enqueueForget(chatId, forget);
    }
    return { ok: true, deleted };
  }
  // Решения проактивности из customCode карточек (Кира: /view-движок; София: PROACTIVE ENGINE v3.2).
  shouldProactive(st, now) {
    const who = st.character || '';
    if (/18 image generator/i.test(who)) return false;
    const minutes = (now - (st.lastActivity || now)) / 60000;
    if (who === 'Кира') {
      // CONFIG.proactive из customCode Киры
      const isFinished = st.lastSpeaker === 'ai' && minutes > 5;
      let probability = 0;
      if (isFinished) {
        if (minutes >= 16 * 60) probability = 1.00;
        else if (minutes >= 30) probability = 0.20;
      } else {
        if (minutes >= 60) probability = 1.00;
        else if (minutes >= 5) probability = 0.20;
      }
      return Math.random() < probability;
    }
    if (who === 'София') {
      const P = st.sofiaProactive || { aiCountSinceLast: 0, threshold: 12 };
      // canFire(): последнее сообщение не от игрока, счётчик реплик достиг порога
      return st.lastSpeaker !== 'user' && P.aiCountSinceLast >= (P.threshold || 12);
    }
    return true;
  }
  async tick() {
    const offline = await this.withState(() => Date.now() - (this._data.lastBridgePoll || 0) > BRIDGE_OFFLINE_MS);
    const result = [];
    const now = Date.now();
    for (const [chatId, st] of Object.entries(this._data.chats || {})) {
      if (st.mode !== 'character' || st.auto === false) continue;
      if (!this.shouldProactive(st, now)) continue;
      if (now - (st.lastProactive || 0) < 4 * 60 * 1000) continue;
      const pendingProactive = this._data.queue.some(j => j.chatId === chatId && j.kind === 'proactive');
      if (pendingProactive) continue;
      await this.withState(() => {
        const s = this.chat(chatId);
        s.lastProactive = now;
        if (s.sofiaProactive) {
          s.sofiaProactive.aiCountSinceLast = 0;
          s.sofiaProactive.threshold = Math.max(8, Math.round(15 - (69 / 100) * 5) + Math.floor(Math.random() * 3) - 1);
        }
      });
      if (offline) {
        const local = respondLocally('', st);
        await this.deliver(chatId, local.text, { section: 'char', isHtml: true, mode: 'character', character: st.character });
        result.push({ chatId, via: 'local' });
      } else {
        await this.enqueue(chatId, '(проактивный ход: напиши первой)', { mode: 'character', character: st.character, kind: 'proactive' });
        result.push({ chatId, via: 'bridge' });
      }
    }
    return { ok: true, triggered: result };
  }
  async getState(req) {
    const url = new URL(req.url);
    if (req.method === 'POST') {
      const body = await req.json().catch(() => ({}));
      if (body.action === 'reset' && body.chatId) {
        await this.withState(() => { delete this._data.chats[String(body.chatId)]; });
        return { ok: true };
      }
      if (body.action === 'forceBridge') {
        await this.withState(() => { this._data.lastBridgePoll = Date.now(); });
        return { ok: true };
      }
      return { ok: false, error: 'unknown action' };
    }
    await this.load();
    const chatId = url.searchParams.get('chatId');
    const chats = chatId ? { [chatId]: this._data.chats[chatId] || null } : this._data.chats;
    return {
      ok: true,
      bridgeConnected: Date.now() - (this._data.lastBridgePoll || 0) < BRIDGE_OFFLINE_MS,
      queueLength: this._data.queue.length,
      inflight: Object.keys(this._data.inflight).length,
      inflightJobs: Object.values(this._data.inflight).map(j => ({ id: j.id, text: j.text, chatId: j.chatId, mode: j.mode, character: j.character, kind: j.kind, ts: j.ts })),
      chatCount: Object.keys(this._data.chats).length,
      chats,
    };
  }
  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === '/api/config' && request.method === 'GET') {
      await this.load();
      return jsonResponse(request, { ok: true, bridgeGenerator: this._data.config.bridgeGenerator || DEFAULT_BRIDGE_GENERATOR });
    }
    if (path === '/api/config' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      if (body.bridgeGenerator) {
        await this.withState(() => { this._data.config.bridgeGenerator = String(body.bridgeGenerator).trim(); });
      }
      return jsonResponse(request, { ok: true, bridgeGenerator: this._data.config.bridgeGenerator || DEFAULT_BRIDGE_GENERATOR });
    }
    if (path === '/api/poll' && request.method === 'GET') {
      const waitSec = Number(url.searchParams.get('wait') || 22);
      const waitMs = Math.min(Math.max(Number.isFinite(waitSec) ? waitSec : 22, 1), 25) * 1000;
      return jsonResponse(request, { ok: true, job: await this.poll(waitMs) }, 200, { 'cache-control': 'no-store' });
    }
    if (path === '/api/result' && request.method === 'POST') {
      const r = await this.submitResult(await request.json().catch(() => ({})));
      return jsonResponse(request, r, r.ok ? 200 : 400);
    }
    if (path === '/api/delete' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      return jsonResponse(request, await this.deleteMessages(body));
    }
    if (path === '/api/tick' && request.method === 'POST') return jsonResponse(request, await this.tick());
    if (path === '/cron' && request.method === 'POST') return jsonResponse(request, await this.tick());
    if (path === '/api/state') return jsonResponse(request, await this.getState(request));
    if (path === '/telegram/webhook' && request.method === 'POST') {
      return jsonResponse(request, await this.handleUpdate(await request.json().catch(() => ({}))));
    }
    return jsonResponse(request, { ok: false, error: 'not found' }, 404);
  }
}

function panelHtml(generatorName) {
  const gen = escHtml(generatorName || DEFAULT_BRIDGE_GENERATOR);
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Город · Кира · София — Telegram мост</title>
<style>html,body{margin:0;height:100%;background:#0c0f18;color:#e8eaf0;font:13px system-ui,sans-serif}header{height:34px;display:flex;align-items:center;gap:10px;padding:0 12px;background:#10131a;border-bottom:1px solid #2c3650}header b{flex:1}header a{color:#9fb4ff}iframe{width:100%;height:calc(100% - 34px);border:0;display:block}</style></head><body>
<header><b>🏙️ Город · Кира · София — Telegram мост</b><span>держите эту вкладку открытой</span><a href="https://perchance.org/${gen}" target="_blank" rel="noopener">открыть напрямую ↗</a></header>
<iframe src="https://null.perchance.org/${gen}" title="Perchance bridge" allow="clipboard-write"></iframe>
</body></html>`;
}

export default {
  async scheduled(event, env, ctx) {
    const stub = env.HUB.get(env.HUB.idFromName('main'));
    ctx.waitUntil(stub.fetch(new Request('https://hub/cron', { method: 'POST' })).then(r => r.text()).catch(e => console.error('cron', e)));
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(request) });

    if (path === '/' && request.method === 'GET' && (request.headers.get('accept') || '').includes('text/html')) {
      const cfgRes = await env.HUB.get(env.HUB.idFromName('main')).fetch(new Request('https://hub/api/config'));
      const cfg = await cfgRes.json().catch(() => ({}));
      return new Response(panelHtml(cfg.bridgeGenerator || DEFAULT_BRIDGE_GENERATOR), {
        headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
      });
    }
    if (path === '/' && request.method === 'GET') {
      return jsonResponse(request, {
        ok: true, service: 'gorod-telegram-bridge', panel: url.origin + '/',
        baseGenerator: BASE_GENERATOR_URL,
    endpoints: ['/telegram/webhook', '/api/poll', '/api/result', '/api/state', '/api/tick', '/setup'],
      });
    }
    if (path === '/setup' && request.method === 'POST') {
      if (!checkToken(request, env.ADMIN_TOKEN || env.BRIDGE_TOKEN)) return jsonResponse(request, { ok: false, error: 'unauthorized' }, 401);
      const body = await request.json().catch(() => ({}));
      const webhookUrl = body.webhookUrl || (url.origin + '/telegram/webhook');
      if (body.bridgeGenerator) {
        await env.HUB.get(env.HUB.idFromName('main')).fetch(new Request('https://hub/api/config', {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ bridgeGenerator: body.bridgeGenerator }),
        }));
      }
      const setWebhook = await tg(env.BOT_TOKEN, 'setWebhook', {
        url: webhookUrl, secret_token: env.WEBHOOK_SECRET,
        allowed_updates: ['message', 'callback_query'], drop_pending_updates: !!body.dropPending,
      });
      const commands = [
        { command: 'start', description: 'Начать / меню' },
        { command: 'char', description: 'Выбрать: Кира / София' },
        { command: 'general', description: 'Общий чат персонажей' },
        { command: 'city', description: 'Вернуться к «Городу»' },
        { command: 'proactive', description: 'Ход персонажа сейчас' },
        { command: 'auto', description: 'Автозаход раз в 5 мин on/off' },
        { command: 'who', description: 'Кто на связи' },
        { command: 'image', description: 'Сгенерировать фото в чат' },
        { command: 'photo', description: 'Сгенерировать фото в чат' },
        { command: 'prompt', description: 'Промт последнего ответа' },
        { command: 'del', description: 'Удалить последние сообщения' },
        { command: 'new', description: 'Новый диалог с пустой памятью' },
        { command: 'lore', description: 'Лор чата: показать / добавить / clear' },
        { command: 'refreshchar', description: 'Подтянуть актуальную карточку перса' },
        { command: 'map', description: 'Карта города' },
        { command: 'people', description: 'Жители города' },
        { command: 'event', description: 'Событие из афиши' },
        { command: 'time', description: 'Время в городе' },
        { command: 'help', description: 'Все команды' },
      ];
      const setCommands = await tg(env.BOT_TOKEN, 'setMyCommands', { commands });
      const info = await tg(env.BOT_TOKEN, 'getWebhookInfo');
      return jsonResponse(request, { ok: setWebhook.ok && setCommands.ok, webhookUrl, setWebhook, setCommands, info });
    }
    if (path === '/telegram/webhook' && request.method === 'POST') {
      const secret = request.headers.get('x-telegram-bot-api-secret-token');
      if (!env.WEBHOOK_SECRET || secret !== env.WEBHOOK_SECRET) return jsonResponse(request, { ok: false, error: 'invalid secret token' }, 403);
      const update = await request.json().catch(() => ({}));
      ctx.waitUntil(
        env.HUB.get(env.HUB.idFromName('main')).fetch(new Request('https://hub/telegram/webhook', {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(update),
        })).then(r => r.text()).catch(e => console.error('hub error', e))
      );
      return jsonResponse(request, { ok: true });
    }
    if ((path.startsWith('/api/') || path === '/cron') && checkToken(request, env.BRIDGE_TOKEN || env.ADMIN_TOKEN)) {
      return withCors(request, await env.HUB.get(env.HUB.idFromName('main')).fetch(request));
    }
    if (path.startsWith('/api/') || path === '/cron') return jsonResponse(request, { ok: false, error: 'unauthorized' }, 401);
    return jsonResponse(request, { ok: false, error: 'not found' }, 404);
  },
};

function panelHtml(generatorName) {
  const gen = escHtml(generatorName || DEFAULT_BRIDGE_GENERATOR);
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Город · Кира · София — Telegram мост</title>
<style>html,body{margin:0;height:100%;background:#0c0f18;color:#e8eaf0;font:13px system-ui,sans-serif}header{height:34px;display:flex;align-items:center;gap:10px;padding:0 12px;background:#10131a;border-bottom:1px solid #2c3650}header b{flex:1}header a{color:#9fb4ff}iframe{width:100%;height:calc(100% - 34px);border:0;display:block}</style></head><body>
<header><b>🏙️ Город · Кира · София — Telegram мост</b><span>держите эту вкладку открытой</span><a href="https://perchance.org/${gen}" target="_blank" rel="noopener">открыть напрямую ↗</a></header>
<iframe src="https://null.perchance.org/${gen}" title="Perchance bridge" allow="clipboard-write"></iframe>
</body></html>`;
}

export default {
  async scheduled(event, env, ctx) {
    const stub = env.HUB.get(env.HUB.idFromName('main'));
    ctx.waitUntil(stub.fetch(new Request('https://hub/cron', { method: 'POST' })).then(r => r.text()).catch(e => console.error('cron', e)));
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(request) });

    if (path === '/' && request.method === 'GET' && (request.headers.get('accept') || '').includes('text/html')) {
      const cfgRes = await env.HUB.get(env.HUB.idFromName('main')).fetch(new Request('https://hub/api/config'));
      const cfg = await cfgRes.json().catch(() => ({}));
      return new Response(panelHtml(cfg.bridgeGenerator || DEFAULT_BRIDGE_GENERATOR), {
        headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
      });
    }
    if (path === '/' && request.method === 'GET') {
      return jsonResponse(request, {
        ok: true, service: 'gorod-telegram-bridge', panel: url.origin + '/',
        baseGenerator: BASE_GENERATOR_URL,
    endpoints: ['/telegram/webhook', '/api/poll', '/api/result', '/api/state', '/api/tick', '/setup'],
      });
    }
    if (path === '/setup' && request.method === 'POST') {
      if (!checkToken(request, env.ADMIN_TOKEN || env.BRIDGE_TOKEN)) return jsonResponse(request, { ok: false, error: 'unauthorized' }, 401);
      const body = await request.json().catch(() => ({}));
      const webhookUrl = body.webhookUrl || (url.origin + '/telegram/webhook');
      if (body.bridgeGenerator) {
nd: 'lore', description: 'Лор чата: показать / добавить / clear' },
        { command: 'refreshchar', description: 'Подтянуть актуальную карточку перса' },
        { command: 'map', description: 'Карта города' },
        { command: 'people', description: 'Жители города' },
        { command: 'event', description: 'Событие из афиши' },
        { command: 'time', description: 'Время в городе' },
        { command: 'help', description: 'Все команды' },
      ];
      const setCommands = await tg(env.BOT_TOKEN, 'setMyCommands', { commands });
      const info = await tg(env.BOT_TOKEN, 'getWebhookInfo');
      return jsonResponse(request, { ok: setWebhook.ok && setCommands.ok, webhookUrl, setWebhook, setCommands, info });
    }
    if (path === '/telegram/webhook' && request.method === 'POST') {
      const secret = request.headers.get('x-telegram-bot-api-secret-token');
      if (!env.WEBHOOK_SECRET || secret !== env.WEBHOOK_SECRET) return jsonResponse(request, { ok: false, error: 'invalid secret token' }, 403);
      const update = await request.json().catch(() => ({}));
      ctx.waitUntil(
        env.HUB.get(env.HUB.idFromName('main')).fetch(new Request('https://hub/telegram/webhook', {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(update),
        })).then(r => r.text()).catch(e => console.error('hub error', e))
      );
      return jsonResponse(request, { ok: true });
    }
    if ((path.startsWith('/api/') || path === '/cron') && checkToken(request, env.BRIDGE_TOKEN || env.ADMIN_TOKEN)) {
      return withCors(request, await env.HUB.get(env.HUB.idFromName('main')).fetch(request));
    }
    if (path.startsWith('/api/') || path === '/cron') return jsonResponse(request, { ok: false, error: 'unauthorized' }, 401);
    return jsonResponse(request, { ok: false, error: 'not found' }, 404);
  },
};

