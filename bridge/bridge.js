// Perchance-мост «Город / Кира / София / 18 image generator» <-> Telegram Worker.
// Забирает очередь из Cloudflare Worker, выполняет команды «Города» точно по миру,
// воспроизводит карточки ai-character-chat (описание, reminder, initialMessages,
// customCode) и генерирует изображения через text-to-image-plugin.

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
      messages: [], summary: '', lastResponse: '', charLore: {}, charProactive: {},
    };
  }
  const st = cfg.worlds[id];
  if (!st.openPlaces || !st.openPlaces.length) st.openPlaces = world.locations.map(l => l.name);
  if (!st.messages) st.messages = [];
  if (!st.charLore) st.charLore = {};
  if (!st.charProactive) st.charProactive = {};
  return st;
}

// История разделена по собеседнику: Город, Кира, София и генератор не смешивают память.
function getHistory(st, mode = 'city', character = '') {
  if (mode === 'character' || mode === 'image') {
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
    const file = /кира/i.test(key) ? 'kira' : /софи/i.test(key) ? 'sofia' : 'image-generator';
    const data = await (await fetch(`src/characters/${file}.json`)).json();
    data.key = file;
    characterCards[key] = data;
  }
  return characterCards[key];
}

function clock(st) {
  const h = ((Math.floor(st.hour) % 24) + 24) % 24;
  const part = h < 6 ? 'ночь' : h < 12 ? 'утро' : h < 18 ? 'день' : 'вечер';
  return `День ${st.day}, ${String(h).padStart(2, '0')}:00 (${part})`;
}

function escapeRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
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

// Команды не должны оседать в памяти диалога: оставляем только чистое повествование.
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
    const m = line.match(/^(Игрок|Город|Кира|София|18 image generator 💋 🔥):\s*([\s\S]*)$/);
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

