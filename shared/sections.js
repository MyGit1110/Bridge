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
      { label: '👥 Общий чат', cmd: '/general' },
      { label: '🎬 Сценарий', cmd: '/scenario' },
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
  scenario: {
    title: '🎬 Сценарий',
    quick: [
      { label: '⏭ Далее', cmd: '/scennext' },
      { label: '💬 Ответ', cmd: '/scenreply' },
      { label: '🎬 Только сцена', cmd: '/scenrun' },
      { label: '🎭 Все ответят', cmd: '/scenmulti' },
      { label: '👥 Участники', cmd: '/scenario participants' },
      { label: '🏙️ К Городу', cmd: '/city' },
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
  '👥 /general [Имя1, Имя2] — общий чат; /genadd, /genremove, /genactive, /genpassive — состав и активные/пассивные',
  '🙈 /genblind Имя — не видит игрока (только сценарий), /gensee Имя — вернуть, /genstatus Имя — цикл 🗣→👀→🙈',
  '🎭 /background [Имя] — фоновый состав; /create Имя [| био] — сгенерировать персонажа из био с таблицей параметров, типажем и фетишами и добавить в общий чат',
  '📜 /genscenario [текст|auto|clear] — сценарий/задача для общего чата перед началом',
  '🎲 /games [название|код|clear] — лор игр и фетишей Кривограда: выбрать игру/фетиш для сценария (/игры, /фетиши)',
  '⚡ /genstep [направление] — генератор событий: продвинуть сценарий на шаг; /genauto on|off [мин] — авто-симуляция',
  '🫂 /side Имя1, Имя2 [| тема] — отдельный мини-диалог для части участников; /sidesay Имя, /sidejoin, /sideleave, /sideend — управление им',
  '💬 /gensay Имя [текст] — дать конкретному персонажу (в т.ч. созданному через /create) ответить сейчас; кнопка «💬 Имя»',
  '⚙️ /param Имя | похоть=8 | карма=3 | симпатия=50 | краш=9 | статус=6 | кому=Игрок — редактировать параметры персонажа и отношения',
  '🧰 Персонажи: /lib [поиск] и /libadd Имя — библиотека «Города»; /addchar <share-ссылка> — добавить по ссылке; /edit Имя | Поле: значение — ручная правка карточки; /charmem Имя [| текст|clear] — посмотреть/изменить память; /summarize Имя — суммария по системе Киры; /alias Имя → Псевдоним (/aliases) — псевдоним при одинаковых именах',
  '📍 Локации и связь: /move Имя → Локация — переместить, /locs — кто где, /sms Имя <текст> — личное сообщение тому, кто не рядом (другие не видят)',
  '✨ /encounter [Имя] [кому] — встреча с постоянным персонажем или сюжетом из /encounters; они появляются в любом сюжете сами, не обязательно игроку.',
  '🏆 /points [Имя ±N|reset] — очки доминации (100 = полный контроль сюжета); /relations [Имя] — симпатия 0–100 и статусы 0–7',
  '📊 /stats [Имя] — таблица характеристик персонажей (настроение, похоть, раскрепощённость, карма, похуй, желание, очки)',
  '🎬 /scenario [текст|auto] — отдельный сценарный режим в два шага: 1) «Видно всем» → 2) «Правила сценария» (/scenrules) → участники → ответ / запуск / все ответят',
  '⏭ /scennext [направление] — сцена делает один ход и отвечает следующий активный участник; /scenrun — только сцена; /scenmulti — каждый активный по очереди; /scenstatus Имя — активный чат; /scensummary — сводка «что происходит вокруг»; /scenadd <любое имя> — добавить участника',
  '🎭 /as Имя <текст> — написать реплику от имени участника сценария (/scenas в общем чате); /scenwho Имя — сделать его следующим ответившим; /scennext Имя [направление] и /scenreply Имя — дать ход конкретному участнику',
  '🎯 /gm [Roleplayer|Ведущий|clear] — пробный ведущий сцены из карточек ai-character-chat: только инструкция ведущему, без параметров и участников',
  '🔄 /menu — главное меню',
  '',
  'Просто напишите свободный текст — Город ответит по ходу истории.',
].join('\n');

const COMMAND_SECTION = {
  '/city': 'main', '/char': 'char', '/who': 'char', '/auto': 'char', '/proactive': 'char',
  '/general': 'char', '/group': 'char', '/общий': 'char',
  '/genadd': 'char', '/generaladd': 'char', '/добавить': 'char',
  '/genremove': 'char', '/gendel': 'char', '/убрать': 'char',
  '/genactive': 'char', '/genon': 'char', '/активен': 'char',
  '/genpassive': 'char', '/genoff': 'char', '/пассивен': 'char',
  '/genblind': 'char', '/gensight': 'char', '/невидит': 'char', '/скрытьигрока': 'char',
  '/gensee': 'char', '/видит': 'char', '/показатигрока': 'char', '/genstatus': 'char', '/статус': 'char',
  '/create': 'char', '/gencreate': 'char', '/создать': 'char', '/персонаж': 'char',
  '/background': 'char', '/bg': 'char', '/фон': 'char', '/cast': 'char',
  '/genscenario': 'char', '/genscen': 'char', '/общийсценарий': 'char', '/задача': 'char',
  '/games': 'char', '/игры': 'char', '/game': 'char', '/фетиши': 'char', '/fetish': 'char',
  '/genstep': 'char', '/gensim': 'char', '/genevent': 'char', '/gennext': 'char', '/событие': 'char', '/продвинуть': 'char', '/симуляция': 'char', '/genblindreply': 'char',
  '/side': 'char', '/mini': 'char', '/sidechat': 'char', '/мини': 'char', '/минидиалог': 'char', '/отдельныйдиалог': 'char',
  '/sidejoin': 'char', '/sideleave': 'char', '/sidesay': 'char', '/sidestatus': 'char',
  '/sideend': 'char', '/endside': 'char', '/exitmini': 'char', '/выйтиизмини': 'char',
  '/gensay': 'char', '/genreply': 'char', '/ответитьза': 'char', '/заперса': 'char', '/отимени': 'char',
  '/as': 'scenario', '/sayas': 'scenario', '/отперса': 'scenario', '/отлица': 'scenario', '/scenas': 'scenario', '/scenasay': 'scenario',
  '/edit': 'char', '/charcard': 'char', '/редактировать': 'char', '/карточка': 'char',
  '/param': 'char', '/params': 'char', '/параметры': 'char', '/стат': 'char', '/statsedit': 'char',
  '/charmem': 'char', '/memchar': 'char', '/памятьперса': 'char', '/память': 'char',
  '/summarize': 'char', '/summarychar': 'char', '/саммари': 'char', '/суммари': 'char', '/вью': 'char',
  '/alias': 'char', '/псевдоним': 'char', '/nick': 'char', '/nickname': 'char', '/aliases': 'char',
  '/lib': 'char', '/библиотека': 'char', '/peoplelib': 'char', '/персы': 'char',
  '/libadd': 'char', '/добавитьизбиблиотеки': 'char', '/libcreate': 'char',
  '/addchar': 'char', '/добавитьперса': 'char', '/importchar': 'char', '/персссылка': 'char',
  '/genauto': 'char', '/автособытия': 'char',
  '/sms': 'char', '/смс': 'char', '/сообщение': 'char',
  '/move': 'char', '/переместить': 'char', '/локация': 'char', '/gochar': 'char',
  '/locs': 'char', '/локации': 'char', '/кто где': 'char', '/ктогде': 'char', '/wherechar': 'char',
  '/encounter': 'char', '/enc': 'char', '/встреча': 'char', '/генвстреча': 'char', '/encounters': 'char', '/встречи': 'char',
  '/scenario': 'scenario', '/сценарий': 'scenario', '/scene': 'scenario',
  '/scenadd': 'scenario', '/scenstart': 'scenario', '/scenrun': 'scenario',
  '/scenreply': 'scenario', '/scenmulti': 'scenario', '/scenreset': 'scenario',
  '/scenrules': 'scenario', '/правиласценария': 'scenario',
  '/scennext': 'scenario', '/далее': 'scenario', '/next': 'scenario',
  '/scenstatus': 'scenario', '/scenactive': 'scenario', '/scenpassive': 'scenario',
  '/scenwho': 'scenario', '/scenspeaker': 'scenario', '/scenturn': 'scenario', '/следующийперс': 'scenario', '/scennextwho': 'scenario',
  '/scensummary': 'scenario', '/scensum': 'scenario', '/сводка': 'scenario',
  '/gm': 'scenario', '/ведущий': 'scenario',
  '/scenpage': 'scenario', '/scennextpage': 'scenario', '/scenprevpage': 'scenario',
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
  if (mode === 'scenario') return 'scenario';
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
  if (mode === 'scenario') {
    const stage = state.stage || 'scenario';
    const participants = Array.isArray(state.participants) ? state.participants : [];
    const candidates = Array.isArray(state.candidates) ? state.candidates : [];
    const sc = state.scenario || {};
    const active = Array.isArray(sc.active) ? sc.active : (Array.isArray(state.active) ? state.active : participants);
    const inactive = Array.isArray(sc.inactive) ? sc.inactive : participants.filter(n => !active.some(a => a.toLowerCase() === n.toLowerCase()));
    const page = Number(sc.page ?? state.page ?? 0);
    const perPage = 5;
    const totalPages = Math.max(1, Math.ceil(candidates.length / perPage));
    const shown = candidates.slice(page * perPage, page * perPage + perPage);
    const buttons = [];
    if (stage === 'scenario') {
      buttons.push(
        { label: '🎲 Придумать сценарий', cmd: '/scenario auto' },
        { label: '✏️ Ввести свой', cmd: '/scenario' },
        { label: '🏙️ К Городу', cmd: '/city' },
        { label: '🔄 Меню', cmd: '/menu' },
      );
    } else if (stage === 'participants') {
      for (const name of shown) {
        buttons.push({ label: (participants.includes(name) ? '✅ ' : '➕ ') + name, cmd: '/scenadd ' + name });
      }
      if (totalPages > 1) {
        buttons.push({ label: '⬅️ Назад', cmd: '/scenprevpage' });
        buttons.push({ label: '➡️ Ещё', cmd: '/scennextpage' });
      }
      buttons.push(
        { label: '✅ Начать сценарий', cmd: '/scenstart' },
        { label: '📜 Правила', cmd: '/scenrules' },
        { label: '✏️ Сменить сценарий', cmd: '/scenario' },
        { label: '🏙️ К Городу', cmd: '/city' },
        { label: '🔄 Меню', cmd: '/menu' },
      );
    } else if (stage === 'rules') {
      buttons.push(
        { label: '📜 Придумать правила', cmd: '/scenrules auto' },
        { label: '➡️ Без правил', cmd: '/scenrules skip' },
        { label: '✏️ Сменить сценарий', cmd: '/scenario' },
        { label: '🔄 Меню', cmd: '/menu' },
      );
    } else {
      const toggleName = active.length > 1 ? active[active.length - 1] : (inactive[0] || '');
      buttons.push(
        ...(extraButtons || []).slice(0, 2),
        { label: '⏭ Далее', cmd: '/scennext' },
        { label: '💬 Ответ', cmd: '/scenreply' },
        { label: '🎭 Все ответят', cmd: '/scenmulti' },
        { label: '🎬 Только сцена', cmd: '/scenrun' },
        ...(toggleName ? [{ label: (active.some(n => n.toLowerCase() === toggleName.toLowerCase()) ? '🗣 ' : '👀 ') + toggleName, cmd: '/scenstatus ' + toggleName }] : []),
        { label: '👥 Участники', cmd: '/scenario participants' },
        { label: '📌 Активный чат', cmd: '/scenstatus' },
        { label: '🌫 Сводка', cmd: '/scensummary' },
        { label: '✏️ Сменить сценарий', cmd: '/scenario' },
        { label: '🏙️ К Городу', cmd: '/city' },
        { label: '🔄 Меню', cmd: '/menu' },
      );
    }
    return dedupeButtons(buttons).slice(0, 12);
  }
  if (mode === 'general') {
    const participants = Array.isArray(state.generalParticipants) ? state.generalParticipants : [];
    const active = Array.isArray(state.generalActive) ? state.generalActive : participants;
    const blind = Array.isArray(state.generalBlind) ? state.generalBlind : [];
    const candidates = (Array.isArray(state.generalCandidates) ? state.generalCandidates : [])
      .filter(n => !participants.includes(n));
    const has = (list, n) => list.some(x => String(x).toLowerCase() === String(n).toLowerCase());
    const speakerButtons = [];
    for (const n of [...(state.generalEventChars || []), ...(state.generalCreated || []), ...participants]) {
      if (!n || speakerButtons.some(b => b.cmd.toLowerCase() === ('/gensay ' + n).toLowerCase())) continue;
      speakerButtons.push({ label: '💬 ' + n, cmd: '/gensay ' + n });
      if (speakerButtons.length >= 3) break;
    }
    const buttons = [
      ...(state.sideChat ? [{ label: '↩️ Выйти из мини', cmd: '/sideend' }] : [{ label: '🫂 Мини-диалог', cmd: '/side Кира, София' }]),
      { label: '👥 Участники', cmd: '/general' },
      ...speakerButtons,
      ...participants.slice(0, 2).map(n => ({
        label: (has(blind, n) ? '🙈 ' : has(active, n) ? '🗣 ' : '👀 ') + n,
        cmd: '/genstatus ' + n,
      })),
      { label: '⚡ Событие', cmd: '/genstep' },
      { label: '✨ Встреча', cmd: '/encounter' },
      { label: '🏆 Баллы', cmd: '/points' },
      { label: '📊 Таблица', cmd: '/stats' },
      { label: '📜 Сценарий', cmd: '/genscenario' },
      { label: '🎭 Фоновые', cmd: '/background' },
      { label: '🖼️ Фото', cmd: '/image ' + (/^[👥➕👀🗣🎭✅➖]/.test(String(text || '').trim()) ? 'селфи' : commandArg(text).split('\n')[0].slice(0, 40) || 'селфи') },
      { label: '💬 Личный чат', cmd: '/char' },
      { label: '🏙️ К Городу', cmd: '/city' },
      { label: '🔄 Меню', cmd: '/menu' },
    ];
    return dedupeButtons(buttons).slice(0, 17);
  }
  if (mode === 'character') {
    const buttons = [
      ...(extraButtons || []).slice(0, 5),
      { label: '🖼️ Фото', cmd: '/image ' + (commandArg(text).split('\n')[0].slice(0, 40) || 'селфи') },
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
  const items = flatButtons.slice(0, chatState?.mode === 'general' ? 13 : 10);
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
