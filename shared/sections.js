// Единый источник правды для разделов, команд и кнопок «Город».
// Используется и Cloudflare Worker, и Perchance-генератором моста (ESM).

export const BASE_GENERATOR_URL = 'https://perchance.org/8q91f25mcn';

export const SECTIONS = {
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
      { label: '📖 Сюжет', cmd: '/story' },
      { label: '💾 Память', cmd: '/mem' },
      { label: '❓ Команды', cmd: '/help' },
    ],
  },
  char: {
    title: '💬 Персонаж',
    quick: [
      { label: '🆕 С начала', cmd: '/new' },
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
  catalog: {
    title: '🌐 Каталог персонажей',
    quick: [
      { label: '🔍 Поиск', cmd: '/catalog' },
      { label: '👥 Люди', cmd: '/people' },
      { label: '⬅️ Меню', cmd: '/menu' },
    ],
  },
  model: {
    title: '🤖 Модель',
    quick: [
      { label: '⚙️ Модели', cmd: '/model' },
      { label: '❓ Команды', cmd: '/help' },
      { label: '⬅️ Меню', cmd: '/menu' },
    ],
  },
  image: {
    title: '🖼️ Изображения',
    quick: [
      { label: '🖼️ Картинка', cmd: '/image' },
      { label: '😊 Портрет', cmd: '/face' },
      { label: '⬅️ Меню', cmd: '/menu' },
    ],
  },
};

export const HELP_TEXT = [
  '🏙️ <b>Город</b> — Telegram-клиент чата «Город».',
  '',
  'Кнопки меняются в зависимости от раздела и последнего ответа.',
  '',
  '<b>Разделы:</b>',
  '🗺️ /map — карта, /go &lt;место&gt;, /where, /here',
  '👥 /people — жители, /info &lt;имя&gt;, /newchar [Имя | роль | характер] — создать нового жителя',
  '💬 /dialog &lt;имена&gt;, /join &lt;имя&gt;, /invite &lt;место&gt;, /enddialog',
  '🕒 /time [+N | час | day] — время',
  '🎲 /event [номер] — событие из афиши',
  '📖 /story [направление] — режиссёр сюжета',
  '💾 /mem, /savemem, /summary, /lore — память',
  '🖼️ /image, /face — изображения',
  '🔄 /menu — главное меню',
  '',
  'Просто напишите свободный текст — Город ответит по ходу истории.',
].join('\n');

const COMMAND_SECTION = {
  '/city': 'main', '/char': 'char', '/who': 'char', '/auto': 'char', '/proactive': 'char',
  '/start': 'main', '/help': 'main', '/menu': 'main', '/section': 'main', '/cancel': 'main',
  '/map': 'map', '/go': 'map', '/where': 'map', '/here': 'map', '/open': 'map', '/close': 'map', '/loc': 'map',
  '/people': 'people', '/newchar': 'people', '/newchar2': 'people', '/info': 'people', '/catalog': 'catalog',
  '/dialog': 'dialog', '/say': 'dialog', '/join': 'dialog', '/invite': 'dialog', '/enddialog': 'dialog',
  '/event': 'event', '/afisha': 'event',
  '/time': 'time',
  '/story': 'story', '/scen': 'story',
  '/mem': 'memory', '/savemem': 'memory', '/summary': 'memory', '/lore': 'memory',
  '/model': 'model',
  '/image': 'image', '/face': 'image', '/imagesex': 'image',
};

export function normalizeCommand(text) {
  const s = String(text || '').trim();
  const m = s.match(/^\/([a-zA-Zа-яА-ЯёЁ0-9_]+)(?:\s|$)/);
  return m ? '/' + m[1].toLowerCase() : '';
}

export function commandArg(text) {
  return String(text || '').trim().replace(/^\/[a-zA-Zа-яА-ЯёЁ0-9_]+\s*/, '').trim();
}

const KEYWORD_SECTIONS = [
  ['event', /событ\w*|афиш\w*|происшеств\w*|мероприят\w*|вечеринк\w*|фестивал\w*|бросок/iu],
  ['time', /(?<![\p{L}])(время|времени|час|часа|часов|утро|утром|день|днём|вечер|вечером|ночь|ночью|полночь|завтра)(?![\p{L}])|продвинуть|перевести\s+часы/iu],
  ['map', /карт|локац|перейт|переход|место|адрес|закрыт|открыт|войти|выйти|находиться|где\s+я|куда/i],
  ['dialog', /диалог|поговор|разговор|сказать|ответить|реплик|бесед|завершить\s+диалог/i],
  ['people', /люд|персон|жител|кто\s+есть|список|новый\s+герой|выбрать\s+персонажа/i],
  ['story', /сюжет|дальше|продолж|режиссёр|что\s+дальше|ход\s+истории/i],
  ['memory', /памят|сохран|сводк|итог|лорбук|запомни/i],
];

export function detectSection(commandText, responseText = '', currentSection = 'main', mode = 'city') {
  if (mode === 'character') return 'char';
  const cmd = normalizeCommand(commandText);
  if (cmd === '/section') {
    const s = commandArg(commandText).toLowerCase();
    return SECTIONS[s] ? s : 'main';
  }
  if (COMMAND_SECTION[cmd]) return COMMAND_SECTION[cmd];

  const userText = commandArg(commandText) || String(commandText || '');
  for (const [section, re] of KEYWORD_SECTIONS) {
    if (re.test(userText)) return section;
  }
  for (const [section, re] of KEYWORD_SECTIONS) {
    if (section === 'time') continue; // упоминание времени суток в прозе не переключает раздел
    if (re.test(String(responseText || ''))) return section;
  }
  if (/диалог\s+заверш|расстал|попрощал|разошлись/i.test(String(responseText || ''))) return 'main';
  return SECTIONS[currentSection] ? currentSection : 'main';
}

function dedupeButtons(buttons) {
  const seen = new Set();
  const out = [];
  for (const b of buttons) {
    if (!b || !b.label || !b.cmd) continue;
    const key = String(b.cmd).trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ label: String(b.label).slice(0, 58), cmd: String(b.cmd).slice(0, 180) });
  }
  return out;
}

