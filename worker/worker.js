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
  '📝 /photoprompt [запрос] — составить промт для фото по текущему контексту (без генерации)',
  '🔍 /prompt — промт последнего ответа (кнопка «🔍 Промт» есть на каждом ответе)',
  '🗑️ /del [N] — удалить последнее (или N последних) сообщение бота и свою команду; кнопки «🗑» и «🗑 Моё» — под каждым ответом',
  '🆕 /new [all] — начать диалог с начала: удалить старые сообщения из Telegram, очистить историю, лор и сводки; /lore [текст|clear] — лор чата',
  '🔄 /refreshchar — подтянуть актуальную карточку из gz; /loadchar <share-ссылка> — загрузить любого персонажа',
  '📅 /view — Кира: суммаризация переписки в скрытый лор',
  '⚡ /initiative, /resetproactive, /proactiveinfo — PROACTIVE ENGINE Софии',
  '',
  '👥 /general [Имя1, Имя2] — общий чат; /genadd, /genremove, /genactive, /genpassive — состав и активные/пассивные',
  '🙈 /genblind Имя — не видит игрока (только сценарий), /gensee Имя — вернуть, /genstatus Имя — цикл 🗣→👀→🙈',
  '🎭 /background [Имя] — фоновый состав (участвует в сцене, не говорит); /create Имя [| био] — сгенерировать персонажа из био с таблицей параметров, типажем и фетишами и добавить в общий чат',
  '📜 /genscenario [текст|auto|clear] — сценарий/задача общего чата перед началом',
  '🎲 /games [название|код|clear] — лор игр и фетишей Кривограда: выбрать игру/фетиш для сценария (/игры, /фетиши)',
  '⚡ /genstep [направление] — генератор событий: продвинуть сценарий на шаг; /genauto on|off [мин] — авто-симуляция',
  '🫂 /side Имя1, Имя2 [| тема] — отдельный мини-диалог для части участников; /sidesay Имя, /sidejoin, /sideleave, /sideend — управление им',
  '💬 /gensay Имя [текст] — дать конкретному персонажу (в т.ч. созданному через /create) ответить сейчас; кнопка «💬 Имя»',
  '⚙️ /param Имя | похоть=8 | карма=3 | симпатия=50 | краш=9 | статус=6 | кому=Игрок — редактировать параметры персонажа и отношения',
  '🧰 Персонажи: /lib [поиск] и /libadd Имя — библиотека «Города»; /addchar <share-ссылка> — добавить по ссылке; /edit Имя | Поле: значение — ручная правка карточки; /charmem Имя [| текст|clear] — посмотреть/изменить память; /summarize Имя — суммария по системе Киры; /alias Имя → Псевдоним (/aliases) — псевдоним при одинаковых именах',
  '📍 Локации и связь: /move Имя → Локация — переместить, /locs — кто где, /sms Имя <текст> — личное сообщение тому, кто не рядом (другие не видят)',
  '✨ /encounter [Имя] [кому] — встреча с персонажем или сюжетом из /encounters (Тарквин, Морвенна, Элария, Dungeon Master, The Sex Game sweat, Sophia, Neptune, Succubus Curse RPG, The ferma, Morana); /encounters — список. Они появляются в любом сюжете сами, не обязательно игроку.',
  '🏆 /points [Имя ±N|reset] — очки доминации (100 = полный контроль сюжета, «игрушка на поводке»); /relations [Имя] — таблица симпатии 0–100 и статусов 0–7',
  '📊 /stats [Имя] — таблица характеристик персонажей (настроение, похоть, раскрепощённость, карма, похуй, желание, очки)',
  '🎬 /scenario [текст|auto] — сценарный режим в два шага: 1) «Видно всем» → 2) «Правила сценария» (/scenrules) → участники; /scenadd, /scenstart, /scenrun, /scenreply, /scenmulti, /scenreset',
  '⏭ /scennext [направление] — сцена делает один ход и отвечает следующий активный участник; /scenrun — только сцена; /scenmulti — каждый активный по очереди; /scenstatus Имя — активный чат; /scensummary — сводка «что происходит вокруг»; /scenadd <любое имя> — добавить участника',
  '🎭 /as Имя <текст> — написать реплику от имени участника сценария (или /scenas в общем чате); /scenwho Имя — сделать этого участника следующим ответившим; /scennext Имя [направление] и /scenreply Имя — дать ход конкретному участнику',
  '🎯 /gm [Roleplayer|Ведущий|clear] — пробный ведущий сцены (только инструкция ведущему, без параметров)',
  'В режиме персонажа любой свободный текст — реплика ему.',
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
  '/edit': 'char', '/charcard': 'char', '/редактировать': 'char', '/карточка': 'char',
  '/param': 'char', '/params': 'char', '/параметры': 'char', '/стат': 'char', '/statsedit': 'char',
  '/charmem': 'char', '/memchar': 'char', '/памятьперса': 'char', '/память': 'char',
  '/summarize': 'char', '/summarychar': 'char', '/саммари': 'char', '/суммари': 'char', '/вью': 'char',
  '/alias': 'char', '/псевдоним': 'char', '/nick': 'char', '/nickname': 'char', '/aliases': 'char',
  '/lib': 'char', '/библиотека': 'char', '/peoplelib': 'char', '/персы': 'char',
  '/libadd': 'char', '/добавитьизбиблиотеки': 'char', '/libcreate': 'char',
  '/addchar': 'char', '/добавитьперса': 'char', '/importchar': 'char', '/персссылка': 'char',
  '/genauto': 'char', '/автособытия': 'char',
  '/encounter': 'char', '/enc': 'char', '/встреча': 'char', '/генвстреча': 'char', '/encounters': 'char', '/встречи': 'char',
  '/points': 'char', '/баллы': 'char', '/очки': 'char', '/relations': 'char', '/симпатия': 'char', '/matrix': 'char', '/матрица': 'char',
  '/stats': 'char', '/таблица': 'char', '/статы': 'char', '/хар': 'char',
  '/sms': 'char', '/смс': 'char', '/сообщение': 'char',
  '/move': 'char', '/переместить': 'char', '/локация': 'char', '/gochar': 'char',
  '/locs': 'char', '/локации': 'char', '/кто где': 'char', '/ктогде': 'char', '/wherechar': 'char',
  '/scenario': 'scenario', '/сценарий': 'scenario', '/scene': 'scenario',
  '/scenadd': 'scenario', '/scenstart': 'scenario', '/scenrun': 'scenario',
  '/scenreply': 'scenario', '/scenmulti': 'scenario', '/scenreset': 'scenario',
  '/scenrules': 'scenario', '/правиласценария': 'scenario',
  '/scennext': 'scenario', '/далее': 'scenario', '/next': 'scenario', '/следующий': 'scenario', '/шаг': 'scenario',
  '/as': 'scenario', '/sayas': 'scenario', '/отимени': 'scenario', '/отперса': 'scenario', '/заперса': 'scenario', '/scenas': 'scenario', '/scenasay': 'scenario',
  '/scenwho': 'scenario', '/scenspeaker': 'scenario', '/scenturn': 'scenario', '/следующийперс': 'scenario', '/scennextwho': 'scenario',
  '/gm': 'scenario', '/ведущий': 'scenario',
  '/scenstatus': 'scenario', '/scenactive': 'scenario', '/scenpassive': 'scenario', '/scenchat': 'scenario', '/состав': 'scenario',
  '/scensummary': 'scenario', '/scensum': 'scenario', '/сводка': 'scenario',
  '/scenpage': 'scenario', '/scennextpage': 'scenario', '/scenprevpage': 'scenario', '/ещё': 'scenario', '/назад': 'scenario',
  '/image': 'char', '/photo': 'char', '/img': 'char', '/photoprompt': 'char', '/imageprompt': 'char', '/imgprompt': 'char', '/promptphoto': 'char', '/фотопромт': 'char', '/промтфото': 'char', '/промткартинки': 'char', '/промтдляфото': 'char', '/prompt': 'char', '/view': 'char',
  '/initiative': 'char', '/resetproactive': 'char', '/proactiveinfo': 'char',
  '/new': 'char', '/newchat': 'char', '/reset': 'char',
  '/refreshchar': 'char', '/reloadchar': 'char', '/loadchar': 'char',
  '/start': 'main', '/help': 'main', '/menu': 'main', '/section': 'main',
  '/map': 'map', '/go': 'map', '/where': 'map', '/here': 'map', '/open': 'map', '/close': 'map', '/loc': 'map',
  '/people': 'people', '/newchar': 'people', '/newchar2': 'people', '/info': 'people', '/catalog': 'people',
  '/dialog': 'dialog', '/say': 'dialog', '/join': 'dialog', '/invite': 'dialog', '/enddialog': 'dialog',
  '/event': 'event', '/afisha': 'event', '/time': 'time',
  '/story': 'story', '/scen': 'story',
  '/mem': 'memory', '/savemem': 'memory', '/summary': 'memory', '/lore': 'memory',
};
const CHAR_CONTROL_COMMANDS = new Set(['/city', '/char', '/who', '/auto', '/proactive', '/general', '/group', '/общий', '/start', '/help', '/menu', '/section',
  '/scenario', '/сценарий', '/scene', '/scenadd', '/scenstart', '/scenrun', '/scenreply', '/scenmulti', '/scenreset',
  '/scenrules', '/правиласценария',
  '/scennext', '/далее', '/next', '/следующий', '/шаг', '/scenstatus', '/scenactive', '/scenpassive', '/scenchat', '/состав',
  '/as', '/sayas', '/отперса',  '/scenas', '/scenasay',
  '/scenwho', '/scenspeaker', '/scenturn', '/следующийперс', '/scennextwho',
  '/scensummary', '/scensum', '/сводка', '/scenpage', '/scennextpage', '/scenprevpage', '/ещё', '/назад']);
