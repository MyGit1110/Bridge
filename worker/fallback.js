// Локальная симуляция «Города» в Worker: бот отвечает даже когда
// Perchance-мост не подключён. Как только мост выходит на /api/poll,
// ответы начинает генерировать персонаж на Perchance.
import world from '../world/world.json';
import { BASE_GENERATOR_URL, HELP_TEXT, normalizeCommand, commandArg, detectSection } from '../shared/sections.js';

const LOC_NAMES = world.locations.map(l => l.name);
const PEOPLE = world.people;
const EVENTS = world.events;
const pick = arr => arr[Math.floor(Math.random() * arr.length)];

function clock(hour, day) {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  const part = h < 6 ? 'ночь' : h < 12 ? 'утро' : h < 18 ? 'день' : 'вечер';
  return `День ${day}, ${String(h).padStart(2, '0')}:00 (${part})`;
}

function locInfo(name) {
  const l = world.locations.find(x => x.name.toLowerCase() === String(name).toLowerCase());
  return l ? l.info : '';
}

function findPerson(q) {
  const s = String(q || '').trim().toLowerCase();
  if (!s) return null;
  return PEOPLE.find(p => p.name.toLowerCase() === s)
    || PEOPLE.find(p => p.name.toLowerCase().includes(s))
    || null;
}

function findLocation(q) {
  const s = String(q || '').trim().toLowerCase();
  if (!s) return null;
  return LOC_NAMES.find(n => n.toLowerCase() === s)
    || LOC_NAMES.find(n => n.toLowerCase().includes(s))
    || null;
}