function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function mentions(text, name) {
  if (!name) return false;
  return new RegExp(`(?<![\\p{L}])${escapeRe(name)}(?![\\p{L}])`, 'iu').test(text);
}

/**
 * Строит список кнопок для Telegram inline_keyboard.
 * Зависит от раздела, текста ответа и состояния мира.
 * Возвращает плоский массив {label, cmd}; Worker сам разбивает его на строки по 2.
 */
export function deriveButtons({ section = 'main', text = '', state = {}, extraButtons = [], mode = 'city' } = {}) {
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
  const prioritised = [];
  const stateButtons = [];
  const baseQuick = [...(SECTIONS[sec].quick || [])];

  // Контекстные кнопки из состояния мира (локации / персоны).
  const locations = Array.isArray(state.locations) ? state.locations : [];
  const people = Array.isArray(state.people) ? state.people : [];
  const curPlace = String(state.place || '').toLowerCase();
  const openPlaces = Array.isArray(state.openPlaces) ? state.openPlaces.map(x => String(x).toLowerCase()) : null;

  if (sec === 'map' || (sec === 'main' && /карт|локац|место/i.test(response))) {
    const near = locations.filter(l => l && (String(l).toLowerCase() === curPlace || !openPlaces || openPlaces.includes(String(l).toLowerCase())));
    for (const loc of (near.length ? near : locations).slice(0, 6)) {
      stateButtons.push({ label: (String(loc).toLowerCase() === curPlace ? '📍 ' : '🏛️ ') + loc, cmd: '/go ' + loc });
    }
  }
  if (sec === 'people' || sec === 'dialog') {
    for (const p of people.slice(0, 6)) {
      stateButtons.push({ label: '👤 ' + p, cmd: sec === 'dialog' ? '/dialog ' + p : '/info ' + p });
    }
  }

  // Упоминания локаций и имён прямо в ответе Города → быстрые действия.
  for (const loc of locations) {
    if (loc && mentions(response, loc)) {
      prioritised.push({ label: '➡️ ' + loc, cmd: '/go ' + loc });
    }
// Единый источник правды для разделов, команд и кнопок «Город».
// Используется и Cloudflare Worker, и Perchance-генератором моста (ESM).

export const BASE_GENERATOR_URL = 'https://perchance.org/8q91f25mcn';

export  SECTIONS = {
  main: {
    title: '🏙️ Главное меню',
    quick: [
      { label: '🏙️ Город', cmd: '/city' },
      { label: '💬 Кира', cmd: '/char Кира' },
      { label: '💬 София', cmd: '/char София' },
      { label: '👥 Общий чат', cmd: '/general' },
      { label: '🗺️ Карта', cmd: '/map' },
      { label: '👥 Люди', cmd: '/people' },
      { label: '🎲 Событие', cmd: '/event' },
      { label: '🕒 Время', cmd: '/time' },
      { label: '📖 Сюжет', cmd: '/story' },
      { label: '💾 Память', cmd: '/mem' },
      { label: '❓ Команды', cmd: '/help' },
    ],
  },
  char: {
    title: '💬 Персонаж',
    quick: [
      { label: '🆕 С начала', cmd: '/new' },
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
  catalog: {
    title: '🌐 Каталог персонажей',
    quick: [
      { label: '🔍 Поиск', cmd: '/catalog' },
      { label: '👥 Люди', cmd: '/people' },
      { label: '⬅️ Меню', cmd: '/menu' },
    ],
  },
  model: {
    title: '🤖 Модель',
    quick: [
      { label: '⚙️ Модели', cmd: '/model' },
      { label: '❓ Команды', cmd: '/help' },
      { label: '⬅️ Меню', cmd: '/menu' },
    ],
  },
  image: {
    title: '🖼️ Изображения',
    quick: [
      { label: '🖼️ Картинка', cmd: '/image' },
      { label: '😊 Портрет', cmd: '/face' },
      { label: '⬅️ Меню', cmd: '/menu' },
    ],
  },
};

export const HELP_TEXT = [
  '🏙️ <b>Город</b> — Telegram-клиент чата «Город».',
  '',
  'Кнопки меняются в зависимости от раздела и последнего ответа.',
  '',
  '<b>Разделы:</b>',
  '🗺️ /map — карта, /go &lt;место&gt;, /where, /here',
  '👥 /people — жители, /info &lt;имя&gt;, /newchar [Имя | роль | характер] — создать нового жителя',
  '💬 /dialog &lt;имена&gt;, /join &lt;имя&gt;, /invite &lt;место&gt;, /enddialog',
  '🕒 /time [+N | час | day] — время',
  '🎲 /event [номер] — событие из афиши',
  '📖 /story [направление] — режиссёр сюжета',
  '💾 /mem, /savemem, /summary, /lore — память',
  '🖼️ /image, /face — изображения',
  '👥 /general [Имя1, Имя2] — общий чат персонажей (личные диалоги хранятся отдельно)',
  '🔄 /menu — главное меню',
  '',
  'Просто напишите свободный текст — Город ответит по ходу истории.',
].join('\n');

const COMMAND_SECTION = {
  '/city': 'main', '/char': 'char', '/who': 'char', '/auto': 'char', '/proactive': 'char',
  '/general': 'char', '/group': 'char', '/общий': 'char',
  '/start': 'main', '/help': 'main', '/menu': 'main', '/section': 'main', '/cancel': 'main',
  '/map': 'map', '/go': 'map', '/where': 'map', '/here': 'map', '/open': 'map', '/close': 'map', '/loc': 'map',
  '/people': 'people', '/newchar': 'people', '/newchar2': 'people', '/info': 'people', '/catalog': 'catalog',
  '/dialog': 'dialog', '/say': 'dialog', '/join': 'dialog', '/invite': 'dialog', '/enddialog': 'dialog',
  '/event': 'event', '/afisha': 'event',
  '/time': 'time',
  '/story': 'story', '/scen': 'story',
  '/mem': 'memory', '/savemem': 'memory', '/summary': 'memory', '/lore': 'memory',
  '/model': 'model',
  '/image': 'image', '/face': 'image', '/imagesex': 'image',
};

export function normalizeCommand(text) {
  const s = String(text || '').trim();
  const m = s.match(/^\/([a-zA-Zа-яА-ЯёЁ0-9_]+)(?:\s|$)/);
  return m ? '/' + m[1].toLowerCase() : '';
}

export function commandArg(text) {
  return String(text || '').trim().replace(/^\/[a-zA-Zа-яА-ЯёЁ0-9_]+\s*/, '').trim();
}

const KEYWORD_SECTIONS = [
  ['event', /событ\w*|афиш\w*|происшеств\w*|мероприят\w*|вечеринк\w*|фестивал\w*|бросок/iu],
  ['time', /(?<![\p{L}])(время|времени|час|часа|часов|утро|утром|день|днём|вечер|вечером|ночь|ночью|полночь|завтра)(?![\p{L}])|продвинуть|перевести\s+часы/iu],
  ['map', /карт|локац|перейт|переход|место|адрес|закрыт|открыт|войти|выйти|находиться|где\s+я|куда/i],
  ['dialog', /диалог|поговор|разговор|сказать|ответить|реплик|бесед|завершить\s+диалог/i],
  ['people', /люд|персон|жител|кто\s+есть|список|новый\s+герой|выбрать\s+персонажа/i],
  ['story', /сюжет|дальше|продолж|режиссёр|что\s+дальше|ход\s+истории/i],
  ['memory', /памят|сохран|сводк|итог|лорбук|запомни/i],
];

export function detectSection(commandText, responseText = '', currentSection = 'main', mode = 'city') {
  if (mode === 'character') return 'char';
  const cmd = normalizeCommand(commandText);
  if (cmd === '/section') {
    const s = commandArg(commandText).toLowerCase();
    return SECTIONS[s] ? s : 'main';
  }
  if (COMMAND_SECTION[cmd]) return COMMAND_SECTION[cmd];

  const userText = commandArg(commandText) || String(commandText || '');
  for (const [section, re] of KEYWORD_SECTIONS) {
    if (re.test(userText)) return section;
  }
  for (const [section, re] of KEYWORD_SECTIONS) {
    if (section === 'time') continue; // упоминание времени суток в прозе не переключает раздел
    if (re.test(String(responseText || ''))) return section;
  }
  if (/диалог\s+заверш|расстал|попрощал|разошлись/i.test(String(responseText || ''))) return 'main';
  return SECTIONS[currentSection] ? currentSection : 'main';
}

function dedupeButtons(buttons) {
  const seen = new Set();
  const out = [];
  for (const b of buttons) {
    if (!b || !b.label || !b.cmd) continue;
    const key = String(b.cmd).trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ label: String(b.label).slice(0, 58), cmd: String(b.cmd).slice(0, 180) });
  }
  return out;
}

function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function mentions(text, name) {
  if (!name) return false;
  return new RegExp(`(?<![\\p{L}])${escapeRe(name)}(?![\\p{L}])`, 'iu').test(text);
}

/**
 * Строит список кнопок для Telegram inline_keyboard.
 * Зависит от раздела, текста ответа и состояния мира.
 * Возвращает плоский массив {label, cmd}; Worker сам разбивает его на строки по 2.
 */
export function deriveButtons({ section = 'main', text = '', state = {}, extraButtons = [], mode = 'city' } = {}) {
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
  const prioritised = [];
  const stateButtons = [];
  const baseQuick = [...(SECTIONS[sec].quick || [])];

  // Контекстные кнопки из состояния мира (локации / персоны).
  const locations = Array.isArray(state.locations) ? state.locations : [];
  const people = Array.isArray(state.people) ? state.people : [];
  const curPlace = String(state.place || '').toLowerCase();
  const openPlaces = Array.isArray(state.openPlaces) ? state.openPlaces.map(x => String(x).toLowerCase()) : null;

  if (sec === 'map' || (sec === 'main' && /карт|локац|место/i.test(response))) {
    const near = locations.filter(l => l && (String(l).toLowerCase() === curPlace || !openPlaces || openPlaces.includes(String(l).toLowerCase())));
    for (const loc of (near.length ? near : locations).slice(0, 6)) {
      stateButtons.push({ label: (String(loc).toLowerCase() === curPlace ? '📍 ' : '🏛️ ') + loc, cmd: '/go ' + loc });
    }
  }
  if (sec === 'people' || sec === 'dialog') {
    for (const p of people.slice(0, 6)) {
      stateButtons.push({ label: '👤 ' + p, cmd: sec === 'dialog' ? '/dialog ' + p : '/info ' + p });
    }
  }

  // Упоминания локаций и имён прямо в ответе Города → быстрые действия.
  for (const loc of locations) {
    if (loc && mentions(response, loc)) {
      prioritised.push({ label: '➡️ ' + loc, cmd: '/go ' + loc });
    }
  }
  for (const p of people) {
    if (p && mentions(response, p)) {
      prioritised.push({ label: '💬 ' + p, cmd: '/dialog ' + p });
    }
  }

  // Команды, которые Город предложил в тексте ответа.
  const mentionedCommands = [...response.matchAll(/\/[a-zA-Zа-яА-ЯёЁ0-9_]+(?:\s+[^\n.,;!?]{1,40})?/g)]
    .map(m => m[0].trim())
    .filter(c => Object.prototype.hasOwnProperty.call(COMMAND_SECTION, normalizeCommand(c)))
    .filter(c => !['/city', '/char', '/who', '/auto', '/proactive'].includes(normalizeCommand(c)))
    .slice(0, 2);
  for (const c of mentionedCommands) prioritised.push({ label: '▶️ ' + c.slice(0, 42), cmd: c });

  // Вопрос от персонажа → быстрые ответы.
  if (/[?？]/.test(response)) {
    prioritised.push({ label: '✅ Да', cmd: 'Да' });
    prioritised.push({ label: '❌ Нет', cmd: 'Нет' });
    prioritised.push({ label: '➡️ Продолжай', cmd: 'Продолжай' });
  }

  const buttons = [
    ...prioritised.slice(0, 4),
    ...baseQuick.slice(0, sec === 'main' ? 7 : 4),
    ...extraButtons,
    ...stateButtons,
  ];
  if (sec !== 'main' && !buttons.some(b => b.cmd === '/menu')) {
    buttons.push({ label: '🔄 Меню', cmd: '/menu' });
  }

  return dedupeButtons(buttons).slice(0, 10);
}

export function telegramKeyboard(flatButtons, chatState) {
  const items = flatButtons.slice(0, 10);
  const registry = [];
  const rows = [];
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

tons).slice(0, 10);
}

export function telegramKeyboard(flatButtons, chatState) {
  const items = flatButtons.slice(0, 10);
  const registry = [];
  const rows = [];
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