const CHARACTERS = {
  'кира': 'Кира',
  'софия': 'София',
  '18 image generator 💋 🔥': '18 image generator 💋 🔥',
  '18 image generator': '18 image generator 💋 🔥',
  'image generator': '18 image generator 💋 🔥',
  'генератор': '18 image generator 💋 🔥',
  'img': '18 image generator 💋 🔥',
  'image': '18 image generator 💋 🔥',
  'тарквин': 'Тарквин',
  'морвенна': 'Морвенна',
  'элария': 'Элария',
  'dungeon master': 'Dungeon Master',
  'the sex game sweat': 'The Sex Game sweat',
  'sophia': 'Sophia',
  'neptune': 'Neptune',
  'succubus curse rpg': 'Succubus Curse RPG',
  'the ferma': 'The ferma',
  'morana': 'Morana',
};
const IMAGE_COMMANDS = new Set(['/image', '/photo', '/img', '/фото', '/картинка']);
const PHOTO_PROMPT_COMMANDS = new Set(['/photoprompt', '/imageprompt', '/imgprompt', '/promptphoto', '/фотопромт', '/промтфото', '/промткартинки', '/промтдляфото']);
const CHAR_CONTROL_COMMANDS_EXTRA = new Set(['/prompt', '/view', '/photoprompt', '/imageprompt', '/imgprompt', '/promptphoto', '/фотопромт', '/промтфото', '/промткартинки', '/промтдляфото', '/initiative', '/resetproactive', '/proactiveinfo', '/new', '/newchat', '/reset', '/lore', '/refreshchar', '/reloadchar', '/loadchar',
  '/games', '/игры', '/game', '/фетиши', '/fetish',
  '/edit', '/charcard', '/редактировать', '/карточка', '/charmem', '/memchar', '/памятьперса', '/память',
  '/param', '/params', '/параметры', '/стат', '/statsedit',
  '/summarize', '/summarychar', '/саммари', '/суммари', '/вью', '/alias', '/псевдоним', '/nick', '/nickname', '/aliases',
  '/lib', '/библиотека', '/peoplelib', '/персы', '/libadd', '/добавитьизбиблиотеки', '/libcreate', '/addchar', '/добавитьперса', '/importchar', '/персссылка']);