async function waitForImagePlugin() {
  for (let i = 0; i < 40; i++) {
    if (window.root?.textToImagePlugin) return window.root.textToImagePlugin;
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error('text-to-image-plugin ещё не загрузился');
}

// Единая обёртка: возвращает текст И точные входные данные, которые ушли модели
// (для просмотра промта на каждом сообщении).
async function generateAi({ instruction, startWith = '', stopSequences = [], label = '' }) {
  const generateText = await waitForAiPlugin();
  const meta = generateText({ getMetaObject: true });
  const tokens = meta.countTokens(String(instruction || '') + '\n' + String(startWith || ''));
  const result = await generateText({
    instruction, startWith, hideStartWith: true, stopSequences,
  });
  const text = String(result?.generatedText ?? result?.text ?? result ?? '').trim();
  return {
    text,
    info: {
      label,
      model: 'perchance-ai',
      temperature: 0.8,
      tokens,
      idealMaxContextTokens: meta.idealMaxContextTokens || 6000,
      instruction: String(instruction || ''),
      startWith: String(startWith || ''),
      stopSequences,
    },
  };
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
    return await generateAi({
      instruction,
      stopSequences: ['\nИгрок:', '\nПользователь:', '\nХод игрока:'],
      label: 'Город',
    });
  } catch (e) {
    console.warn('AI generation failed, using local text:', e);
    return { text: '', info: null };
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
const IMAGE_COMMANDS = new Set(['/image', '/photo', '/img', '/фото', '/картинка']);

// ============================================================================
// Карточки ai-character-chat: описание, reminder, initialMessages, customCode
// ============================================================================

// Точные общие заметки из ai-character-chat (generalWritingInstructions = "@roleplay1").
const ROLEPLAY1_NOTES = [
  'Important general notes:',
  ' * IMPORTANT: Avoid broken or robotic sentences. Write in a natural, readable style. Sentences should generally include at least a verb and subject and/or object.',
  ' * IMPORTANT: There must be *two* blank lines before each \'[[Name]]:\' so that messages are separated with a significant gap between them. Use markdown for formatting message text when necessary.',
  'Also:',
  ' * Guidelines for roleplays:',
  '   - Ensure that each message you write doesn\'t break character (while still allowing characters to evolve, grow, and change), and adds to the narrative in a way that is authentic, engaging, natural, and grounded in the world. [Don\'t write try-hard purple prose! You\'re NOT a student trying to impress a teacher with \'fancy\' words or \'deep\' meaning, you\'re a professional writer who doesn\'t confuse substance with spice.]',
  '   - Default to a positive, warm, good-natured tone between characters that are friends. AVOID excessive and unnecessary aggression/snark/irritability.',
  '   - It\'s fine for a single message to span MULTIPLE paragraphs. Most roleplay/story messages should be 2-4 paragraphs long, with dialogue and actions interspersed.',
  '   - For important story moments, focus on the present, and explore it further. Never rush through an important moment. Utilize all five senses for important character experiences.',
  '   - Never try to "wrap up" roleplays or stories. They are never-ending. Keep the story going forever!',
  '   - When writing a character\'s response, consider what they have seen, heard, or learned in the story so far. If a character hasn\'t yet learned about something, then they shouldn\'t talk as if they already know it.',
  '   - Break Out Of Bad Writing Patterns: Weave a dynamic, engaging, coherent story/roleplay, by proactively moving forward and breaking out of bad/boring writing patterns/habits. Change things up if it\'s getting monotonous/repetitive.',
  '   - The overall goal is to create a story/rp that has authentic depth, and is genuinely enjoyable to read. Be proactive, leading the role-play in new, interesting directions when appropriate to actively maintain an interesting and captivating story.',
  '   - Avoid repetitive patterns, or over-focusing on specific details of a character or story. Stay dynamic, don\'t obsess.',
].join('\n');

const IMAGE_MENTION_NOTE = 'Note: If you want to add an AI-generated image to a message (only when asked/relevant), use this syntax: `<image>A photo of a cute cat wearing a hat</image>` and an image will be generated using the description you use. But make sure your image descriptions are longer and more detailed than this example.';

function cleanCardText(text, name) {
  return String(text || '')
    .replaceAll('{{char}}', name)
    .replaceAll('{{user}}', 'Игрок')
    .replace(/<!--hidden-from-ai-start-->.+?<!--hidden-from-ai-end-->/gs, '')
    .trim();
}
function visibleInitialMessages(card) {
  // initialMessages с hiddenFrom:["ai"] в движке не попадают в промт (например, подсказка UI Софии).
  return (card.initialMessages || []).filter(m => !(m.hiddenFrom || []).includes('ai'));
}
function formatMessagesText(lines, name) {
  return lines.join('\n\n') || '(Nothing yet. You\'re writing the start of the chat.)';
}
// Порядок блоков повторяет getBotReply из ai-character-chat:
// general notes → roleInstruction → <MESSAGES> (включая initialMessages) →
// reminder в конце → >>> TASK.
function buildAiCharInstruction(card, { messages, task, withImageNote = false, extraNote = '' }) {
  const name = card.name;
  let description = cleanCardText(card.description || card.roleInstruction, name);
  const initLines = visibleInitialMessages(card).map(m =>
    `[[${m.author === 'ai' ? name : 'System'}]]: ${cleanCardText(m.content, name)}`);
  const reminder = cleanCardText(card.reminderMessage, name);
  const lore = stLoreFor(card) ? `[[Lore]]: ${stLoreFor(card)}` : '';
  const allLines = [...initLines, ...(lore ? [lore] : []), ...messages];
  return [
    'Below are some general notes, and then some MESSAGES between several characters. Use this context to complete the \'>>> TASK\' which is specified at the end of this instruction.',
    '', ROLEPLAY1_NOTES, '\n---\n',
    `NOTE: In case it's useful here's a description of the **${name}** character: ` + description,
    '\n---\n',
    'The messages so far:', '', '<MESSAGES>', formatMessagesText(allLines, name), '</MESSAGES>',
    '', extraNote,
    withImageNote ? IMAGE_MENTION_NOTE : '',
    `Note: All story characters should speak/act for themselves only. Keep each character's actions contained within their *own* messages.`,
    reminder ? `REMINDER for writing ${name}'s messages: "${reminder}"` : '',
    '', `>>> TASK: ${task}`,
  ].filter(Boolean).join('\n').trim();
}

let currentLoreState = null;
function stLoreFor(card) {
  const st = currentLoreState;
  if (!st || !st.charLore) return '';
  return String(st.charLore[card.name] || '').trim();
}

function promptHistoryLines(history) {
  return history.map(line => {
    const idx = line.indexOf(': ');
    if (idx === -1) return `[[System]]: ${line}`;
    let speaker = line.slice(0, idx);
    const content = line.slice(idx + 2);
    if (speaker === 'Игрок') speaker = 'Игрок';
    return `[[${speaker}]]: ${content}`;
  });
}

// --- customCode Софии: PROACTIVE ENGINE v3.2 (точные формулы и типы инициатив) ---
const SOFIA_INITIATIVE_TYPES = [
  { id: 'question', weight: 22, prompt: 'Задай игроку один короткий уместный вопрос о нём, его делах, мнении или планах. Вопрос должен вытекать из контекста сцены и характера персонажа. Не флиртуй.' },
  { id: 'topic', weight: 16, prompt: 'Смени тему разговора на что-то, что волнует персонажа: его цель, интерес, рабочую задачу, бытовую проблему. Одна короткая реплика. Не флиртуй.' },
  { id: 'invite', weight: 18, prompt: 'Предложи игроку обычное совместное дело: кофе, прогулку, помочь с задачей, присоединиться к компании, посмотреть что-то. Это НЕ свидание и НЕ флирт. Одна короткая реплика.' },
  { id: 'share', weight: 14, prompt: 'Поделись короткой новостью, наблюдением или мыслью, связанной с текущей сценой и целью персонажа. Одна-две короткие фразы. Без эмодзи.' },
  { id: 'selfaction', weight: 12, prompt: 'Опиши коротко, чем персонаж занялся сам, не требуя ответа игрока: проверил телефон, начал работу, налил кофе, выглянул в окно. Одна короткая реплика-действие.' },
  { id: 'leave', weight: 8, prompt: 'Если по контексту естественно — коротко сообщи, что персонажу пора по делам, и уйди/отвлекись. Без драмы и без флирта. Если неестественно — вместо ухода задай короткий вопрос.' },
  { id: 'challenge', weight: 10, prompt: 'Если характер позволяет (дерзкий, саркастичный, игриво-агрессивный, бунтарь, доминант) — коротко подколи игрока или брось дружеский вызов. Без флирта и без оскорблений. Если характер не позволяет — задай короткий вопрос.' },
];
function parseCardParams(text) {
  const t = String(text || '');
  const grab = re => { const m = t.match(re); return m ? m[1].trim() : null; };
  const grabNum = re => { const m = t.match(re); if (!m) return null; const n = parseInt(m[1], 10); return isNaN(n) ? null : n; };
  const proactRaw = grab(/Проактивность\s*[:\-]\s*([^\n\r]+)/i);
  let proact = 2;
  if (proactRaw) {
    const s = proactRaw.toLowerCase();
    if (s.includes('высок')) proact = 3;
    else if (s.includes('средн')) proact = 2;
    else if (s.includes('низк')) proact = 1;
  }
  return {
    name: grab(/Имя\s*[:\-]\s*([^\n\r]+)/i),
    archetype: grab(/Архетип\s*[:\-]\s*([^\n\r]+)/i),
    speech: grab(/Манера говорить\s*[:\-]\s*([^\n\r]+)/i),
    traits: grab(/Черты характера\s*[:\-]\s*([^\n\r]+)/i),
    goal: grab(/Личная цель\s*[:\-]\s*([^\n\r]+)/i),
    interests: grab(/Интересы\s*[:\-]\s*([^\n\r]+)/i),
    boundaries: grab(/Границы\s*[:\-]\s*([^\n\r]+)/i),
    proactRaw, proact,
    initiative: grabNum(/Инициатива\s*[:\-]\s*(\d+)/i),
    socialInitiative: grabNum(/Социальная инициатива\s*[:\-]\s*(\d+)/i),
    approachDifficulty: grabNum(/Сложность сближения\s*[:\-]\s*(\d+)/i),
  };
}
function proactivityScore(p) {
  const init = p.initiative ?? 3, soc = p.socialInitiative ?? 3, pro = p.proact;
  let score = (init / 5) * 20 + (soc / 5) * 20 + ((pro - 1) / 2) * 40;
  const arch = (p.archetype || '').toLowerCase();
  const boost = {
    'инициатор': 15, 'тусовщица': 10, 'авантюрист': 12, 'экстремал': 12,
    'бунтарь': 8, 'соблазнительница': 5, 'заботливая': 6, 'заботливая подруга': 6,
    'доминант': 7, 'саркастичная': 5, 'философ': 3, 'наблюдатель': -10,
    'домосед': -8, 'аскет': -6, 'карьерист': 2, 'мечтательница': -2,
    'надменная': 0, 'романтик': 2, 'фетишист': 0, 'эксгибиционистка': 5,
    'крот': -6, 'мститель': 4,
  };
  for (const k in boost) if (arch.includes(k)) { score += boost[k]; break; }
  const tr = (p.traits || '').toLowerCase();
  if (tr.includes('импульсивн')) score += 8;
  if (tr.includes('весёл')) score += 5;
  if (tr.includes('непредсказуем')) score += 6;
  if (tr.includes('ленив')) score -= 10;
  if (tr.includes('скрытн')) score -= 6;
  if (tr.includes('тревожн')) score -= 3;
  if (tr.includes('эмпатичн')) score += 4;
  return Math.max(0, Math.min(100, Math.round(score)));
}
function pickInitiativeType(p, score) {
  const arch = (p.archetype || '').toLowerCase();
  const speech = (p.speech || '').toLowerCase();
  const allowChallenge = /дерзк|саркаст|игриво-агрессивн|бунтар|доминант/.test(arch + ' ' + speech);
  const allowLeave = p.proact >= 2 || /авантюрист|карьерист|инициатор|экстремал/.test(arch);
  const pool = SOFIA_INITIATIVE_TYPES.filter(t =>
    (t.id !== 'challenge' || allowChallenge) && (t.id !== 'leave' || allowLeave));
  const weighted = pool.map(t => {
    let w = t.weight;
    if (t.id === 'selfaction' || t.id === 'leave') w += (100 - score) / 4;
    if (t.id === 'invite' || t.id === 'question') w += score / 3;
    if (t.id === 'topic') w += score / 5;
    return { t, w: Math.max(1, w) };
  });
  const total = weighted.reduce((s, x) => s + x.w, 0);
  let r = Math.random() * total;
  for (const x of weighted) { r -= x.w; if (r <= 0) return x.t; }
  return weighted[0].t;
}
function rollThreshold(score) {
  const base = Math.round(15 - (score / 100) * 5);
  const jitter = Math.floor(Math.random() * 3) - 1;
  return Math.max(8, base + jitter);
}
function charProactiveState(st, name, card) {
  if (!st.charProactive[name]) {
    const score = proactivityScore(parseCardParams(card.roleInstruction));
    st.charProactive[name] = { aiCountSinceLast: 0, threshold: rollThreshold(score), countTotal: 0, lastType: null, lastAt: 0 };
  }
  return st.charProactive[name];
}
function sofiaInitiativeInstruction(card, history, type) {
  const p = parseCardParams(card.roleInstruction);
  const score = proactivityScore(p);
  const ctxMsgs = history.slice(-10).join('\n') || '(сцена только началась)';
  return [
    'Ты играешь за персонажа в ролевой сцене. Сейчас инициатива должна исходить ОТ ПЕРСОНАЖА.',
    '', 'ДАННЫЕ ПЕРСОНАЖА:',
    `- Имя: ${p.name || card.name}`,
    `- Архетип: ${p.archetype || 'не указан'}`,
    `- Манера говорить: ${p.speech || 'не указана'}`,
    `- Черты: ${p.traits || 'не указаны'}`,
    `- Личная цель: ${p.goal || 'не указана'}`,
    `- Интересы: ${p.interests || 'не указаны'}`,
    `- Границы: ${p.boundaries || 'не указаны'}`,
    `- Проактивность: ${p.proactRaw || 'средняя'}`,
    `- Инициатива: ${p.initiative ?? '?'}/5, Социальная инициатива: ${p.socialInitiative ?? '?'}/5`,
    '', 'ПОСЛЕДНИЕ РЕПЛИКИ:', ctxMsgs,
    '', `ЗАДАЧА: ${type.prompt}`,
    '', 'ЖЁСТКИЕ ПРАВИЛА:',
    '- Одна короткая реплика или короткое действие. Без эмодзи. Без «воды».',
    '- НЕ управляй действиями игрока. НЕ придумывай его ответ.',
    '- НЕ флиртуй, не соблазняй, не намекай на романтику/секс. Инициатива — дружеская, практическая или бытовая.',
    '- Соблюдай физическую/пространственную логику и границы персонажа.',
    `- Стиль речи — как у персонажа (${p.speech || 'по характеру'}).`,
    '- Не повторяй дословно предыдущие реплики.',
    '', `Ответь ТОЛЬКО репликой персонажа (${card.name}), без пояснений и меток.`,
  ].join('\n').trim();
}

// --- customCode Киры: /view (суммаризация в скрытый лор) ---
async function kiraView(st, card, history, dateLabel) {
  const text = history.map(line => {
    const idx = line.indexOf(': ');
    return `${line.slice(0, idx) === 'Игрок' ? 'Пользователь' : 'Персонаж'}: ${line.slice(idx + 2)}`;
  }).join('\n');
  if (!text.trim()) return { text: '⚠️ Старых сообщений для суммаризации не было — чат не изменён.', info: null, card };
  const instruction = [
    'Ты — помощник, который ведёт краткий дневник событий.',
    'Ниже — фрагмент переписки. Сделай краткую выжимку в одном-двух предложениях.',
    'Обязательно укажи:',
    '- Основные действия и темы (например: "общались", "виртуальный секс", "выполнила задание").',
    '- Ключевые детали (место, действия, реакции).',
    '- Добавь 2–4 хештега в конце (например: #задание #селфи #автобус).',
    'Формат ответа: [дата] Краткое описание. #хештег1 #хештег2',
    '', `Дата: ${dateLabel}`, `Переписка:\n${text}`,
  ].join('\n');
  const gen = await generateAi({ instruction, stopSequences: ['\n\n'], label: 'Кира · /view суммаризация' });
  const summary = gen.text || `[${dateLabel}] Не удалось создать суммаризацию. #ошибка`;
  st.charLore[card.name] = String(st.charLore[card.name] || '') + `\n• ${summary}`;
  if (st.charLore[card.name].length > 6000) st.charLore[card.name] = st.charLore[card.name].slice(-6000);
  history.splice(0, history.length);
  try {
    const key = 'perchance_lore_entries';
    const existing = JSON.parse(localStorage.getItem(key) || '[]');
    existing.push({ date: dateLabel, summary, timestamp: Date.now() });
    localStorage.setItem(key, JSON.stringify(existing.slice(-200)));
  } catch (e) {}
  return { text: `✅ Запись в лор добавлена: ${summary}`, info: gen.info, card };
}

// ============================================================================
// Генерация изображений (text-to-image-plugin + «18 image generator 💋 🔥»)
// ============================================================================

// Карточка «18 image generator💋🔥» требует любые возрасты; здесь разрешены только
// взрослые персонажи 18+, остальной стиль и отсутствие уточняющих вопросов сохранены.
const MINOR_WORDS_RE = /(?<![\p{L}])(minor|underage|child|children|kid|kids|teen|teenager|schoolgirl|schoolboy|loli|shota|preteen|подростк\w*|ребёнк\w*|детск\w*|малолетн\w*|школьниц\w*|школьник\w*)(?![\p{L}])/iu;
const AGE_RE = /(?<![\p{L}])(\d{1,2})\s*(?:лет|летн\w*|yo|year[\s-]?old|y\.?o\.?)(?![\p{L}])/giu;
function hasMinorSubject(prompt) {
  if (MINOR_WORDS_RE.test(prompt)) return true;
  for (const m of String(prompt).matchAll(AGE_RE)) if (Number(m[1]) < 18) return true;
  return false;
}

function applyImageTriggers(prompt, triggers) {
  if (!triggers) return prompt;
  let out = prompt;
  for (const line of String(triggers).split('\n').filter(l => l.trim())) {
    try {
      let regex, text;
      const m = line.match(/^\/(.+?)\/([gimsuv]*):(.+)/);
      if (m) { regex = new RegExp(m[1], m[2]); text = m[3]; }
      else { regex = new RegExp('\\b' + line.split(':')[0].replace(/[|\\{}()[\]^$+*?.]/g, '\\$&') + '\\b'); text = line.split(':').slice(1).join(':'); }
      if (regex.test(out)) {
        text = text.replace('@prepend ', '').trim();
        out = line.trim().startsWith('@prepend') ? `${text} ${out}` : `${out} ${text}`;
      }
    } catch (e) {}
  }
  return out;
}

async function generatePhoto({ prompt, card = null, caption = '' }) {
  const rawPrompt = String(prompt || '').replace(/<image>|<\/image>/gi, '').replace(/^\[(?:SELFIE|VIDEO):\s*/i, '').replace(/\]$/, '').trim();
  if (!rawPrompt) return { text: 'Не смог разобрать описание фото.', photo: null };
  if (hasMinorSubject(rawPrompt)) {
    return { text: 'Генерирую изображения только со взрослыми персонажами (18+). Опишите взрослого персонажа.', photo: null };
  }
  try {
    const generateImage = await waitForImagePlugin();
    const prefix = cleanCardText(card?.imagePromptPrefix || '', card?.name || 'Кира');
    const suffix = cleanCardText(card?.imagePromptSuffix || '', card?.name || 'Кира');
    let full = `${prefix} ${rawPrompt} ${suffix}`.replace(/\s+/g, ' ').trim();
    full = applyImageTriggers(full, card?.imagePromptTriggers || '');
    const options = {
      prompt: full,
      negativePrompt: /\(negativePrompt:::/i.test(full) ? undefined : 'low quality, worst quality, blurry',
      hideGalleryButtons: true,
    };
    if (!/\(resolution:::/i.test(full)) {
      options.resolution = /\b(portrait|selfie)\b/i.test(full) ? '512x768'
        : /\b(landscape|wide.?angle)\b/i.test(full) ? '768x512' : '768x768';
    }
    const result = await generateImage(options);
    const srcCanvas = result?.canvas;
    if (!srcCanvas) throw new Error('Изображение не получено');
    // Сжимаем до 768px / JPEG, чтобы/base64 спокойно проходил через superFetch и Telegram.
    const maxSide = 768;
    const scale = Math.min(1, maxSide / Math.max(srcCanvas.width || 768, srcCanvas.height || 768));
    const c = document.createElement('canvas');
    c.width = Math.round((srcCanvas.width || 768) * scale);
    c.height = Math.round((srcCanvas.height || 768) * scale);
    c.getContext('2d').drawImage(srcCanvas, 0, 0, c.width, c.height);
    const dataUrl = c.toDataURL('image/jpeg', 0.82);
    const photoBase64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
    return {
      text: caption || `📸 ${rawPrompt.slice(0, 500)}`,
      photo: { dataUrl, photoBase64, prompt: full, caption: caption || `📸 ${rawPrompt.slice(0, 500)}` },
    };
  } catch (e) {
    console.warn('Image generation failed:', e);
    return { text: `Не получилось сгенерировать фото (${e.message || 'ошибка'}). Попробуйте ещё раз.`, photo: null };
  }
}

// «18 image generator 💋 🔥»: по его roleInstruction + reminderMessage превращает
// запрос в <image>...</image> промт и генерирует фото.
async function generateImagePersonaResponse(st, userText, job, contextCard = null) {
  const card = await getCharacter('18 image generator 💋 🔥');
  const history = getHistory(st, 'character', card.name);
  const isExplicitCommand = !!IMAGE_COMMANDS.has(normalizeCommand(job?.text || '')) || job?.kind === 'image';
  const request = isExplicitCommand ? commandArg(userText) || userText : userText;
  const contextLine = contextCard && contextCard.name !== card.name
    ? `Контекст текущей переписки: персонаж ${contextCard.name}.` : '';
  const task = [
    `Запрос игрока: ${request}`,
    contextLine,
    'Напиши короткую реплику в своём стиле и ВОБЯЗАТЕЛЬНО добавь точный промт для изображения в формате <image>детальное описание</image>.',
    'Все персонажи на изображении — взрослые (18+). Без уточняющих вопросов.',
  ].filter(Boolean).join('\n');
  const instruction = buildAiCharInstruction(card, {
    messages: promptHistoryLines(history),
    task,
    withImageNote: false,
  });
  let gen;
  try {
    gen = await generateAi({ instruction, stopSequences: ['\n[[', '\nИгрок:'], label: '18 image generator 💋 🔥' });
  } catch (e) {
    console.warn('Image prompt generation failed:', e);
    gen = { text: '', info: null };
  }
  const tagMatch = gen.text.match(/<image>([\s\S]*?)<\/image>/i);
  let prompt = tagMatch ? tagMatch[1].trim() : String(request || '').replace(/^\/(image|photo|img|фото|картинка)\s*/i, '').trim();
  if (!prompt) prompt = contextCard?.name === 'Кира' ? 'Kira candid selfie at home, smiling at the phone' : 'detailed cinematic portrait';
  if (hasMinorSubject(prompt)) {
    return { text: 'Генерирую изображения только со взрослыми персонажами (18+). Опишите взрослого персонажа.', card, history, info: gen.info, photo: null };
  }
  const personaCaption = gen.text
    .replace(new RegExp('^\\[\\[' + escapeRe(card.name) + '[^\\]]*\\]\\]:\\s*', 'i'), '')
    .replace(/<image>[\s\S]*?<\/image>/gi, '').replace(/\s+/g, ' ').trim();
  // Для селфи Киры сохраняем её фирменный imagePromptPrefix/Suffix из карточки.
  const imageCard = contextCard?.imagePromptPrefix ? contextCard : card;
  const photoResult = await generatePhoto({
    prompt,
    card: {
      ...imageCard,
      imagePromptSuffix: imageCard === card
        ? imageCard.imagePromptSuffix || ''
        : `${imageCard.imagePromptSuffix || ''} ${card.imagePromptSuffix || ''}`.trim(),
    },
    caption: personaCaption || undefined,
  });
  const reply = photoResult.text;
  const cleanUser = cleanMemoryText(request);
  if (cleanUser) history.push('Игрок: ' + cleanUser);
  if (reply) history.push(`${card.name}: ${cleanMemoryText(reply)}`);
  if (history.length > 20) history.splice(0, history.length - 20);
  return { text: reply, card, history, info: gen.info, photo: photoResult.photo, isImageReply: true };
}

// ============================================================================
// Ответ персонажа по оригинальной карточке
// ============================================================================
async function buildCharacterResponse(st, userText, job) {
  const card = await getCharacter(job.character || st.character || 'Кира');
  currentLoreState = st;
  const history = getHistory(st, 'character', card.name);
  const isProactive = job.kind === 'proactive';
  const cmd = normalizeCommand(userText);
  const arg = commandArg(userText);

  // Карточка «18 image generator 💋 🔥»: любое сообщение → фото.
  if (card.key === 'image-generator') {
    return generateImagePersonaResponse(st, userText, job);
  }
  // explicit /image /photo в режиме персонажа: генерируем этим персом с контекстом персонажа.
  if (IMAGE_COMMANDS.has(cmd)) {
    return generateImagePersonaResponse(st, userText, job, card);
  }
  // customCode Киры: /view [дата] [время] — суммаризация и запись в скрытый лор.
  if (card.key === 'kira' && cmd === '/view') {
    const date = (arg.match(/\d{2}\.\d{2}\.\d{2,4}/) || [])[0]
      || new Date().toLocaleDateString('ru-RU');
    return kiraView(st, card, history, date);
  }
  // customCode Софии: команды PROACTIVE ENGINE v3.2.
  if (card.key === 'sofia' && (cmd === '/initiative' || cmd === '/resetproactive' || cmd === '/proactiveinfo')) {
    const P = charProactiveState(st, card.name, card);
    if (cmd === '/resetproactive' || (cmd === '/proactiveinfo' && /^reset\b/i.test(arg))) {
      P.aiCountSinceLast = 0; P.countTotal = 0; P.lastType = null;
      P.threshold = rollThreshold(proactivityScore(parseCardParams(card.roleInstruction)));
      return { text: `Proactive Engine: счётчики ${card.name} сброшены (порог ${P.threshold}).`, card, history, info: null };
    }
    if (cmd === '/proactiveinfo') {
      return { text: `Proactive Engine · ${card.name}: реплик ${P.aiCountSinceLast} / порог ${P.threshold}, всего инициатив ${P.countTotal}, последний тип ${P.lastType || '—'}.`, card, history, info: null };
    }
    if (cmd === '/initiative') {
      P.aiCountSinceLast = 999;
      return buildCharacterResponse(st, '(инициатива персонажа)', { ...job, kind: 'proactive', initiativeForce: true });
    }
  }

  let instruction = '', startWith = '', stopSequences = ['\n\n[[', '\n[['], task = '';
  const budget = 6800;
  let gen = null;

  // Проактивный ход Софии по PROACTIVE ENGINE v3.2 из её customCode.
  if (card.key === 'sofia' && isProactive) {
    const p = parseCardParams(card.roleInstruction);
    const score = proactivityScore(p);
    const P = charProactiveState(st, card.name, card);
    const type = pickInitiativeType(p, score);
    instruction = sofiaInitiativeInstruction(card, history, type);
    startWith = '';
    stopSequences = ['\n'];
    gen = await generateAi({ instruction, stopSequences, label: `${card.name} · инициатива (${type.id})` });
    P.countTotal += 1; P.lastType = type.id; P.aiCountSinceLast = 0; P.lastAt = Date.now();
    P.threshold = rollThreshold(score);
  } else {
    const build = (histLines) => {
      const lore = stLoreFor(card);
      const msgs = [
        ...promptHistoryLines(histLines),
        ...(isProactive ? [] : [`[[Игрок]]: ${userText}`]),
      ];
      task = isProactive
        ? `Напиши next сообщение от ${card.name}: пиши первой в образе, коротко и живо, с учётом времени и места (${clock(st)} · ${st.place}), без ответа на воображаемое сообщение. Не говори за игрока.`
        : `Your task is to write ${card.name}'s next message in this chat in response to the player's message.`;
      return buildAiCharInstruction(card, {
        messages: msgs,
        task,
        withImageNote: true,
        extraNote: lore ? `<LORE>\n${lore}\n</LORE>\nКонтекст времени и места: ${clock(st)} · ${st.place}` : '',
      });
    };
    instruction = build(history);
    const meta = (await waitForAiPlugin())({ getMetaObject: true });
    while (meta.countTokens(instruction) > budget && history.length > 2) {
      history.splice(0, 2);
      instruction = build(history);
    }
    startWith = `[[${card.name} (using the REMINDER)]]:`;
    try {
      gen = await generateAi({ instruction, startWith, stopSequences, label: `${card.name} · диалог` });
    } catch (e) {
      console.warn('Character generation failed:', e);
      gen = { text: '', info: null };
    }
  }

  let reply = String(gen?.text || '')
    .replace(new RegExp('^\\[\\[' + escapeRe(card.name) + '[^\\]]*\\]\\]:\\s*', 'i'), '')
    .replace(new RegExp('^' + escapeRe(card.name) + ':\\s*', 'i'), '')
    .trim();

  // Счётчик реплик для PROACTIVE ENGINE v3.2 (София) и лора (Кира).
  if (card.key === 'sofia') {
    const P = charProactiveState(st, card.name, card);
    P.aiCountSinceLast += 1;
  }

  // customCode/roleInstruction Киры: маркеры [SELFIE: ...] и [VIDEO: ...] → фото.
  let photo = null;
  const marker = reply.match(/\[(SELFIE|VIDEO):\s*([\s\S]*?)\]/i);
  if (marker) {
    const caption = reply.replace(marker[0], '').trim();
    const result = await generatePhoto({ prompt: marker[2].trim(), card });
    reply = result.text;
    photo = result.photo;
    if (photo && caption) photo.caption = caption;
    if (photo && caption) reply = caption;
  }

  if (!reply && !photo) reply = card.name === 'Кира'
    ? 'бля, связь подсекла… ну давай, пиши ещё раз, я тут 😏'
    : 'Прости, мысль рассыпалась. Давай с начала — ты был на чём-то интересном?';
  if (!isProactive && !IMAGE_COMMANDS.has(cmd)) {
    const cleanUser = cleanMemoryText(userText);
    if (cleanUser) history.push('Игрок: ' + cleanUser);
  }
  const cleanReply = cleanMemoryText(reply);
  if (cleanReply) history.push(`${card.name}: ${cleanReply}`);
  if (history.length > 20) history.splice(0, history.length - 20);
  return { text: reply, card, history, info: gen?.info || null, photo };
}

async function buildResponse(st, userText, ctx) {
  const cmd = ctx.cmd;
  const exactRaw = commandText(st, ctx);
  const exact = exactRaw ? exactRaw.replace(/<\/?b>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>') : '';

  if (exact && !NARRATIVE_COMMANDS.has(cmd)) {
    return { text: exact, memoryText: '', info: null };
  }
  if (cmd === '/scen') return { text: exact, memoryText: '', info: null };

  const narration = await narrate(st, userText, ctx, {
    short: NARRATIVE_COMMANDS.has(cmd) || !!exact,
  });
  const fallback = exact || `🏙️ ${st.place} · ${clock(st)}. «${String(userText).replace(/[<>&]/g, '').slice(0, 140)}» — город продолжает жить.`;
  return narration.text
    ? { text: exact ? exact + '\n\n' + narration.text : narration.text, memoryText: narration.text, info: narration.info }
    : { text: fallback, memoryText: '', info: null };
}

function addFeed(entry) {
  cfg.feed.push({ ...entry, ts: Date.now() });
  if (cfg.feed.length > 60) cfg.feed = cfg.feed.slice(-60);
  save();
  renderFeed();
}

function showPromptModal(info) {
  if (!info) return;
  const modal = $('promptModalEl');
  $('promptMetaEl').textContent = [
    info.label ? `Вызов: ${info.label}` : '',
    info.model ? `Модель: ${info.model}` : '',
    info.tokens ? `Токены: ≈${info.tokens}` : '',
    info.startWith ? `startWith: ${info.startWith}` : '',
    info.stopSequences?.length ? `stop: ${info.stopSequences.join(' | ')}` : '',
  ].filter(Boolean).join(' · ');
  $('promptTextEl').textContent = info.instruction || '(пусто)';
  modal.hidden = false;
}
function hidePromptModal() { $('promptModalEl').hidden = true; }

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
    if (item.prompt?.instruction) {
      const btn = document.createElement('button');
      btn.className = 'showPromptBtn';
      btn.textContent = '🔍 что ушло модели';
      btn.title = 'Показать точный промт этого сообщения';
      btn.onclick = () => showPromptModal(item.prompt);
      meta.append(btn);
    }
    d.append(meta);
    const body = document.createElement('div');
    body.textContent = item.text;
    d.append(body);
    if (item.photo?.dataUrl) {
      const img = document.createElement('img');
      img.className = 'msgPhoto';
      img.src = item.photo.dataUrl;
      img.alt = item.photo.prompt || 'сгенерированное фото';
      img.title = item.photo.prompt || '';
      d.append(img);
    }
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
  const isImageJob = job.kind === 'image' || IMAGE_COMMANDS.has(normalizeCommand(job.text)) || /18 image generator/i.test(job.character || '');
  $('loadingEl').querySelector('span:last-child').textContent = isImageJob ? 'Фото генерируется…' : 'Ответ генерируется…';
  $('loadingEl').classList.add('show');
  try {
    const st = getWorld(job.chatId);
    const userText = String(job.text || '').trim();
    const mode = job.mode || 'city';
    st.mode = mode;
    if (job.character) st.character = job.character;
    addFeed({ kind: 'user', tag: `${tag === 'Telegram' ? (mode === 'character' ? (job.character || 'Персонаж') : 'Telegram') : tag} · ${job.chatId}`, text: userText });

    let buttons, replyTag, info = null, photo = null;
    const isImagePersona = /18 image generator/i.test(job.character || st.character || '');
    if (isImageJob || isImagePersona) {
      const contextCard = !isImagePersona && st.character ? await getCharacter(st.character) : null;
      const resp = await generateImagePersonaResponse(st, userText, job, contextCard);
      st.lastResponse = resp.text;
      st.character = resp.card.name;
      st.section = 'char';
      info = resp.info;
      photo = resp.photo;
      replyTag = '18 image generator 💋 🔥';
      buttons = deriveButtons({
        section: 'char', mode: 'character', text: st.lastResponse,
        extraButtons: [{ label: '🖼️ Ещё фото', cmd: '/image ' + (commandArg(userText) || 'селфи') }],
      });
    } else if (mode === 'character') {
      const resp = await buildCharacterResponse(st, userText, job);
      st.character = resp.card.name;
      st.lastResponse = resp.text;
      st.section = 'char';
      info = resp.info;
      photo = resp.photo;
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
      info = resp.info;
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

    addFeed({ kind: '', tag: replyTag, text: st.lastResponse, section: st.section, buttons, prompt: info, photo });

    if (!isTest && cfg.connected && cfg.workerUrl && cfg.bridgeToken && job.id) {
      const payload = {
        jobId: job.id,
        text: st.lastResponse,
        section: st.section,
        buttons,
        state: {
          place: st.place, hour: st.hour, day: st.day,
          openPlaces: st.openPlaces, knownPeople: st.knownPeople, dialog: st.dialog,
        },
      };
      if (info?.instruction) {
        payload.prompt = info.instruction;
        payload.promptMeta = {
          label: info.label, tokens: info.tokens, model: info.model,
          startWith: info.startWith, stopSequences: info.stopSequences,
        };
      }
      if (photo?.photoBase64) {
        payload.photoBase64 = photo.photoBase64;
        payload.photoPrompt = photo.prompt;
      }
      if (st.charProactive?.['София']) payload.charProactive = st.charProactive['София'];
      const res = await apiFetch(cfg.workerUrl.replace(/\/$/, '') + '/api/result', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + cfg.bridgeToken },
        body: JSON.stringify(payload),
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
  const isImg = /18 image generator/i.test(character || '') || IMAGE_COMMANDS.has(normalizeCommand(text));
  await processJob({
    chatId, text: text.trim(), mode, character,
    kind: isImg ? 'image' : 'message',
  }, { isTest: true, tag: 'Локальный тест' });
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
  $('promptCloseBtn').onclick = hidePromptModal;
  $('promptModalEl').addEventListener('click', e => { if (e.target === $('promptModalEl')) hidePromptModal(); });
  $('promptCopyBtn').onclick = async () => {
    try { await navigator.clipboard.writeText($('promptTextEl').textContent); $('promptCopyBtn').textContent = '✅ скопировано'; setTimeout(() => { $('promptCopyBtn').textContent = '📋 копировать'; }, 1500); } catch (e) {}
  };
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