export function respondLocally(commandText, st) {
  const raw = String(commandText || '').trim();
  const cmd = normalizeCommand(raw);
  const arg = commandArg(raw);
  if (!st.openPlaces) st.openPlaces = [...LOC_NAMES];
  if (!st.knownPeople) st.knownPeople = [];
  if (!st.history) st.history = [];

  let text = '';
  let section = st.section || 'main';

  if (cmd === '/start' || cmd === '/help') {
    return { text: HELP_TEXT, section: 'main' };
  }
  if (cmd === '/menu') {
    return { text: `🏙️ <b>Город</b> · ${clock(st.hour, st.day)}\nВы здесь: <b>${st.place}</b>.\nВыберите раздел кнопками или введите команду.`, section: 'main' };
  }
  if (cmd === '/section') {
    section = detectSection(raw, '', 'main');
    return { text: `Раздел: <b>${SECTION_TITLE[section] || section}</b>`, section };
  }

  switch (cmd) {
    case '/map': {
      const closed = LOC_NAMES.filter(n => !st.openPlaces.some(o => o.toLowerCase() === n.toLowerCase()));
      text = `🗺️ <b>Карта города</b> · ${clock(st.hour, st.day)}\n📍 Вы: <b>${st.place}</b>\nЛокаций: ${LOC_NAMES.length}, закрыто: ${closed.length || 'нет'}.\nВыберите место кнопкой или /go &lt;место&gt;.`;
      section = 'map';
      break;
    }
    case '/go':
    case '/loc': {
      const loc = findLocation(arg) || pick(LOC_NAMES);
      st.place = loc;
      if (!st.openPlaces.some(o => o.toLowerCase() === loc.toLowerCase())) st.openPlaces.push(loc);
      const info = locInfo(loc);
      text = `🚶 Вы перешли в <b>${loc}</b>.\n${info || 'Знакомое место города.'}\n${clock(st.hour, st.day)}`;
      section = 'map';
      break;
    }
    case '/where':
      text = `📍 Вы в «<b>${st.place}</b>». ${clock(st.hour, st.day)}\n${locInfo(st.place)}`;
      section = 'map';
      break;
    case '/here': {
      const here = PEOPLE.filter(p => (p.meet || '').toLowerCase().includes(st.place.toLowerCase())).slice(0, 8).map(p => p.name);
      text = `👥 Рядом в «${st.place}»: ${here.length ? here.join(', ') : 'пока никого знакомого'}.\nКоманда /dialog &lt;имя&gt;, чтобы заговорить.`;
      section = 'map';
      break;
    }
    case '/open':
    case '/close': {
      const loc = findLocation(arg) || st.place;
      const isOpen = cmd === '/open';
      st.openPlaces = st.openPlaces.filter(o => o.toLowerCase() !== loc.toLowerCase());
      if (isOpen) st.openPlaces.push(loc);
      text = `${isOpen ? '🟢 Открыто' : '🔴 Закрыто'}: <b>${loc}</b>.`;
      section = 'map';
      break;
    }
    case '/time': {
      const a = arg.toLowerCase();
      if (/^day|день|сутк/.test(a)) st.day += 1;
      else if (/^(\+\d+|\d+)/.test(a)) {
        const n = Number(a.match(/^(\+\d+|\d+)/)[1]);
        if (a.startsWith('+')) st.hour += n;
        else st.hour = n;
      } else st.hour += 1;
      while (st.hour >= 24) { st.hour -= 24; st.day += 1; }
      text = `🕒 ${clock(st.hour, st.day)}\nГород живёт дальше: в «${st.place}» меняется освещение и поток людей.`;
      section = 'time';
      break;
    }
    case '/event': {
      let ev = arg && /^\d+$/.test(arg) ? EVENTS[Number(arg) - 1] : pick(EVENTS);
      if (!ev) ev = pick(EVENTS);
      text = `🎲 <b>Событие в афише: «${ev}»</b>\nМесто: ${st.place}. ${clock(st.hour, st.day)}\nЖители обсуждают это и собираются пойти. /story, чтобы развить сюжет.`;
      section = 'event';
      break;
    }
    case '/afisha':
      text = `🎲 <b>Афиша города</b> (${EVENTS.length}):\n` + EVENTS.map((e, i) => `${i + 1}. ${e}`).join('\n');
      section = 'event';
      break;
    case '/people':
      text = `👥 <b>Жители города</b> (${PEOPLE.length} в библиотеке).\nПримеры: ${PEOPLE.slice(0, 12).map(p => p.name).join(', ')}.\nКоманда /info &lt;имя&gt; или /newchar &lt;имя&gt;. Подключите мост для полного списка кнопками.`;
      section = 'people';
      break;
    case '/info': {
      const p = findPerson(arg);
      text = p ? `👤 <b>${p.name}</b>\nРоль: ${p.role || 'житель'}\nХарактер: ${p.trait || '—'}\nВстречи: ${p.meet || 'по городу'}\n/dialog ${p.name} — открыть диалог.` : `Не нашёл «${arg}» в библиотеке людей.`;
      section = 'people';
      break;
    }
    case '/newchar':
    case '/newchar2': {
      const p = findPerson(arg) || pick(PEOPLE);
      if (!st.knownPeople.some(n => n.toLowerCase() === p.name.toLowerCase())) st.knownPeople.push(p.name);
      text = `➕ В сцену вошёл <b>${p.name}</b> (${p.role || 'житель'}). Место: ${st.place}. /dialog ${p.name}`;
      section = 'people';
      break;
    }
    case '/dialog': {
      const names = arg.split(/[,;]|\s+и\s+/i).map(s => s.trim()).filter(Boolean).map(findPerson).filter(Boolean).map(p => p.name);
      const who = names.length ? names : [pick(PEOPLE).name];
      st.dialog = { participants: who, place: st.place };
      text = `💬 Диалог открыт в «${st.place}»: <b>${who.join(', ')}</b>.\nПишите реплики свободным текстом; /enddialog — завершить.`;
      section = 'dialog';
      break;
    }
    case '/join': {
      const p = findPerson(arg);
      if (!st.dialog) st.dialog = { participants: [], place: st.place };
      if (p && !st.dialog.participants.includes(p.name)) st.dialog.participants.push(p.name);
      text = `💬 ${p ? p.name : 'Новый участник'} присоединился к диалогу в «${st.dialog.place}».`;
      section = 'dialog';
      break;
    }
    case '/invite': {
      const loc = findLocation(arg) || st.place;
      st.place = loc;
      if (st.dialog) st.dialog.place = loc;
      text = `📍 Компания перешла в «<b>${loc}</b>».`;
      section = st.dialog ? 'dialog' : 'map';
      break;
    }
    case '/enddialog':
      text = st.dialog ? `🏁 Диалог с ${st.dialog.participants.join(', ') || 'участниками'} завершён. Отношения пересчитаны.` : 'Диалог сейчас не открыт.';
      st.dialog = null;
      section = 'main';
      break;
    case '/story':
    case '/scen':
      text = `📖 <b>Режиссёр сюжета</b>\n${st.place}, ${clock(st.hour, st.day)}. ${arg ? 'Направление: ' + arg + '. ' : ''}Город готовит новый поворот: кто-то меняет планы, и это звено потянет за собой остальных.\n/event — событие, /time +1 — перевести часы.`;
      section = 'story';
      break;
    case '/mem':
    case '/summary':
      text = `💾 <b>Память города</b>\nМесто: ${st.place} · ${clock(st.hour, st.day)}\nПерсон в scene: ${st.knownPeople.length} · ходов в логе: ${st.history.length}\n/start — меню, /savemem — сохранить.`;
      section = 'memory';
      break;
    case '/savemem':
      text = '💾 Состояние сцены сохранено в памяти сессии (полная JSON-память — в базовом генераторе по кнопке «память»).';
      section = 'memory';
      break;
    case '/lore':
      text = `📚 Лорбук города: ${LOC_NAMES.length} локаций, ${PEOPLE.length} персонажей, ${EVENTS.length} событий.\nБазовый генератор: ${BASE_GENERATOR_URL}`;
      section = 'memory';
      break;
    case '/catalog':
      text = `🌐 Каталог персонажей доступен в базовом генераторе: ${BASE_GENERATOR_URL}`;
      section = 'catalog';
      break;
    case '/model':
      text = '🤖 Модель отвечает через Perchance, когда подключён мост; без моста работает локальная симуляция.';
      section = 'model';
      break;
    case '/image':
    case '/face':
    case '/imagesex':
      text = `🖼️ Генерация изображений доступна в базовом генераторе: ${BASE_GENERATOR_URL}`;
      section = 'image';
      break;
    default: {
      section = detectSection(raw, '', st.section || 'main');
      const line = raw.slice(0, 160);
      st.hour += 1;
      if (st.hour >= 24) { st.hour -= 24; st.day += 1; }
      text = `🏙️ <b>${st.place}</b> · ${clock(st.hour, st.day)}\nГород услышал: «${line.replace(/[<>&]/g, '')}»\nПодключите Perchance-мост, чтобы «Город» отвечал живой речью и кнопками по ходу сюжета.`;
    }
  }
  return { text, section };
}

const SECTION_TITLE = {
  main: 'Главное меню', map: 'Карта', people: 'Люди', dialog: 'Диалог',
  event: 'События', time: 'Время', story: 'Сюжет', memory: 'Память',
  catalog: 'Каталог', model: 'Модель', image: 'Изображения',
};