const SCENARIO_CMD_SET = new Set(['/scenario', '/сценарий', '/scene', '/scenadd', '/scenstart', '/scenrun', '/scenreply', '/scenmulti', '/scenreset',
  '/scenrules', '/правиласценария',
  '/scennext', '/далее', '/next', '/следующий', '/шаг', '/scenstatus', '/scenactive', '/scenpassive', '/scenchat', '/состав',
  '/as', '/sayas', '/отперса',  '/scenas', '/scenasay',
  '/scenwho', '/scenspeaker', '/scenturn', '/следующийперс', '/scennextwho',
  '/scensummary', '/scensum', '/сводка', '/scenpage', '/scennextpage', '/scenprevpage', '/ещё', '/назад']);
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
const AS_CHAR_CMDS = new Set(['/as', '/sayas', '/отперса', '/отлица', '/scenas', '/scenasay']);
const SCEN_WHO_CMDS = new Set(['/scenwho', '/scenspeaker', '/scenturn', '/следующийперс', '/scennextwho']);
function takeNameFromArg(arg, names) {
  const raw = String(arg || '').trim();
  const sorted = (names || []).slice().sort((a, b) => b.length - a.length);
  for (const n of sorted) {
    const m = raw.match(new RegExp('^' + escapeRe(n) + '(?=$|[\\s,.:!?—–-])', 'iu'));
    if (m) {
      const real = names.find(x => x.toLowerCase() === n.toLowerCase());
      return { name: real, rest: raw.slice(m[0].length).replace(/^[\s,.:—–-]+/, '').trim() };
    }
  }
  const first = raw.split(/[\s,.:!?]/)[0];
  const real = first && names.find(x => x.toLowerCase() === first.toLowerCase());
  return real ? { name: real, rest: raw.slice(first.length).replace(/^[\s,.:—–-]+/, '').trim() } : { name: '', rest: raw };
}
function escHtml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function scenarioCandidates(st) {
  const out = [];
  for (const n of ['Кира', 'София', '18 image generator 💋 🔥',
    ...(st?.generalParticipants || []), ...(st?.customPeople || []).map(p => p.name), ...(st?.scenarioChars || [])]) {
    if (n && !out.some(x => x.toLowerCase() === String(n).toLowerCase())) out.push(String(n));
  }
  return out;
}
function scenarioShortLine(text, max = 140) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length <= max ? s : s.slice(0, max).replace(/\s+\S*$/, '') + '…';
}
function parseScenarioTwoStep(raw) {
  const text = String(raw || '').trim();
  if (!text) return { visible: '', rules: '' };
  const visRe = /^(?:👁\s*)?(?:видно\s+всем|что\s+видят\s+все|шаг\s*1\s*[\.\):]?\s*(?:видно\s+всем|сцена)|visible\s+to\s+all|всем)\s*:/i;
  const rulesRe = /^(?:📜\s*)?(?:правила(?:\s+(?:сценария|для\s+ведущего|игры))?|шаг\s*2\s*[\.\):]?\s*правила(?:\s+сценария)?|rules)\s*:/i;
  const ruleStartRe = /^(?:📜\s*)?(?:правила|ведущий|задания?|легенда\s+фетиш|коды?\s+фетиш|начать\s+с|в\s+конце|все\s+начн)/i;
  let bucket = 'visible', foundMarker = false;
  const vLines = [], rLines = [];
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (rulesRe.test(t)) {
      bucket = 'rules'; foundMarker = true;
      const rest = t.replace(rulesRe, '').trim();
      if (rest) rLines.push(rest);
      continue;
    }
    if (visRe.test(t)) {
      bucket = 'visible'; foundMarker = true;
      const rest = t.replace(visRe, '').trim();
      if (rest) vLines.push(rest);
      continue;
    }
    (bucket === 'rules' ? rLines : vLines).push(line);
  }
  let visible = vLines.join('\n').trim(), rules = rLines.join('\n').trim();
  if (!foundMarker) {
    const paragraphs = text.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
    if (paragraphs.length > 1) {
      const rest = paragraphs.slice(1).join('\n\n');
      if (/ведущ|правил|задан|фетиш|легенд|орги|инцест|постепен|начать\s+с|в\s+конце/i.test(rest)) {
        visible = paragraphs[0]; rules = rest;
      }
    }
    if (!rules) {
      const lines = text.split(/\r?\n/);
      const idx = lines.findIndex((x, i) => i > 0 && ruleStartRe.test(x.trim()));
      if (idx > 0) { visible = lines.slice(0, idx).join('\n').trim(); rules = lines.slice(idx).join('\n').trim(); }
    }
  }
  return { visible: visible.slice(0, 3000), rules: rules.slice(0, 6000) };
}
function parseScenarioNames(raw, known = []) {
  const s = String(raw || '').trim();
  if (!s) return { names: [], rejected: false };
  const badText = s.length > 300
    || /[.!?«»"()\[\]{}\n\r—]/.test(s)
    || /ведущ|правил|легенд|фетиш|сценар|участник|задан|орги|инцест|секс|выбор\s+вслух|да\s+или\s+нет|до\s+четыр|номер|вещь\s+за\s+вещью|компания\s+друзей/i.test(s);
  if (badText) return { names: [], rejected: true };
  const knownMap = new Map(known.map(n => [String(n).toLowerCase().trim(), String(n)]));
  const exact = knownMap.get(s.toLowerCase());
  if (exact) return { names: [exact], rejected: false };
  const parts = s.split(/[,;]|\s+и\s+/).map(x => x.replace(/^@/, '').trim()).filter(Boolean).slice(0, 8);
  const names = [];
  for (const p of parts) {
    const k = knownMap.get(p.toLowerCase());
    if (k) { names.push(k); continue; }
    if (p.length < 2 || p.length > 40 || p.split(/\s+/).length > 3) continue;
    if (/[^A-Za-zА-Яа-яЁё\d_\s'-]/u.test(p)) continue;
    if (/ведущ|правил|легенд|фетиш|сценар|участник|задан|орги|инцест|выбор|игра|да\s+или/i.test(p)) continue;
    names.push(p);
  }
  return { names, rejected: names.length === 0 && parts.length > 0 };
}
const GENERAL_ROSTER_CMDS = new Set([
  '/general', '/group', '/общий',
  '/genadd', '/generaladd', '/добавить',
  '/genremove', '/gendel', '/убрать',
  '/genactive', '/genon', '/активен',
  '/genpassive', '/genoff', '/пассивен',
  '/genblind', '/gensight', '/невидит', '/скрытьигрока',
  '/gensee', '/видит', '/показатигрока', '/genstatus', '/статус',
  '/genstep', '/gensim', '/genevent', '/gennext', '/событие', '/продвинуть', '/симуляция', '/genblindreply',
  '/story', '/сюжет', '/продолжить',
  '/side', '/mini', '/sidechat', '/мини', '/минидиалог', '/отдельныйдиалог',
  '/sidejoin', '/sideleave', '/sidesay', '/sidestatus', '/sideend', '/endside', '/exitmini', '/выйтиизмини',
  '/gensay', '/genreply', '/ответитьза',  '/genauto', '/автособытия',
  '/create', '/gencreate', '/создать', '/персонаж',
  '/background', '/bg', '/фон', '/cast',
  '/genscenario', '/genscen', '/общийсценарий', '/задача',
  '/games', '/игры', '/game', '/фетиши', '/fetish',
  '/encounter', '/enc', '/встреча', '/генвстреча', '/encounters', '/встречи',
  '/points', '/баллы', '/очки', '/relations', '/симпатия', '/matrix', '/матрица',
  '/stats', '/таблица', '/статы', '/хар',
  '/sms', '/смс', '/сообщение',
  '/move', '/переместить', '/локация', '/gochar',
  '/locs', '/локации', '/кто где', '/ктогде', '/wherechar',
  '/edit', '/charcard', '/редактировать', '/карточка', '/charmem', '/memchar', '/памятьперса', '/память',
  '/summarize', '/summarychar', '/саммари', '/суммари', '/вью', '/alias', '/псевдоним', '/nick', '/nickname', '/aliases',
  '/lib', '/библиотека', '/peoplelib', '/персы', '/libadd', '/добавитьизбиблиотеки', '/libcreate',
  '/addchar', '/добавитьперса', '/importchar', '/персссылка',
]);
function generalActiveNames(st) {
  const names = Array.isArray(st?.generalParticipants) && st.generalParticipants.length ? st.generalParticipants : ['Кира', 'София'];
  const active = (Array.isArray(st?.generalActive) ? st.generalActive : [])
    .map(n => names.find(p => p.toLowerCase() === String(n).toLowerCase()))
    .filter(Boolean);
  return active.length ? active : names.slice(0, Math.min(2, names.length));
}
function generalPassiveNames(st) {
  const names = Array.isArray(st?.generalParticipants) && st.generalParticipants.length ? st.generalParticipants : ['Кира', 'София'];
  const active = generalActiveNames(st);
  return names.filter(n => !active.some(a => a.toLowerCase() === n.toLowerCase()));
}
function generalCandidates(st) {
  const out = [];
  for (const n of ['Кира', 'София', ...(st?.generalParticipants || []), ...(st?.customPeople || []).map(p => p.name), ...(st?.generalChars || [])]) {
    if (!n || out.some(x => x.toLowerCase() === String(n).toLowerCase())) continue;
    if (generalActiveNames(st).some(p => p.toLowerCase() === String(n).toLowerCase()) || (st?.generalParticipants || []).some(p => p.toLowerCase() === String(n).toLowerCase())) continue;
    out.push(String(n));
  }
  return out;
}
function generalRosterLine(st) {
  const active = generalActiveNames(st), passive = generalPassiveNames(st);
  const blind = (Array.isArray(st?.generalBlind) ? st.generalBlind : []).map(escHtml);
  return `🗣 Активные (с игроком): ${active.map(escHtml).join(', ')}${passive.length ? `\n👀 Пассивные: ${passive.map(escHtml).join(', ')}` : ''}${blind.length ? `\n🙈 Не видят игрока (только сценарий): ${blind.join(', ')}` : ''}`;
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
      fd.append('caption', safeText(caption, true));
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
  if (mode === 'scenario') return 'scenario';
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
  const items = flatButtons.slice(0, chatState?.mode === 'general' ? 16 : 10);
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
  if (['/games', '/игры', '/game', '/фетиши', '/fetish'].includes(cmd)) {
    return { text: '🎲 Лор игр и фетишей Кривограда: 16 фетиш-кодов, игры «А слабо?», «Кинки в клубе», «Случайный дом». Выбор игры/фетиша (/games <название|код>) и генерация сценария работают в открытой вкладке моста.', section: 'char' };
  }
  if (st.mode === 'scenario') {
    if (st.scenario?.stage === 'running' && (cmd === '/scenrun' || cmd === '/scenreply' || cmd === '/scenmulti' || cmd === '/scennext' || !cmd)) {
      const names = (st.scenario.active?.length ? st.scenario.active : st.scenario.participants) || [];
      const who = names[(st.scenario.activeIdx || 0) % Math.max(1, names.length)] || 'Кира';
      st.scenario.activeIdx = ((st.scenario.activeIdx || 0) + (cmd === '/scenmulti' ? names.length : 1)) % Math.max(1, names.length);
      return { text: `🎬 <b>${escHtml(who)}</b>: подключите мост Perchance, чтобы сценарий и реплики генерировались моделью.`, section: 'scenario', isHtml: true };
    }
    return { text: '🎬 <b>Сценарный режим</b>\nПодключите мост Perchance, чтобы задать сценарий и выбрать участников. Можно добавить ЛЮБОЕ имя: <code>/scenadd Имя</code>.', section: 'scenario', isHtml: true };
  }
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
    if (GENERAL_ROSTER_CMDS.has(cmd)) {
      return cmd === '/create' || cmd === '/gencreate' || cmd === '/создать' || cmd === '/персонаж'
        ? { text: 'Для создания персонажа из фонового состава нужна открытая вкладка моста (Perchance). /background — список.', section: 'char' }
        : ['/encounters', '/встречи'].includes(cmd)
          ? { text: '✨ Постоянные персонажи и сюжеты (Тарквин, Морвенна, Элария, Dungeon Master, The Sex Game sweat, Sophia, Neptune, Succubus Curse RPG, The ferma, Morana) — часть любого сюжета. Встречаются участникам сами, не обязательно игроку. /encounter [Имя] [кому] — вызвать встречу (нужна открытая вкладка моста).', section: 'char' }
          : ['/points', '/баллы', '/очки'].includes(cmd)
            ? { text: '🏆 Очки и таблица персонажей пересчитываются системой после каждого хода. При 100 очков — полная доминация над сюжетом («игрушка на поводке»), сопротивление возможно только у другого с 100. Точные очки, характеристики и таблица симпатии — в открытой вкладке моста (/points, /stats, /relations).', section: 'char' }
          : ['/stats', '/таблица', '/статы', '/хар'].includes(cmd)
            ? { text: '📊 Таблица персонажей: ❤ настроение (5/20), 🔥 похоть, 🗣 раскрепощённость, ⚖ карма, 🥱 похуй, 💓 желание, 🏆 очки. Открытая вкладка моста покажет таблицу всех персонажей (/stats).', section: 'char' }
          : ['/relations', '/симпатия', '/matrix', '/матрица'].includes(cmd)
            ? { text: '💞 Отношения хранятся по каждому персу: JSON знакомых {статус, симпатия, краш}; при знакомстве запись добавляется автоматически. Статусы: 0 незнакомы, 1 знакомы, 2 друзья, 3 искра, 4 секс без чувств, 5 фетиш бро, 6 отношения, 7 родственник. Полная таблица — в открытой вкладке моста.', section: 'char' }
          : ['/locs', '/локации', '/ктогде', '/wherechar'].includes(cmd)
            ? { text: `📍 Локация игрока: ${escHtml(st.place)}. Кто где и перемещения (/move Имя → Локация) — в открытой вкладке моста.`, section: 'char' }
          : ['/move', '/переместить', '/локация', '/gochar'].includes(cmd)
            ? { text: '📍 Перемещение персонажей и игрока (/move Имя → Локация) работает в открытой вкладке моста.', section: 'char' }
          : ['/sms', '/смс', '/сообщение'].includes(cmd)
            ? { text: '📱 Личные СМС тому, кто не рядом (/sms Имя <текст>), работают в открытой вкладке моста.', section: 'char' }
          : { text: `👥 <b>Общий чат</b>\n${generalRosterLine(st)}\nНапишите свободно — ответит активный по очереди, или @Имя, чтобы обратиться лично. /genadd Имя — добавить, /genremove Имя — убрать, /genactive / /genpassive / /genblind / /gensee / /genstatus — статусы (🙈 видит только сценарий). /genscenario — сценарий, /genstep или /story [направление] — следующее событие, /gensay Имя — дать ход персонажу, /side Имя1, Имя2 [| тема] — отдельный мини-диалог (/sidesay, /sidejoin, /sideleave, /sideend), /param Имя | похоть=8 | краш=9 — правка параметров, /genauto on|off — авто-симуляция, /move Имя → Локация, /locs — кто где, /sms Имя <текст> — личное сообщение не рядом, /encounter — встречи (/encounters — список), /background — фоновые, /create Имя — создать персонажа, /lib [поиск] и /libadd Имя — библиотека, /addchar <share-ссылка> — добавить по ссылке, /edit Имя | Поле: значение — ручная правка, /charmem Имя — память, /summarize Имя — суммария, /alias Имя → Псевдоним.`, section: 'char', isHtml: true };
    }
    const who = pick(generalActiveNames(st));
    const line = who === 'Кира'
      ? 'бля, опять ты 😏 ну давай, пиши, я на связи'
      : who === 'София' ? 'Привет. Я София. Да, та самая, про которую Амина наверняка уже рассказала лишнего.' : `Привет, тут ${who}.`;
    return { text: `<b>${escHtml(who)}</b>: ${line}`, section: 'char', isHtml: true };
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
        generalParticipants: ['Кира', 'София'], generalActive: ['Кира', 'София'], generalSpeakerIdx: 0,
        generalBlind: [], generalEventLog: [], generalAuto: false, generalAutoMinutes: 15, generalLastEventAt: 0,
        scenario: { text: '', participants: [], activeIdx: 0, stage: 'scenario' }, scenarioChars: [],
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
    if (!Array.isArray(st.generalActive) || !st.generalActive.length) st.generalActive = st.generalParticipants.slice(0, Math.min(2, st.generalParticipants.length));
    if (!Array.isArray(st.generalBlind)) st.generalBlind = [];
    if (!Array.isArray(st.generalEventLog)) st.generalEventLog = [];
    if (typeof st.generalAuto !== 'boolean') st.generalAuto = false;
    if (typeof st.generalAutoMinutes !== 'number') st.generalAutoMinutes = 15;
    if (typeof st.generalLastEventAt !== 'number') st.generalLastEventAt = 0;
    if (typeof st.generalSpeakerIdx !== 'number') st.generalSpeakerIdx = 0;
    if (!st.messageMemory) st.messageMemory = {};
    if (!st.userMessageMemory) st.userMessageMemory = {};
    if (!st.sofiaProactive) st.sofiaProactive = { aiCountSinceLast: 0, threshold: 12, countTotal: 0, lastType: null };
    if (!st.scenario || typeof st.scenario !== 'object') st.scenario = { text: '', participants: [], activeIdx: 0, stage: 'scenario' };
    if (!Array.isArray(st.scenario.participants)) st.scenario.participants = [];
    if (typeof st.scenario.activeIdx !== 'number') st.scenario.activeIdx = 0;
    if (!Array.isArray(st.scenarioChars)) st.scenarioChars = [];
    return st;
  }
  scenarioSnapshot(st) {
    const sc = st.scenario || { text: '', participants: [], active: [], activeIdx: 0, stage: 'scenario', page: 0 };
    const list = sc.participants || [];
    const active = (Array.isArray(sc.active) && sc.active.length ? sc.active : list).filter(n => list.some(p => p.toLowerCase() === String(n).toLowerCase()));
    const speakerList = active.length ? active : list;
    return {
      text: sc.text || '', rules: sc.rules || '', participants: [...list], activeIdx: sc.activeIdx || 0,
      active: [...speakerList], stage: sc.stage || 'scenario',
      speaker: speakerList[(sc.activeIdx || 0) % Math.max(1, speakerList.length)] || '',
      candidates: (Array.isArray(sc.candidates) && sc.candidates.length ? sc.candidates : scenarioCandidates(st)),
      page: sc.page || 0, place: sc.place || st.place, summary: sc.summary || '', beats: Array.isArray(sc.beats) ? sc.beats.slice(-12) : [],
    };
  }
  scenarioStatusText(st) {
    const sc = this.scenarioSnapshot(st);
    const esc = escHtml;
    const compact = [
      `🎬 <b>Видно всем:</b> ${esc(scenarioShortLine(sc.text, 140) || '(не задано)')}`,
      sc.rules ? `📜 <b>Правила:</b> ${esc(scenarioShortLine(sc.rules, 140))}` : '',
      `👥 <b>Участники (${sc.participants.length}):</b> ${sc.participants.length ? sc.participants.map(esc).join(', ') : 'пока не выбраны'}`,
    ].filter(Boolean).join('\n');
    if (sc.stage === 'scenario') {
      return `🎬 <b>Сценарный режим, два шага</b>\n1. Что видят все участники (завязка сцены).\n2. Правила для ведущего (/scenrules).\nНапишите шаг 1 или нажмите «🎲 Придумать сценарий».`;
    }
    if (sc.stage === 'rules') {
      return `🎬 <b>Шаг 1 принят:</b> ${esc(scenarioShortLine(sc.text, 200))}\n\n📜 <b>Шаг 2 — правила для сценария</b>: напишите, кто ведёт, когда задание считается выполненным, темп и фетиши, или нажмите «📜 Придумать правила» / «➡️ Без правил».`;
    }
    if (sc.stage === 'participants') {
      return `${compact}\nВыберите персонажей кнопками или напишите имена через запятую (можно новое имя). Когда состав готов — «✅ Начать сценарий». /scenrules — правила.`;
    }
    const inactive = sc.participants.filter(n => !(sc.active || []).some(a => a.toLowerCase() === n.toLowerCase()));
    return `🎬 <b>Сценарий в работе</b>\n${esc(scenarioShortLine(sc.text, 180))}\n🗣 <b>Активный чат:</b> ${(sc.active || []).map(esc).join(', ') || '—'}${inactive.length ? `\n👀 <b>Не в активном чате:</b> ${inactive.map(esc).join(', ')}` : ''}\nСледующий ответ: <b>${esc(sc.speaker || sc.participants[0] || '—')}</b>\nКнопки: «⏭ Далее» (ход сцены + ответ следующего), «💬 Ответ», «🎬 Только сцена», «🎭 Все ответят» (каждый активный по очереди).`;
  }
  async enqueueScenario(chatId, text, kind, userMessageId = null, extra = {}) {
    const snap = await this.withState(() => {
      const s = this.chat(chatId);
      s.mode = 'scenario'; s.section = 'scenario'; s.lastActivity = Date.now();
      return this.scenarioSnapshot(s);
    });
    return this.enqueue(chatId, text, {
      mode: 'scenario', character: snap.speaker, kind, userMessageId, scenario: snap, ...extra,
    });
  }
  _takeNextJob() {
    const job = this._data.queue.shift();
    // forget-задачи не требуют ответа моста: сам факт выдачи в poll означает исполнение.
    if (job && job.kind !== 'forget') this._data.inflight[job.id] = job;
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
      const forgetStale = Date.now() - 600_000;
      for (const [id, job] of Object.entries(this._data.inflight)) {
        if ((job.ts || 0) < forgetStale && job.kind === 'forget') { delete this._data.inflight[id]; continue; }
        if ((job.ts || 0) < stale) { delete this._data.inflight[id]; this._data.queue.push(job); }
      }
      // Проактивные задачи старше 10 минут не посылаем — они уже не актуальны.
      this._data.queue = this._data.queue.filter(j =>
        (j.kind !== 'proactive' && j.kind !== 'forget') || Date.now() - (j.ts || 0) < 600_000);
      if (this._data.queue.length) return;
      waiterPromise = new Promise(resolve => {
        const w = job => resolve(job || null);
        this._waiters.add(w);
        setTimeout(() => { if (this._waiters.delete(w)) w(null); }, maxWaitMs);
      });
    });
    return waiterPromise ? await waiterPromise : await this.withState(() => this._takeNextJob() || null);
  }
  async deliver(chatId, text, { section, buttons, statePatch, isHtml = false, job = null, replaceMessageId = null, mode, character, sender = '', senderLabel = '', prompt = '', promptMeta = null, photoBase64 = '', userMessageId = null } = {}) {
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
        if (Array.isArray(statePatch.generalParticipants)) st.generalParticipants = statePatch.generalParticipants.slice(0, 8);
        if (Array.isArray(statePatch.generalActive)) st.generalActive = statePatch.generalActive.slice(0, 8);
        if (Array.isArray(statePatch.generalBlind)) st.generalBlind = statePatch.generalBlind.slice(0, 8);
        if (Array.isArray(statePatch.generalEventLog)) st.generalEventLog = statePatch.generalEventLog.slice(-12);
        if (Array.isArray(statePatch.generalCreated)) st.generalCreated = statePatch.generalCreated.slice(0, 8);
        if (Array.isArray(statePatch.generalEventChars)) st.generalEventChars = statePatch.generalEventChars.slice(0, 4);
        if (typeof statePatch.generalAuto === 'boolean') st.generalAuto = statePatch.generalAuto;
        if (typeof statePatch.generalAutoMinutes === 'number') st.generalAutoMinutes = statePatch.generalAutoMinutes;
        if (typeof statePatch.generalLastEventAt === 'number') st.generalLastEventAt = statePatch.generalLastEventAt;
        if (typeof statePatch.generalScenario === 'string') st.generalScenario = statePatch.generalScenario;
        if ('sideChat' in statePatch) st.sideChat = statePatch.sideChat || null;
        if (statePatch.scenario && typeof statePatch.scenario === 'object') {
          if (!st.scenario || typeof st.scenario !== 'object') st.scenario = { text: '', participants: [], active: [], activeIdx: 0, stage: 'scenario' };
          const ps = statePatch.scenario;
          if (typeof ps.text === 'string') st.scenario.text = ps.text;
          if (typeof ps.rules === 'string') st.scenario.rules = ps.rules;
          if (Array.isArray(ps.participants)) st.scenario.participants = ps.participants.slice(0, 12);
          if (Array.isArray(ps.active)) st.scenario.active = ps.active.slice(0, 12);
          if (typeof ps.activeIdx === 'number') st.scenario.activeIdx = ps.activeIdx;
          if (typeof ps.stage === 'string') st.scenario.stage = ps.stage;
          if (typeof ps.page === 'number') st.scenario.page = ps.page;
          if (typeof ps.place === 'string') st.scenario.place = ps.place;
          if (typeof ps.summary === 'string') st.scenario.summary = ps.summary;
          if (Array.isArray(ps.beats)) st.scenario.beats = ps.beats.slice(-12);
          if (typeof ps.sinceSummary === 'number') st.scenario.sinceSummary = ps.sinceSummary;
          if (typeof ps.speaker === 'string') st.scenario.speaker = ps.speaker;
        }
        if (statePatch?.scenarioChars) {
          for (const name of statePatch.scenarioChars) {
            if (name && !st.scenarioChars.includes(name)) st.scenarioChars.push(name);
          }
        }
      }
      if (job) {
        const isCommand = !!normalizeCommand(job.text) || job.kind === 'proactive' || job.kind === 'genevent' || job.kind === 'genblindreply';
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
        ? buttons.slice(0, st.mode === 'general' ? 17 : 10).map(b => ({ label: String(b.label || '').slice(0, 58), cmd: String(b.cmd || '').slice(0, 180) }))
        : deriveButtons({
          section: finalSection, text, mode: st.mode, character: st.character,
          state: st.mode === 'scenario'
            ? { stage: st.scenario?.stage || 'scenario', participants: st.scenario?.participants || [], candidates: scenarioCandidates(st) }
            : st.mode === 'general'
              ? { generalParticipants: st.generalParticipants, generalActive: generalActiveNames(st), generalCandidates: generalCandidates(st), generalBlind: st.generalBlind,
                  generalCreated: st.generalCreated, generalEventChars: st.generalEventChars, sideChat: st.sideChat || null }
              : { locations: st.mode === 'character' ? [] : st.openPlaces, people: st.mode === 'character' ? [] : st.knownPeople, place: st.place },
        });
      let promptId = 0;
      if (prompt) {
        promptId = (st.promptSeq || 0) + 1;
        st.promptSeq = promptId;
        st.promptLog[promptId] = { text: String(prompt).slice(0, 24000), meta: promptMeta || {}, ts: Date.now() };
        const keys = Object.keys(st.promptLog).map(Number).sort((a, b) => a - b);
        for (const k of keys.slice(0, -20)) delete st.promptLog[k];
      }
      const maxFlat = st.mode === 'general' ? 16 : 10;
      const finalFlat = promptId ? [...flat.slice(0, maxFlat - 1), { label: '🔍 Промт', cmd: 'p:' + promptId }] : flat;
      const sourceUserId = job?.userMessageId || userMessageId || (!job && st.lastUserMessageId) || null;
      return {
        finalSection, flat: finalFlat,
        markup: withDeleteRow(telegramKeyboard(finalFlat, st), sourceUserId),
        targetId: replaceMessageId || null, sourceUserId,
      };
    });
    let res;
    const senderPrefix = sender ? `<b>${escHtml(senderLabel || sender)}</b>: ` : '';
    if (photoBase64) {
      if (prepared.targetId) await tg(this.env.BOT_TOKEN, 'deleteMessage', { chat_id: chatId, message_id: prepared.targetId });
      res = await tgPhoto(this.env.BOT_TOKEN, chatId, photoBase64, {
        caption: senderPrefix + safeText(text || '📸', isHtml), replyMarkup: prepared.markup,
      });
      if (!res.ok && text) res = await this.deliver(chatId, text, { section: prepared.finalSection, buttons: prepared.flat.slice(0, -1), isHtml, mode, character, userMessageId: prepared.sourceUserId });
    } else {
      const body = { chat_id: chatId, text: senderPrefix + safeText(text, isHtml), parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: prepared.markup };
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
    const label = entry.meta?.label ? ` · ${escHtml(entry.meta.label)}` : '';
    const info = entry.meta?.tokens ? ` ≈${Number(entry.meta.tokens)} токенов` : '';
    // Telegram ограничивает одно сообщение 4096 символами — делим полный промт на части,
    // чтобы «🔍 Промт» показывал ровно то, что ушло модели, без обрезки посреди слова.
    const chunks = [];
    let rest = String(entry.text);
    while (rest.length > 3400) {
      let cut = rest.lastIndexOf('\n', 3400);
      if (cut < 1000) cut = 3400;
      chunks.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    if (rest) chunks.push(rest);
    let last = null;
    for (let i = 0; i < chunks.length; i++) {
      const head = `<b>🔍 Промт${label}${info}${chunks.length > 1 ? ` · часть ${i + 1}/${chunks.length}` : ''}</b>\n`;
      last = await tg(this.env.BOT_TOKEN, 'sendMessage', {
        chat_id: chatId, text: head + `<pre>${escHtml(chunks[i])}</pre>`,
        parse_mode: 'HTML', disable_web_page_preview: true,
        reply_markup: withDeleteRow({ inline_keyboard: [] }),
      });
      if (last?.result?.message_id) await this.withState(() => trackBotMessage(this.chat(chatId), last.result.message_id));
    }
    return last;
  }
  async enqueue(chatId, text, { mode, character, kind = 'message', userMessageId = null, resetScope = '', start = false, scenario = null, general = null, forceSpeaker = null } = {}) {
    const st = this.chat(chatId);
    if (userMessageId) trackUserMemory(st, userMessageId, { userText: text, mode: mode || st.mode, character: character || st.character });
    const job = {
      id: crypto.randomUUID(), chatId, text,
      mode: mode || st.mode, character: character || st.character,
        section: st.mode === 'scenario' ? 'scenario' : st.mode === 'character' ? 'char' : detectSection(text, '', st.section),
        kind, ts: Date.now(), placeholderId: null, userMessageId, resetScope, start, scenario, forceSpeaker,
        general: general || ((mode || st.mode) === 'general'
          ? { participants: generalActiveNames(st).concat(generalPassiveNames(st)), active: generalActiveNames(st), blind: (st.generalBlind || []).slice(),
              created: (st.generalCreated || []).slice(), eventChars: (st.generalEventChars || []).slice(),
              sideChat: st.sideChat || null } : null),
    };
    const placeholder = await tg(this.env.BOT_TOKEN, 'sendMessage', {
      chat_id: chatId, text: kind === 'image' ? '⏳ Фото генерируется…' : kind === 'photoprompt' ? '⏳ Составляю промт для фото…' : kind === 'genevent' ? '⏳ Событие по сценарию…' : (kind === 'proactive' || kind === 'greeting') ? '⏳ Пишет…' : '⏳ Город отвечает…', disable_web_page_preview: true,
    });
    if (placeholder.ok && placeholder.result?.message_id) job.placeholderId = placeholder.result.message_id;
    await this.withState(() => { this._data.queue.push(job); this._flushWaiters(); });
    return { queued: true, jobId: job.id };
  }
  async handleScenario(chatId, text, cmd, arg, userMessageId) {
    const SCEN_CMDS = SCENARIO_CMD_SET;
    const setStage = stage => this.withState(() => {
      const s = this.chat(chatId);
      s.mode = 'scenario'; s.section = 'scenario'; s.lastActivity = Date.now();
      s.scenario.stage = stage;
      return this.scenarioSnapshot(s);
    }).then(() => this.withState(() => this.chat(chatId)));
    const replyStatus = async (note = '') => {
      const s = await this.withState(() => this.chat(chatId));
      return this.deliver(chatId, (note ? escHtml(note) + '\n' : '') + this.scenarioStatusText(s), { section: 'scenario', isHtml: true, mode: 'scenario' });
    };

    if (cmd === '/scenreset') {
      const offline = await this.withState(() => Date.now() - (this._data.lastBridgePoll || 0) > BRIDGE_OFFLINE_MS);
      await this.withState(() => {
        const s = this.chat(chatId);
        s.mode = 'scenario'; s.section = 'scenario'; s.lastActivity = Date.now();
        s.scenario = { text: '', rules: '', participants: [], active: [], activeIdx: 0, stage: 'scenario', messages: [], beats: [], summary: '', summaries: [], sinceSummary: 0, page: 0, place: s.place };
        s.history = []; s.messageMemory = {}; s.userMessageMemory = {}; s.promptLog = {};
        s.generalScenario = ''; s.generalScenarioRules = ''; s.generalScenarioBrief = '';
        s.generalMessages = []; s.generalLocs = []; s.generalEventLog = []; s.generalSceneSummary = '';
        s.scenarioChars = [];
      });
      if (offline) return replyStatus('🎬 Сценарная память очищена (локальный режим воркера).');
      return this.enqueue(chatId, '/scenreset', { mode: 'scenario', character: '', kind: 'reset', resetScope: 'scenario', userMessageId: null });
    }
    if (cmd === '/scenario' || cmd === '/сценарий' || cmd === '/scene') {
      const sub = arg.trim();
      if (/^participants\b|участник/i.test(sub)) return replyStatus();
      if (/^(auto|придумай|сгенерируй|рандом)\b/i.test(sub)) {
        await this.withState(() => {
          const s = this.chat(chatId);
          s.mode = 'scenario'; s.section = 'scenario'; s.lastActivity = Date.now();
          s.scenario.stage = 'scenario';
        });
        return this.enqueueScenario(chatId, '/scenario auto', 'scenario_generate', userMessageId);
      }
      if (sub) {
        const two = parseScenarioTwoStep(sub);
        await this.withState(() => {
          const s = this.chat(chatId);
          s.mode = 'scenario'; s.section = 'scenario'; s.lastActivity = Date.now();
          s.scenario.text = two.visible.slice(0, 3000);
          s.scenario.rules = two.rules.slice(0, 6000);
          s.scenario.stage = two.rules ? 'participants' : 'rules';
          s.scenario.activeIdx = 0;
          s.scenario.active = [];
          s.scenario.page = 0;
        });
        return replyStatus();
      }
      await setStage('scenario');
      return replyStatus();
    }
    const s0 = await this.withState(() => this.chat(chatId));
    const stage = s0.scenario?.stage || 'scenario';
    if (cmd === '/scenrules' || cmd === '/правиласценария' || (!cmd && stage === 'rules')) {
      const raw = cmd === '/scenrules' || cmd === '/правиласценария' ? arg.trim() : text.trim();
      if (/^(clear|сброс|убрать|нет|skip|без\s+правил|далее|к\s+участникам)$/i.test(raw)) {
        await this.withState(() => {
          const s = this.chat(chatId);
          s.mode = 'scenario'; s.section = 'scenario'; s.lastActivity = Date.now();
          s.scenario.rules = ''; s.scenario.stage = 'participants';
        });
        return replyStatus();
      }
      if (/^(auto|придумай|сгенерируй)\b/i.test(raw)) {
        return this.enqueueScenario(chatId, '/scenrules auto', 'scenario_rules', userMessageId);
      }
      if (!raw) {
        const s = await this.withState(() => this.chat(chatId));
        return this.deliver(chatId, (s.scenario.rules ? `📜 <b>Правила сценария:</b>\n${escHtml(s.scenario.rules)}\n\n` : '📜 Правила пока не заданы.\n')
          + 'Изменить: <code>/scenrules &lt;текст&gt;</code> | <code>/scenrules auto</code> | <code>/scenrules clear</code>\n' + this.scenarioStatusText(s), {
          section: 'scenario', isHtml: true, mode: 'scenario',
        });
      }
      const cleaned = raw.replace(/^\s*(?:📜\s*)?правила(?:\s+(?:сценария|для\s+ведущего))?\s*:/i, '').trim().slice(0, 6000);
      await this.withState(() => {
        const s = this.chat(chatId);
        s.mode = 'scenario'; s.section = 'scenario'; s.lastActivity = Date.now();
        s.scenario.rules = cleaned; s.scenario.stage = 'participants';
      });
      return replyStatus();
    }
    if (cmd === '/scenadd' || (!cmd && stage === 'participants')) {
      const raw = cmd === '/scenadd' ? arg : text;
      const parsed = raw.trim().toLowerCase() === 'all'
        ? { names: scenarioCandidates(s0).slice(0, 4), rejected: false }
        : parseScenarioNames(raw, scenarioCandidates(s0));
      if (parsed.rejected) {
        return replyStatus('❌ Похоже на текст сценария или правил, а не на имена. Укажите имена через запятую (до 8, каждое до 3 слов) или выберите кнопками.');
      }
      if (!parsed.names.length) return replyStatus();
      await this.withState(() => {
        const s = this.chat(chatId);
        s.mode = 'scenario'; s.section = 'scenario'; s.lastActivity = Date.now();
        s.scenario.stage = 'participants';
        for (const name of parsed.names) {
          const i = s.scenario.participants.findIndex(x => x.toLowerCase() === name.toLowerCase());
          if (i >= 0) s.scenario.participants.splice(i, 1);
          else if (s.scenario.participants.length < 12) {
            s.scenario.participants.push(name);
            if (!scenarioCandidates(s).some(x => x.toLowerCase() === name.toLowerCase()) && !s.scenarioChars.includes(name)) {
              s.scenarioChars.push(name);
            }
          }
        }
      });
      return replyStatus();
    }
    if (cmd === '/scenstart') {
      const s = await this.withState(() => this.chat(chatId));
      if (!s.scenario.text) return replyStatus();
      if (!s.scenario.participants.length) {
        return this.deliver(chatId, '👥 Сначала выберите хотя бы одного участника сценария.', {
          section: 'scenario', isHtml: true, mode: 'scenario',
        });
      }
      await setStage('running');
      await this.withState(() => {
        const s = this.chat(chatId);
        s.scenario.active = [...s.scenario.participants];
        s.scenario.activeIdx = 0;
        s.scenario.beats = [];
        s.scenario.summary = '';
        s.scenario.sinceSummary = 0;
        s.scenario.place = s.place;
      });
      const cur = await this.withState(() => this.chat(chatId));
      return this.deliver(chatId, `🎬 <b>Сценарий готов</b>\nУчастники: ${cur.scenario.participants.map(escHtml).join(', ')}\nНажмите «⏭ Далее»: сцена сделает один ход, затем ответит следующий активный участник.`, {
        section: 'scenario', isHtml: true, mode: 'scenario',
      });
    }
    if (cmd === '/scenpage' || ['/scennextpage', '/scenprevpage', '/ещё', '/назад'].includes(cmd)) {
      await this.withState(() => {
        const s = this.chat(chatId);
        const total = Math.max(1, Math.ceil(scenarioCandidates(s).length / 5));
        const delta = /prev|назад/i.test(cmd) ? -1 : (/^\d+$/.test(arg.trim()) ? Number(arg.trim()) - 1 - (s.scenario.page || 0) : 1);
        s.scenario.page = Math.max(0, Math.min(total - 1, (s.scenario.page || 0) + delta));
      });
      const fresh = await this.withState(() => this.chat(chatId));
      const snap = this.scenarioSnapshot(fresh);
      return this.deliver(chatId, `👥 Список персонажей, стр. ${(snap.page || 0) + 1}/${Math.max(1, Math.ceil(snap.candidates.length / 5))}. Выберите кнопкой или напишите <code>/scenadd &lt;любое имя&gt;</code>.`, {
        section: 'scenario', isHtml: true, mode: 'scenario',
      });
    }
    if (!cmd && stage === 'scenario') {
      const two = parseScenarioTwoStep(text);
      await this.withState(() => {
        const s = this.chat(chatId);
        s.mode = 'scenario'; s.section = 'scenario'; s.lastActivity = Date.now();
        s.scenario.text = two.visible.slice(0, 3000);
        s.scenario.rules = two.rules.slice(0, 6000);
        s.scenario.stage = two.rules ? 'participants' : 'rules';
        s.scenario.page = 0;
      });
      return replyStatus();
    }
    const s1 = await this.withState(() => this.chat(chatId));
    if (s1.scenario.stage !== 'running' || !s1.scenario.participants.length) {
      return this.deliver(chatId, this.scenarioStatusText(s1), { section: 'scenario', isHtml: true, mode: 'scenario' });
    }
    if (cmd === '/scenstatus' || ['/scenactive', '/scenpassive', '/scenchat', '/состав'].includes(cmd)) {
      const snap = this.scenarioSnapshot(s1);
      const active = [...(snap.active || [])];
      if (cmd === '/scenpassive' || cmd === '/scenactive') {
        const wanted = cmd === '/scenactive';
        const names = arg.split(/[,;]\s*/).map(x => x.replace(/^@/, '').trim()).filter(Boolean);
        for (const n of names) {
          const real = snap.participants.find(p => p.toLowerCase() === n.toLowerCase());
          if (!real) continue;
          const has = active.some(a => a.toLowerCase() === real.toLowerCase());
          if (has !== wanted) {
            const next = wanted ? [...active, real] : active.filter(a => a.toLowerCase() !== real.toLowerCase());
            if (next.length) active.splice(0, active.length, ...next);
          }
        }
      } else if (arg.trim()) {
        const real = snap.participants.find(p => p.toLowerCase() === arg.trim().toLowerCase());
        if (real) {
          const has = active.some(a => a.toLowerCase() === real.toLowerCase());
          const next = has ? active.filter(a => a.toLowerCase() !== real.toLowerCase()) : [...active, real];
          if (next.length) active.splice(0, active.length, ...next);
        }
      }
      await this.withState(() => {
        const s = this.chat(chatId);
        s.scenario.active = [...active];
        s.scenario.activeIdx = (s.scenario.activeIdx || 0) % Math.max(1, active.length);
      });
      const fresh = await this.withState(() => this.chat(chatId));
      const fsnap = this.scenarioSnapshot(fresh);
      const inactive = fresh.scenario.participants.filter(n => !active.some(a => a.toLowerCase() === n.toLowerCase()));
      return this.deliver(chatId, `📌 <b>Активный чат:</b> 🗣 ${active.map(escHtml).join(', ') || 'никого'}\n👀 <b>Не в активном чате:</b> ${inactive.map(escHtml).join(', ') || 'никого'}\nСледующий ответ: <b>${escHtml(fsnap.speaker || '—')}</b>\nПереключить: <code>/scenstatus Имя</code> или <code>/scenactive Имя1, Имя2</code> / <code>/scenpassive Имя</code>`, {
        section: 'scenario', isHtml: true, mode: 'scenario',
      });
    }
    if (AS_CHAR_CMDS.has(cmd)) {
      const parts = await this.withState(() => {
        const s = this.chat(chatId);
        const { name, rest } = takeNameFromArg(arg, s.scenario.participants || []);
        if (!name || !rest) return null;
        if (!Array.isArray(s.scenario.dialogue)) s.scenario.dialogue = [];
        const clean = String(rest).replace(/\s+/g, ' ').trim().slice(0, 1500);
        s.scenario.dialogue.push(`${name}: ${clean}`);
        const active = (s.scenario.active?.length ? s.scenario.active : s.scenario.participants) || [];
        const idx = active.findIndex(n => n.toLowerCase() === name.toLowerCase());
        s.scenario.activeIdx = idx >= 0 ? (idx + 1) % active.length : (s.scenario.activeIdx || 0);
        return { name, clean, next: active[(s.scenario.activeIdx || 0) % Math.max(1, active.length)] || '—' };
      });
      if (!parts) {
        const cur = await this.withState(() => this.chat(chatId));
        return this.deliver(chatId, `Укажите: <code>/as ${escHtml((cur.scenario.participants || [])[0] || 'Кира')} &lt;реплика&gt;</code>\nУчастники: ${(cur.scenario.participants || []).map(escHtml).join(', ') || 'не выбраны'}`, { section: 'scenario', isHtml: true, mode: 'scenario' });
      }
      return this.deliver(chatId, `🎭 <b>От имени ${escHtml(parts.name)}</b> записано:\n${escHtml(parts.name)}: ${escHtml(parts.clean)}\nСледующий ответ: <b>${escHtml(parts.next)}</b>`, { section: 'scenario', isHtml: true, mode: 'scenario' });
    }
    if (SCEN_WHO_CMDS.has(cmd)) {
      const res = await this.withState(() => {
        const s = this.chat(chatId);
        const active = s.scenario.active?.length ? s.scenario.active : s.scenario.participants || [];
        const { name } = takeNameFromArg(arg, active);
        if (!name) return null;
        const list = active.includes(name) ? active : [...active, name];
        s.scenario.active = list;
        s.scenario.activeIdx = list.findIndex(n => n.toLowerCase() === name.toLowerCase());
        return { name, active: list };
      });
      if (!res) return this.deliver(chatId, 'Укажите участника: <code>/scenwho Имя</code>', { section: 'scenario', isHtml: true, mode: 'scenario' });
      return this.deliver(chatId, `🎯 Следующим в сценарии ответит: <b>${escHtml(res.name)}</b>\nАктивный чат: 🗣 ${res.active.map(escHtml).join(', ')}\n«⏭ Далее» / <code>/scennext</code> теперь даст ход ${escHtml(res.name)}.`, { section: 'scenario', isHtml: true, mode: 'scenario' });
    }
    if (['/scennext', '/далее', '/next', '/следующий', '/шаг'].includes(cmd)) {
      const active = s1.scenario.active?.length ? s1.scenario.active : s1.scenario.participants || [];
      const { name, rest } = takeNameFromArg(arg, active);
      if (name) {
        await this.withState(() => {
          const s = this.chat(chatId);
          const list = s.scenario.active?.length ? s.scenario.active : s.scenario.participants;
          s.scenario.activeIdx = list.findIndex(n => n.toLowerCase() === name.toLowerCase());
        });
        return this.enqueueScenario(chatId, `/scennext ${rest}`.trim(), 'scennext', userMessageId, { forceSpeaker: name });
      }
      return this.enqueueScenario(chatId, text, 'scennext', userMessageId);
    }
    if (['/scensummary', '/scensum', '/сводка'].includes(cmd)) return this.enqueueScenario(chatId, cmd, 'scensummary', userMessageId);
    if (cmd === '/scenrun') return this.enqueueScenario(chatId, cmd, 'scenrun', userMessageId);
    if (cmd === '/scenmulti') return this.enqueueScenario(chatId, cmd, 'scenmulti', userMessageId);
    if (cmd === '/scenreply') {
      const active = s1.scenario.active?.length ? s1.scenario.active : s1.scenario.participants || [];
      const { name } = takeNameFromArg(arg, active);
      if (name) {
        await this.withState(() => {
          const s = this.chat(chatId);
          const list = s.scenario.active?.length ? s.scenario.active : s.scenario.participants;
          s.scenario.activeIdx = list.findIndex(n => n.toLowerCase() === name.toLowerCase());
        });
        return this.enqueueScenario(chatId, `(ответ от имени ${name})`, 'scenreply', userMessageId, { forceSpeaker: name });
      }
      return this.enqueueScenario(chatId, '(ответ от имени текущего персонажа)', 'scenreply', userMessageId);
    }
    return this.enqueueScenario(chatId, text, 'scenreply', userMessageId);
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
        ? `👥 <b>Общий чат</b>: ${generalRosterLine(cur).replace(/\n/g, ' · ')}.`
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
        ? `👥 <b>Общий чат</b>: ${(st.generalParticipants || ['Кира', 'София']).map(escHtml).join(', ')}.\n${generalRosterLine(st)}\n@Имя — обратиться лично; /genstep или /story — следующее событие по сценарию; /side Имя1, Имя2 — мини-диалог; /param Имя | похоть=8 — параметры; /genadd Имя — добавить. Личные диалоги не смешиваются. /char <имя> — личный чат, /city — к Городу.`
        : st.mode === 'character'
          ? `Сейчас на связи: <b>${escHtml(st.character)}</b>. Автозаход раз в 5 мин: ${st.auto ? 'вкл' : 'выкл'}. /general — общий чат, /city — к Городу.`
          : `Сейчас на связи: <b>Город</b>. /char Кира, /char София или /general — общий чат.`,
        { section: st.mode === 'city' ? 'main' : 'char', isHtml: true, mode: st.mode, character: st.character });
    }
    if (SCENARIO_CMD_SET.has(cmd) || (st.mode === 'scenario' && !cmd)) {
      return this.handleScenario(chatId, text, cmd, arg, userMessageId);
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
      const cur = await this.withState(() => this.chat(chatId));
      if (cur.mode === 'scenario') {
        await this.withState(() => { this.chat(chatId).scenario.activeIdx = 0; });
        return this.deliver(chatId, '🆕 Сценарий начат с чистого контекста. Участники и текст сценария сохранены.', {
          section: 'scenario', isHtml: true, mode: 'scenario',
        });
      }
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
    if (PHOTO_PROMPT_COMMANDS.has(cmd)) {
      if (offline) return this.deliver(chatId, 'Для составления промта по контексту нужна открытая вкладка моста (Perchance).', { section: 'char' });
      return this.enqueue(chatId, text, { mode: current.mode, character: current.character, kind: 'photoprompt', userMessageId });
    }
    if (IMAGE_COMMANDS.has(cmd)) {
      if (offline) return this.deliver(chatId, 'Для генерации фото нужна открытая вкладка моста (Perchance).', { section: 'char' });
      return this.enqueue(chatId, text, { mode: current.mode, character: current.character, kind: 'image', userMessageId });
    }
    const isCharMessage = (current.mode === 'character' || current.mode === 'general')
      && (!cmd || (!CHAR_CONTROL_COMMANDS.has(cmd) && !CHAR_CONTROL_COMMANDS_EXTRA.has(cmd) && !IMAGE_COMMANDS.has(cmd)));
    const effectiveMode = GENERAL_ROSTER_CMDS.has(cmd) ? 'general' : current.mode;
    if (offline) {
      const local = respondLocally(text, { ...current, mode: effectiveMode });
      return this.deliver(chatId, local.text, { section: local.section || (isCharMessage ? 'char' : local.section), isHtml: true, mode: effectiveMode, character: current.character });
    }
    return this.enqueue(chatId, text, { mode: effectiveMode, character: current.character, kind: 'message', userMessageId });
  }
  async submitResult(payload) {
    const jobId = String(payload?.jobId || '');
    if (!jobId) return { ok: false, error: 'jobId required' };
    const job = await this.withState(() => this._data.inflight[jobId] || this._data.queue.find(j => j.id === jobId) || null);
    if (!job) return { ok: false, error: 'unknown or already answered jobId' };
    if (job.kind === 'forget') return this.ackJob(jobId);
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
      sender: payload.sender || '',
      senderLabel: payload.senderLabel || '',
      prompt: payload.prompt || '', promptMeta: payload.promptMeta || null,
      photoBase64: payload.photoBase64 || '',
      userMessageId: job.userMessageId || null,
    });
  }
  async ackJob(jobId) {
    const id = String(jobId || '');
    const removed = await this.withState(() => {
      const inQueue = this._data.queue.findIndex(j => j.id === id);
      if (inQueue >= 0) { this._data.queue.splice(inQueue, 1); return true; }
      if (this._data.inflight[id]) { delete this._data.inflight[id]; return true; }
      return false;
    });
    return { ok: true, acked: removed };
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
      if (st.mode === 'general' && st.generalAuto && !offline) {
        const interval = Math.max(5, Math.min(120, Number(st.generalAutoMinutes) || 15)) * 60 * 1000;
        if (now - (st.generalLastEventAt || 0) >= interval
          && !this._data.queue.some(j => j.chatId === chatId && j.kind === 'genevent')) {
          await this.withState(() => { const s = this.chat(chatId); s.generalLastEventAt = Date.now(); });
          await this.enqueue(chatId, '(авто: следующее событие по сценарию)', { mode: 'general', kind: 'genevent' });
          result.push({ chatId, via: 'bridge', kind: 'genevent' });
        }
        continue;
      }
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
    if (path === '/api/ack' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      return jsonResponse(request, await this.ackJob(body?.jobId));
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
    endpoints: ['/telegram/webhook', '/api/poll', '/api/result', '/api/ack', '/api/state', '/api/tick', '/setup'],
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
        { command: 'genadd', description: 'Добавить участника в общий чат' },
        { command: 'genremove', description: 'Убрать участника из общего чата' },
        { command: 'genactive', description: 'Сделать участника активным' },
        { command: 'genpassive', description: 'Сделать участника пассивным' },
        { command: 'genblind', description: 'Не видит игрока (только сценарий)' },
        { command: 'gensee', description: 'Вернуть видимость игрока' },
        { command: 'genstatus', description: 'Цикл статусов: активный/пассивный/слепой' },
        { command: 'genstep', description: 'Следующее событие по сценарию' },
        { command: 'story', description: 'Продвинуть сюжет / следующее событие' },
        { command: 'side', description: 'Отдельный мини-диалог: /side Имя1, Имя2' },
        { command: 'sideend', description: 'Выйти из мини-диалога' },
        { command: 'sidesay', description: 'Реплика участника мини-диалога' },
        { command: 'genauto', description: 'Авто-симуляция событий on/off' },
        { command: 'move', description: 'Переместить персонажа: /move Имя → Локация' },
        { command: 'locs', description: 'Кто в какой локации' },
        { command: 'sms', description: 'Личное сообщение тому, кто не рядом' },
        { command: 'background', description: 'Фоновые персонажи общего чата' },
        { command: 'create', description: 'Создать персонажа из фонового состава' },
        { command: 'gensay', description: 'Дать ход конкретному персонажу: /gensay Имя' },
        { command: 'genscenario', description: 'Сценарий/задача для общего чата' },
        { command: 'games', description: 'Лор игр и фетишей: выбрать игру/фетиш для сценария' },
        { command: 'scenario', description: 'Сценарный режим: сценарий → участники → ход' },
        { command: 'scennext', description: 'Далее: ход сцены + ответ следующего участника (можно /scennext Имя)' },
        { command: 'as', description: 'Написать от имени участника: /as Имя текст' },
        { command: 'scenwho', description: 'Сделать участника следующим ответившим: /scenwho Имя' },
        { command: 'scenstatus', description: 'Кто в активном чате сценария' },
        { command: 'scensummary', description: 'Сводка «что происходит вокруг»' },
        { command: 'scenmulti', description: 'Все активные отвечают по очереди' },
        { command: 'city', description: 'Вернуться к «Городу»' },
        { command: 'proactive', description: 'Ход персонажа сейчас' },
        { command: 'auto', description: 'Автозаход раз в 5 мин on/off' },
        { command: 'who', description: 'Кто на связи' },
        { command: 'image', description: 'Сгенерировать фото в чат' },
        { command: 'photo', description: 'Сгенерировать фото в чат' },
        { command: 'photoprompt', description: 'Составить промт фото по контексту' },
        { command: 'prompt', description: 'Промт последнего ответа' },
        { command: 'del', description: 'Удалить последние сообщения' },
        { command: 'new', description: 'Новый диалог с пустой памятью' },
        { command: 'lore', description: 'Лор чата: показать / добавить / clear' },
        { command: 'refreshchar', description: 'Подтянуть актуальную карточку перса' },
        { command: 'param', description: 'Редактировать параметры: /param Имя | похоть=8' },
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
