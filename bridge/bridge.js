// Perchance-мост «Город / Кира / София / 18 image generator» <-> Telegram Worker.
// Забирает очередь из Cloudflare Worker, выполняет команды «Города» точно по миру,
// воспроизводит карточки ai-character-chat (описание, reminder, initialMessages,
// customCode) и генерирует изображения через text-to-image-plugin.

import {
  BASE_GENERATOR_URL, SECTIONS,
  deriveButtons, detectSection, normalizeCommand, commandArg,
} from '../shared/sections.js';
import { createPointsEngine, parseParameterPhrases, STAT_FIELDS, POINTS_STATUS } from './points.js';

const LS_KEY = 'gorod-telegram-bridge-v1';
const NL = '\n';
const $ = id => document.getElementById(id);

let cfg = {
  workerUrl: '', bridgeToken: '', connected: false,
  worlds: {}, feed: [], lastChatId: 'local',
  dynamicCards: {}, createdCards: {}, charUrls: {}, charAliases: {},
};
try {
  const saved = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
  if (saved && typeof saved === 'object') cfg = { ...cfg, ...saved };
} catch (e) {}
// Старая карточка Софии содержала повтор примеров диалогов в reminder — сбрасываем кэш.
if (cfg.dynamicCards?.['София']?.shareUrl?.includes('39867e357b422ed2ecdb2476933147fe')) delete cfg.dynamicCards['София'];
if (cfg.charUrls?.['София']?.includes('39867e357b422ed2ecdb2476933147fe')) delete cfg.charUrls['София'];

let world = { locations: [], people: [], events: [] };
let backgroundCast = { global_reminder: '', characters: [] };
let encounterCast = { rule: '', characters: [] };
let pointsSystem = {};
let behaviorPrompt = '';
let behaviorGuide = '';
let parameterPhrases = {};
let relationsSeed = { characters: {} };
let charLocationsDefault = { default: 'Улица', locations: {} };
let styleBook = { note: '', styles: {}, explicit: {}, rules: [] };
let peopleLibEntries = [];
let gamesLore = { difficulty: [], fetishCodes: [], games: [], events: [], archetypes: [] };
const CREATED_REMINDER = 'Пиши коротко, до 3 предложений, без мета и воды. Следуй стилю общения, уровню симпатии и другим характеристикам.';
function encounterNames() {
  return (encounterCast.characters || []).map(c => String(c.name || '').toLowerCase());
}
const pointsEngine = createPointsEngine(() => ({ backgroundCast, encounterCast, pointsSystem, behaviorPrompt, behaviorGuide, parameterPhrases, relationsSeed, world }));
const {
  statsEnsure, resetPoints, getPoints, addPoints, getPair, ensureAcquaintance, seedRelations, setPair, getCrush, setCrush, resolveName, canonicalNames, pointsRoster,
  initializeCast, initCharStats, statsSummaryText,
  charSynopsis, pointsCompactLine, pointsSummaryText, relationsText, rulesText,
  recalcAfterMessage,
} = pointsEngine;
let lore = { locations: '', people: '', events: '' };
const characterCards = {};
let pollAbort = null;
let loopActive = false;
let generating = false;
let stateTimer = null;
const pendingJobs = [];

// Отладочный доступ к состоянию моста (для локальных тестов и ручного восстановления).
window.__bridgeCfg = cfg;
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
      section: 'main', place: canonLocation(charLocationsDefault.default || 'Улица'), hour: 14, day: 1,
      openPlaces: world.locations.map(l => l.name),
      knownPeople: [], dialog: null, lastEvent: '', lastPerson: '',
      messages: [], summary: '', lastResponse: '', charLore: {}, charSummaries: {},
      lore: [], charProactive: {}, customPeople: [],
      generalMessages: [], generalParticipants: ['Кира', 'София'], generalActive: ['Кира', 'София'], generalSpeakerIdx: 0, generalScenario: '',
      generalLocs: [], charLocations: {}, smsLog: {},
      generalBlind: [], generalEventLog: [], generalAuto: false, generalLastEventAt: 0,
      scenario: { text: '', participants: [], active: [], activeIdx: 0, stage: 'scenario', messages: [], beats: [], summary: '', summaries: [], sinceSummary: 0, page: 0, place: '' },
    };
  }
  const st = cfg.worlds[id];
  if (!st.openPlaces || !st.openPlaces.length) st.openPlaces = world.locations.map(l => l.name);
  if (!st.messages) st.messages = [];
  if (!st.charLore) st.charLore = {};
  if (!st.lore) st.lore = [];
  if (!st.charSummaries) st.charSummaries = {};
  // Миграция старых записей лора Киры в общий лор чата (как в ai-character-chat).
  if (!st._loreMigrated) {
    for (const [name, text] of Object.entries(st.charLore)) {
      if (text && String(text).trim()) st.lore.push({ text: String(text).trim(), ts: Date.now(), source: name });
    }
    st.charLore = {};
    st._loreMigrated = true;
  }
  if (!st.charProactive) st.charProactive = {};
  if (!st.customPeople) st.customPeople = [];
  if (!st.generalMessages) st.generalMessages = [];
  if (!Array.isArray(st.generalLocs)) st.generalLocs = [];
  if (!st.charLocations || typeof st.charLocations !== 'object') st.charLocations = {};
  if (!st.smsLog || typeof st.smsLog !== 'object') st.smsLog = {};
  // Отношения хранятся per-character в st.generalRelations; сидирование из relations.json делает initializeCast.
  generalNormalize(st);
  if (typeof st.generalSpeakerIdx !== 'number') st.generalSpeakerIdx = 0;
  if (!st.scenario || typeof st.scenario !== 'object') st.scenario = { text: '', participants: [], active: [], activeIdx: 0, stage: 'scenario', messages: [], beats: [], summary: '', summaries: [], sinceSummary: 0, page: 0, place: '' };
  if (!Array.isArray(st.scenario.participants)) st.scenario.participants = [];
  if (!Array.isArray(st.scenario.active)) st.scenario.active = [];
  if (!Array.isArray(st.scenario.beats)) st.scenario.beats = [];
  if (!Array.isArray(st.scenario.summaries)) st.scenario.summaries = [];
  if (!Array.isArray(st.scenario.messages)) st.scenario.messages = [];
  if (typeof st.scenario.activeIdx !== 'number') st.scenario.activeIdx = 0;
  if (typeof st.scenario.sinceSummary !== 'number') st.scenario.sinceSummary = 0;
  if (typeof st.scenario.page !== 'number') st.scenario.page = 0;
  initializeCast(st);
  return st;
}

// --- Общий чат: состав, активные / пассивные участники ---
const GENERAL_CMDS = new Set([
  '/general', '/group', '/общий',
  '/genadd', '/generaladd', '/добавить',
  '/genremove', '/gendel', '/убрать',
  '/genactive', '/genon', '/активен',
  '/genpassive', '/genoff', '/пассивен',
  '/genblind', '/gensight', '/невидит', '/скрытьигрока',
  '/gensee', '/видит', '/показатигрока',
  '/genstatus', '/статус',
  '/create', '/gencreate', '/создать', '/персонаж',
  '/background', '/bg', '/фон', '/cast',
  '/genscenario', '/genscen', '/общийсценарий', '/задача',
  '/genstep', '/gensim', '/genevent', '/gennext', '/событие', '/продвинуть', '/симуляция',
  '/genauto', '/автособытия',
  '/encounter', '/enc', '/встреча', '/генвстреча', '/encounters', '/встречи',
  '/points', '/баллы', '/очки', '/relations', '/симпатия', '/matrix', '/матрица',
  '/stats', '/таблица', '/статы', '/хар',
  '/move', '/переместить', '/локация', '/gochar',
  '/locs', '/локации', '/ктогде', '/wherechar',
  '/gensay', '/genreply', '/ответитьза', '/заперса', '/отимени', '/as', '/sayas', '/отперса', '/отлица', '/scenas', '/scenasay',
  '/edit', '/charcard', '/редактировать', '/карточка',
  '/param', '/params', '/параметры', '/стат', '/statsedit',
  '/charmem', '/memchar', '/памятьперса', '/память',
  '/summarize', '/summarychar', '/саммари', '/суммари', '/вью',
  '/alias', '/псевдоним', '/nick', '/nickname', '/aliases',
  '/lib', '/библиотека', '/peoplelib', '/персы',
  '/libadd', '/добавитьизбиблиотеки', '/libcreate',
  '/addchar', '/добавитьперса', '/importchar', '/персссылка',
  '/games', '/игры', '/game', '/фетиши', '/fetish',
]);
const AS_CHAR_CMDS = new Set(['/as', '/sayas', '/отперса', '/отлица', '/scenas', '/scenasay']);
// Достаём имя из начала аргумента (/as Кира текст, /scennext Кира, направление).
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
function generalNormalize(st) {
  if (!Array.isArray(st.generalParticipants) || !st.generalParticipants.length) st.generalParticipants = ['Кира', 'София'];
  const uniq = [];
  for (const n of st.generalParticipants) {
    const name = String(n || '').trim();
    if (name && !uniq.some(x => x.toLowerCase() === name.toLowerCase())) uniq.push(name);
  }
  st.generalParticipants = capParticipants(st, uniq);
  const valid = (Array.isArray(st.generalActive) ? st.generalActive : [])
    .map(n => st.generalParticipants.find(p => p.toLowerCase() === String(n).toLowerCase()))
    .filter(Boolean);
  st.generalActive = valid.length ? valid : st.generalParticipants.slice(0, Math.min(2, st.generalParticipants.length));
  st.generalBlind = (Array.isArray(st.generalBlind) ? st.generalBlind : [])
    .map(n => st.generalParticipants.find(p => p.toLowerCase() === String(n).toLowerCase()))
    .filter(Boolean);
  const blind = st.generalBlind.map(n => n.toLowerCase());
  if (st.generalActive.some(a => blind.includes(a.toLowerCase()))) {
    st.generalActive = st.generalActive.filter(a => !blind.includes(a.toLowerCase()));
    if (!st.generalActive.length) {
      const fallback = st.generalParticipants.find(p => !blind.includes(p.toLowerCase()));
      if (fallback) st.generalActive = [fallback];
    }
  }
  if (Object.keys(charLocationsDefault.locations || {}).length > 0) {
    const near = st.generalParticipants.filter(n => isNearby(st, n));
    st.generalActive = st.generalActive.filter(n => near.some(x => x.toLowerCase() === String(n).toLowerCase()));
    if (!st.generalActive.length && near.length) st.generalActive = [near[0]];
  }
  if (!Array.isArray(st.generalEventLog)) st.generalEventLog = [];
  return st;
}
function capParticipants(st, list) {
  if (list.length <= 8) return list;
  const keep = new Set((st.generalActive || []).map(n => String(n).toLowerCase()));
  const out = [];
  for (const n of list) {
    if (keep.has(String(n).toLowerCase()) || isNearby(st, n)) out.push(n);
  }
  for (const n of list) if (!out.some(x => x.toLowerCase() === String(n).toLowerCase())) out.push(n);
  return out.slice(0, 8);
}
function mapCommunicationStyle(hint) {
  const norm = s => String(s || '').toLowerCase().replace(/ё/g, 'е').trim();
  const q = norm(hint);
  const styles = styleBook.styles || {};
  if (!q) return null;
  const byNum = q.match(/\b(\d{1,2})\b/);
  if (byNum && styles[Number(byNum[1])]) return { n: Number(byNum[1]), ...styles[Number(byNum[1])] };
  for (const [n, s] of Object.entries(styles)) {
    if (norm(s.name) === q) return { n: Number(n), ...s };
  }
  const exp = Object.entries(styleBook.explicit || {}).find(([k]) => norm(k) === q);
  if (exp && styles[exp[1]]) return { n: exp[1], ...styles[exp[1]] };
  for (const [re, n] of (styleBook.rules || [])) {
    try { if (new RegExp(re, 'i').test(q) && styles[n]) return { n, ...styles[n] }; } catch (e) {}
  }
  for (const [n, s] of Object.entries(styles)) {
    if (q.includes(norm(s.name)) || norm(s.name).includes(q)) return { n: Number(n), ...s };
  }
  return null;
}
function generalActiveNames(st) { return generalNormalize(st).generalActive; }
function generalPassiveNames(st) {
  generalNormalize(st);
  return st.generalParticipants.filter(n => !st.generalActive.some(a => a.toLowerCase() === n.toLowerCase()));
}
function generalBlindNames(st) { return generalNormalize(st).generalBlind; }
// Сценарий может явно указать, что видно всем, а что только активным (находящимся с игроком):
// строки «Всем: ...», «Активным: ...» (или <ALL>/<ACTIVE>).
function parseScenarioVisibility(text) {
  const out = { all: [], active: [] };
  let bucket = null;
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim();
    if (/^(?:Локация|Место|Перемещения|Локации участников|Где кто)\s*:/i.test(line)) continue;
    const m = line.match(/^(?:👁\s*|🗣\s*)?(всем|все|all|активным|активные|активны|active)\s*:\s*([\s\S]*)$/i);
    if (m) {
      bucket = /^(всем|все|all)$/i.test(m[1]) ? 'all' : 'active';
      if (m[2].trim()) out[bucket].push(m[2].trim());
    } else if (bucket && line) {
      out[bucket].push(line);
    }
  }
  return { all: out.all.join(' ').slice(0, 1200), active: out.active.join(' ').slice(0, 1200) };
}
function scenarioVisibilityBlock(st, role = 'active') {
  const vis = parseScenarioVisibility(st.generalScenario);
  const parts = [];
  if (vis.all) parts.push(`<VISIBLE TO EVERYONE / сценарий лишь для всех>\n${vis.all}\n</VISIBLE TO EVERYONE>`);
  if (role === 'active' && vis.active) parts.push(`<VISIBLE ONLY TO ACTIVE (WITH PLAYER)>\n${vis.active}\n</VISIBLE ONLY TO ACTIVE>`);
  return parts.join('\n');
}
// Текст сценария с учётом прав видимости: строки «Активным:» видят только активные (с игроком).
function scenarioBody(st, role = 'active') {
  const lines = String(st.generalScenario || '').split('\n');
  let skipActive = false;
  const kept = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^(?:👁\s*|🗣\s*)?(всем|все|all|активным|активные|активны|active)\s*:\s*([\s\S]*)$/i);
    if (m) {
      const isActive = !/^(всем|все|all)$/i.test(m[1]);
      skipActive = isActive && role !== 'active';
      if (!skipActive && m[2].trim()) kept.push(m[2].trim());
      continue;
    }
    if (!skipActive) kept.push(line);
  }
  return kept.join(' ').slice(0, 2000);
}
function makeScenarioBrief(text) {
  const body = String(text || '')
    .replace(/^(?:Локация|Место|Перемещения|Локации участников|Где кто)\s*:.*$/gim, '')
    .replace(/^(?:👁\s*|🗣\s*)?(?:всем|все|all|активным|активные|активны|active)\s*:/gim, '')
    .replace(/\s+/g, ' ').trim();
  const m = body.match(/Кратко для персов\s*:\s*(.+)/i);
  const base = m ? m[1] : body.split(/(?<=[.!?])\s+/).filter(Boolean).slice(0, 2).join(' ');
  return String(base).slice(0, 360).trim();
}
function scenarioBriefFor(st, role = 'active') {
  const base = String(st?.generalScenarioBrief || '').trim() || makeScenarioBrief(scenarioBody(st, role));
  let brief = base.slice(0, 360);
  if (role === 'active') {
    const vis = parseScenarioVisibility(st?.generalScenario || '');
    if (vis.active && !brief.includes(vis.active.slice(0, 40))) {
      brief += ' Тайно (только активным): ' + vis.active.slice(0, 140);
    }
  }
  return brief.slice(0, 480).trim();
}
// Двухшаговый сценарий: шаг 1 — что видят все участники, шаг 2 — правила для ведущего.
function scenarioShortLine(text, max = 140) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length <= max ? s : s.slice(0, max).replace(/\s+\S*$/, '') + '…';
}
function scenarioRulesBlock(rules, max = 900) {
  const r = String(rules || '').trim();
  return r ? `<ПРАВИЛА СЦЕНАРИЯ (для ведущего)>\n${r.slice(0, max)}\n</ПРАВИЛА СЦЕНАРИЯ>` : '';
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
// Имена для сценария: не превращаем в участников фразы из правил, лора и сценария.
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
function generalCandidates(st, limit = 6) {
  const out = [];
  const pool = ['Кира', 'София', ...(st.customPeople || []).map(p => typeof p === 'string' ? p : p?.name),
    ...(st.knownPeople || []).filter(x => typeof x === 'string')];
  for (const n of pool) {
    if (!n || out.some(x => x.toLowerCase() === String(n).toLowerCase())) continue;
    if (!st.generalParticipants.some(p => p.toLowerCase() === String(n).toLowerCase())) out.push(String(n));
  }
  return out.slice(0, limit);
}
function generalButtonState(st) {
  generalNormalize(st);
  const created = st.generalParticipants.filter(n => cfg.createdCards?.[n]);
  const eventChars = (st.generalEventChars || []).filter(n =>
    st.generalParticipants.some(p => p.toLowerCase() === String(n).toLowerCase()));
  return {
    generalParticipants: st.generalParticipants,
    generalActive: st.generalActive,
    generalCandidates: generalCandidates(st),
    generalBlind: st.generalBlind,
    generalAuto: !!st.generalAuto,
    generalCreated: created,
    generalEventChars: eventChars,
    sideChat: st.sideChat ? {
      participants: st.sideChat.participants, place: st.sideChat.place,
      title: st.sideChat.title || '', count: (st.sideChat.messages || []).length,
    } : null,
  };
}
function createFromBackground(st, name) {
  const entry = findBackground(name);
  const realName = entry ? entry.name : String(name || '').trim().replace(/^@/, '');
  if (!realName) return null;
  generalNormalize(st);
  if (entry) {
    const card = backgroundCardFor(entry);
    saveCreatedCard(card);
  }
  if (!st.generalParticipants.some(p => p.toLowerCase() === realName.toLowerCase())) {
    st.generalParticipants.push(realName);
    if (st.generalParticipants.length > 8) st.generalParticipants = st.generalParticipants.slice(-8);
  }
  if (!st.generalActive.some(p => p.toLowerCase() === realName.toLowerCase())) st.generalActive.push(realName);
  setCharLocation(st, realName, st.place);
  initializeCast(st, [realName]);
  return { name: realName, entry };
}
function saveCreatedCard(card) {
  if (!card?.name) return;
  if (EXACT_CARD_FILES[card.name.trim().toLowerCase()] && !card.userEdited) return;
  const oldPrompt = String(card.imagePrompt || '');
  const fixed = ensureCardImagePrompt(card);
  if (fixed) {
    card.imagePrompt = fixed;
    if (!card.imagePromptPrefix || String(card.imagePromptPrefix).replace(/\.\s*$/, '') === oldPrompt.replace(/\.\s*$/, '')) {
      card.imagePromptPrefix = fixed.replace(/\.$/, '') + '. ';
    }
  }
  if (!cfg.createdCards || typeof cfg.createdCards !== 'object') cfg.createdCards = {};
  cfg.createdCards[card.name] = card;
  characterCards[card.name] = card;
  if (cfg.dynamicCards?.[card.name]) {
    cfg.dynamicCards[card.name] = { card, fetchedAt: Date.now(), shareUrl: card.shareUrl || '' };
  }
  save();
}

// --- Псевдонимы, библиотека персонажей, ручное редактирование карточек и памяти ---
if (!cfg.charAliases || typeof cfg.charAliases !== 'object') cfg.charAliases = {};
function canonicalAlias(raw) {
  return cfg.charAliases?.[String(raw || '').trim().toLowerCase()] || '';
}
function uniqueCharKey(st, base) {
  const clean = String(base || '').trim() || 'Новый персонаж';
  const taken = n => !!cfg.createdCards?.[n];
  if (!taken(clean)) return clean;
  for (let i = 2; i < 99; i++) {
    const cand = `${clean} (${i})`;
    if (!taken(cand)) return cand;
  }
  return `${clean} (${Date.now()})`;
}
function replaceNameInText(text, oldName, newName) {
  const re = charNameRe(oldName);
  const reAt = new RegExp('(?<![\\p{L}\\d_])@' + escapeRe(oldName) + '(?![\\p{L}\\d_])', 'giu');
  return String(text || '').replace(reAt, '@' + newName).replace(re, newName);
}
function renameCharacterKey(st, oldName, newName) {
  const from = String(oldName || '').trim();
  const to = String(newName || '').trim();
  if (!from || !to) return { ok: false, text: 'Укажите текущее имя и новый псевдоним: /alias Имя → Псевдоним' };
  if (to.length < 2 || to.length > 60 || /[|]/.test(to) || to.startsWith('/')) {
    return { ok: false, text: 'Псевдоним должен быть от 2 до 60 символов, без «|» и без начинающегося «/».' };
  }
  if (from.toLowerCase() === to.toLowerCase()) return { ok: false, text: 'Псевдоним совпадает с текущим именем.' };
  const clash = Object.keys(cfg.createdCards || {}).find(n => n.toLowerCase() === to.toLowerCase())
    || (st?.generalParticipants || []).find(n => n.toLowerCase() === to.toLowerCase());
  if (clash) return { ok: false, text: `Имя «${to}» уже занято. Выберите другой псевдоним или сначала уберите дубль (/genremove).` };
  const reassign = (map, fromKey, toKey) => {
    if (!map || typeof map !== 'object') return;
    const keys = Object.keys(map).filter(k => k.toLowerCase() === fromKey.toLowerCase());
    for (const k of keys) { map[toKey] = map[k]; delete map[k]; }
  };
  reassign(cfg.createdCards, from, to);
  reassign(cfg.dynamicCards, from, to);
  reassign(cfg.charUrls, from, to);
  reassign(characterCards, from, to);
  const eq = a => String(a || '').trim().toLowerCase() === from.toLowerCase();
  for (const w of Object.values(cfg.worlds || {})) {
    for (const field of ['generalParticipants', 'generalActive', 'generalBlind', 'generalEventChars', 'scenario']) {
      if (field === 'scenario') {
        if (Array.isArray(w.scenario?.participants)) w.scenario.participants = w.scenario.participants.map(n => eq(n) ? to : n);
        continue;
      }
      if (Array.isArray(w[field])) w[field] = w[field].map(n => eq(n) ? to : replaceNameInText(n, from, to));
    }
    reassign(w.charLocations, from, to);
    reassign(w.charMessages, from, to);
    reassign(w.charSummaries, from, to);
    reassign(w.charProactive, from, to);
    reassign(w.charLore, from, to);
    reassign(w.smsLog, from, to);
    if (eq(w.character)) w.character = to;
    w.lastResponse = replaceNameInText(w.lastResponse, from, to);
    w.generalScenario = replaceNameInText(w.generalScenario, from, to);
    w.lastEvent = replaceNameInText(w.lastEvent, from, to);
    w.summary = replaceNameInText(w.summary, from, to);
    if (Array.isArray(w.generalMessages)) w.generalMessages = w.generalMessages.map(l => replaceNameInText(l, from, to));
    if (Array.isArray(w.generalLocs)) w.generalLocs = w.generalLocs.map(l => replaceNameInText(l, from, to));
    if (Array.isArray(w.messages)) w.messages = w.messages.map(l => replaceNameInText(l, from, to));
    if (Array.isArray(w.lore)) w.lore = w.lore.map(e => ({ ...e, text: replaceNameInText(e.text, from, to), source: eq(e.source) ? to : e.source }));
    if (w.generalRelations) reassign(w.generalRelations, from, to);
    if (w.charStats) reassign(w.charStats, from, to);
  }
  if (Array.isArray(cfg.feed)) for (const item of cfg.feed) {
    item.tag = replaceNameInText(item.tag, from, to);
    item.text = replaceNameInText(item.text, from, to);
  }
  cfg.charAliases[from.toLowerCase()] = to;
  save();
  return { ok: true, text: `🏷 Псевдоним установлен: «${from}» → «${to}». Карточка, память, локации, участники и сообщения переименованы; старое имя тоже будет распознаваться.`, name: to };
}
function aliasesText() {
  const list = Object.entries(cfg.charAliases || {});
  return list.length
    ? '🏷 Псевдонимы:\n' + list.slice(-25).map(([a, b]) => `• ${a} → ${b}`).join('\n')
    : '🏷 Псевдонимов пока нет. Задайте: /alias Имя → Псевдоним ( например /alias Амина → Амина Котова).';
}
function parsePeopleLib(text) {
  const out = [];
  let entry = null, field = '';
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    const head = line.match(/^###\s+(.+)$/);
    if (head) {
      if (entry) out.push(entry);
      entry = { name: head[1].trim(), fields: {} };
      field = '';
      continue;
    }
    if (!entry) continue;
    const bold = line.match(/^[-*•]?\s*\*\*([^*:]{2,40}):\*\*\s*(.*)$/);
    const plain = !bold && line.match(/^[-*•]?\s*([А-Яа-яЁёA-Za-z][А-Яа-яЁёA-Za-z\s-]{2,30}):\s*(.*)$/);
    const m = bold || plain;
    if (m) {
      field = m[1].trim();
      entry.fields[field] = String(m[2] || '').trim();
    } else if (field && line && !/^#/.test(line) && !/^\|/.test(line)) {
      entry.fields[field] = [entry.fields[field], line].filter(Boolean).join(' ');
    }
  }
  if (entry) out.push(entry);
  return out;
}
function findLibEntry(raw) {
  const q = String(raw || '').trim().toLowerCase().replace(/ё/g, 'е');
  if (!q) return null;
  return peopleLibEntries.find(e => e.name.toLowerCase().replace(/ё/g, 'е') === q)
    || peopleLibEntries.find(e => e.name.toLowerCase().replace(/ё/g, 'е').includes(q))
    || null;
}
function peopleLibListText(query = '') {
  if (!peopleLibEntries.length) return '📚 Библиотека персонажей не загружена.';
  const q = String(query || '').trim().toLowerCase().replace(/ё/g, 'е');
  const matches = q
    ? peopleLibEntries.filter(e => (e.name + ' ' + Object.values(e.fields).join(' ')).toLowerCase().replace(/ё/g, 'е').includes(q))
    : peopleLibEntries;
  const lines = [`📚 Библиотека «Города» (${peopleLibEntries.length} перс., найдено ${matches.length}):`];
  for (const e of matches.slice(0, 25)) {
    lines.push(`• ${e.name}${e.fields['Роль'] ? ' — ' + e.fields['Роль'].slice(0, 60) : ''}`);
  }
  if (matches.length > 25) lines.push(`… и ещё ${matches.length - 25}. Уточните запрос: /lib <имя или роль>`);
  lines.push('', '/lib <запрос> — поиск; /libadd <Имя> — создать персонажа из библиотеки (полная карточка + параметры + кнопка).');
  return lines.join('\n');
}
function peopleLibBio(entry) {
  const f = entry.fields || {};
  const age = String(f['Роль'] || '').match(/(\d{1,2})\s*лет/i)?.[1];
  return [
    `Имя: ${entry.name}`,
    `Возраст: 18 (взрослый персонаж, не школьник${age ? `; в исходном описании «${age} лет»` : ''})`,
    f['Роль'] ? `Роль: ${String(f['Роль']).replace(/\b10 класс\b|\b11 класс\b|\b16 лет\b|\b17 лет\b/gi, 'взрослый, 18 лет')}` : '',
    f['Описание'] ? `Био: ${f['Описание']}` : '',
    f['Характер'] ? `Характер: ${f['Характер']}` : '',
    f['Обычный типаж'] || f['Секс-типаж'] ? `Типаж: ${f['Секс-типаж'] || f['Обычный типаж']}` : '',
    f['Фетиши'] ? `Фетиши: ${f['Фетиши']}` : '',
    f['Отношения'] ? `Отношения: ${f['Отношения']}` : '',
    f['Встречи'] ? `Встречи: ${f['Встречи']}` : '',
    f['Портрет'] ? `Промт изображения: ${String(f['Портрет']).replace(/^\*+|\*+$/g, '').trim().slice(0, 700)}` : '',
  ].filter(Boolean).join('\n');
}
const EDIT_FIELD_LABELS = {
  'имя': 'name', 'name': 'name',
  'возраст': 'Возраст', 'age': 'Возраст',
  'роль': 'Роль', 'role': 'Роль',
  'типаж': 'Типаж', 'type': 'Типаж',
  'внешность': 'Внешность', 'appearance': 'Внешность',
  'био': 'Био', 'описание': 'Био', 'bio': 'Био', 'description': 'Био',
  'характер': 'Характер', 'personality': 'Характер',
  'фетиши': 'Фетиши', 'fetishes': 'Фетиши',
  'стиль речи': 'Стиль речи', 'speech': 'Стиль речи',
  'стиль общения': 'Стиль общения', 'communication': 'Стиль общения', 'style': 'Стиль общения',
  'примеры речи': 'Примеры речи', 'пример': 'Примеры речи', 'examples': 'Примеры речи',
  'цели': 'Цели', 'goals': 'Цели',
  'сценарии': 'Сценарии', 'scenarios': 'Сценарии',
  'отношения': 'Отношения', 'relations': 'Отношения',
  'промт изображения': 'Промт изображения', 'промт': 'Промт изображения', 'imageprompt': 'Промт изображения',
  'ремайндер': 'reminder', 'reminder': 'reminder',
  'локация': 'location', 'location': 'location',
};
function createdCardView(card) {
  const lines = [`🪪 Карточка «${card.name}» (ручное редактирование):`];
  for (const line of String(card.description || '').split('\n')) {
    if (/^ТАБЛИЦА ПАРАМЕТРОВ/i.test(line)) break;
    if (line.trim()) lines.push('• ' + line.trim());
  }
  lines.push(`• Ремайндер: ${card.reminderMessage || '—'}`);
  if (card.imagePrompt) lines.push(`• Промт изображения: ${String(card.imagePrompt).slice(0, 160)}`);
  lines.push('',
    'Параметры: /param Имя | похоть=8 | карма=3 | очки=100 | симпатия=50 | краш=9 | статус=6 | кому=Игрок (или /param Имя ↔ Другой | симпатия=80).',
    'Изменить поле: /edit Имя | Поле: новое значение (можно несколько через «;»).',
    'Поля: Возраст, Роль, Типаж, Внешность, Био, Характер, Фетиши, Стиль речи, Стиль общения, Примеры речи, Цели, Сценарии, Отношения, Промт изображения, Ремайндер, Локация, Имя.',
    'Память: /charmem Имя — посмотреть, /charmem Имя | текст — дописать, /charmem Имя | clear — очистить.',
    'Суммаризация по системе Киры: /summarize Имя. Псевдоним: /alias Имя → Псевдоним.');
  return lines.join('\n');
}
function applyCardField(st, card, rawLabel, value) {
  const key = String(rawLabel || '').trim().toLowerCase().replace(/:$/, '');
  const mapped = EDIT_FIELD_LABELS[key];
  if (!mapped) return `неизвестное поле «${rawLabel}»`;
  const val = String(value || '').trim();
  if (!val) return `пустое значение для «${rawLabel}»`;
  if (mapped === 'name') {
    const res = renameCharacterKey(st, card.name, val);
    return res.ok ? `имя → ${res.name}` : res.text;
  }
  if (mapped === 'location') {
    const loc = setCharLocation(st, card.name, val);
    return loc ? `локация → ${loc}` : 'не удалось распознать локацию';
  }
  if (mapped === 'reminder') {
    card.reminderMessage = val;
    saveCreatedCard(card);
    return 'ремайндер обновлён';
  }
  if (mapped === 'Промт изображения') {
    card.imagePrompt = val;
    card.imagePromptPrefix = val.replace(/\.$/, '') + '. ';
    const bioIdx = String(card.description || '').indexOf('Промт изображения:');
    if (bioIdx >= 0) {
      card.description = String(card.description).replace(/Промт изображения:[^\n]*/, `Промт изображения: ${val}`);
    } else {
      card.description = [String(card.description || '').trim(), `Промт изображения: ${val}`].filter(Boolean).join('\n');
    }
    if (card.bio !== undefined) card.bio = String(card.bio).replace(/Промт изображения:[^\n]*/, `Промт изображения: ${val}`);
    saveCreatedCard(card);
    return 'промт изображения обновлён (в био и в префиксе фото)';
  }
  const re = new RegExp('^' + escapeRe(mapped) + ':[^\\n]*', 'im');
  if (re.test(String(card.description || ''))) card.description = card.description.replace(re, `${mapped}: ${val}`);
  else card.description = [String(card.description || '').trim(), `${mapped}: ${val}`].filter(Boolean).join('\n');
  if (mapped === 'Стиль общения') {
    const style = mapCommunicationStyle(val);
    card.communicationStyle = style ? style.name : val;
    if (style) {
      card.description = card.description.replace(/Примеры речи:[^\n]*/, `Примеры речи: ${style.ex}`);
      if (!String(card.reminderMessage || '').includes(style.ex)) {
        card.reminderMessage = reminderWithBoundaries({ reminderMessage: `${CREATED_REMINDER} Пример реплики: ${style.ex}` }, card.name);
      }
    }
  }
  if (mapped === 'Примеры речи') {
    const sample = String(val).split('|')[0].replace(/^[«"\s]+/, '').trim();
    if (sample && String(card.reminderMessage || '').includes('Пример реплики:')) {
      card.reminderMessage = card.reminderMessage.replace(/Пример реплики:[^\n]*/, `Пример реплики: «${sample}»`);
    }
  }
  card.roleInstruction = card.description;
  saveCreatedCard(card);
  return `${mapped.toLowerCase()} обновлено`;
}
function editCreatedCharacter(st, arg) {
  const parts = String(arg || '').split('|');
  const rawName = String(parts.shift() || '').trim().replace(/^@/, '');
  const edit = parts.join('|').trim();
  if (!rawName) return 'Укажите персонажа: /edit Имя [| Поле: значение]';
  const name = resolveCharName(st, rawName);
  const card = cfg.createdCards?.[name];
  if (!card) return `«${name}» не найден среди созданных персонажей. Список: /stats или /who. Сначала создайте: /create Имя или /libadd Имя.`;
  if (!edit) return createdCardView(card);
  const notes = [];
  for (const chunk of edit.split(/\s*;\s*|\n+/).map(s => s.trim()).filter(Boolean)) {
    const m = chunk.match(/^([^:]{2,40}):\s*([\s\S]+)$/);
    if (!m) { notes.push(`не распознано «${chunk.slice(0, 50)}» (нужно «Поле: значение»)`); continue; }
    notes.push(applyCardField(st, card, m[1], m[2]));
    card.userEdited = true;
  }
  const current = cfg.createdCards?.[card.name] || card;
  return `✅ Карточка «${current.name}» обновлена: ${notes.join('; ')}\n\n` + createdCardView(current);
}
// --- Редактирование параметров (похоть, карма, симпатия, краш и т.п.) ---
const PARAM_RANGES = {
  mood: [0, 20], lust: [0, 10], openness: [0, 10], karma: [1, 10],
  indifference: [1, 10], desire: [0, 10], jealousy: [1, 5], initiative: [1, 5],
  points: [-100, 999], sympathy: [0, 100], status: [0, 7], crush: [1, 10],
};
const PARAM_ALIASES = {
  mood: 'mood', настроение: 'mood', '❤': 'mood',
  lust: 'lust', похоть: 'lust', '🔥': 'lust',
  openness: 'openness', раскрепощенность: 'openness', раскрепощённость: 'openness', '🗣': 'openness',
  karma: 'karma', карма: 'karma', '⚖': 'karma',
  indifference: 'indifference', похуй: 'indifference', '🥱': 'indifference',
  desire: 'desire', желание: 'desire', '💓': 'desire',
  jealousy: 'jealousy', ревность: 'jealousy', '💢': 'jealousy',
  initiative: 'initiative', инициатива: 'initiative', '🎯': 'initiative',
  points: 'points', очки: 'points', баллы: 'points', '🏆': 'points',
  sympathy: 'sympathy', симпатия: 'sympathy',
  status: 'status', статус: 'status',
  crush: 'crush', краш: 'crush', '💘': 'crush',
};
function paramKeyFrom(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (PARAM_ALIASES[s]) return PARAM_ALIASES[s];
  const cleaned = s.replace(/[^\p{L}\d🔥🗣⚖🥱💓💢🎯🏆💘❤]/gu, '');
  if (PARAM_ALIASES[cleaned]) return PARAM_ALIASES[cleaned];
  return Object.entries(PARAM_ALIASES).find(([k]) => k.length > 2 && cleaned.includes(k))?.[1] || '';
}
const clampParam = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v))));
function applyParamCommand(st, arg) {
  pointsEngine.statsEnsure(st);
  const parts = String(arg || '').trim().split(/\s*\|\s*/).map(s => s.trim()).filter(Boolean);
  if (!parts.length) return 'Формат: /param Имя | похоть=8 | карма=3 | очки=100 | симпатия=50 | краш=9 | статус=6 | кому=Игрок';
  const head = parts.shift();
  const pairSep = head.match(/\s*(?:↔|<->|&)\s*/i);
  const nameRaw = pairSep ? head.slice(0, pairSep.index).trim() : head.trim();
  const name = preferDisplayName(st, nameRaw);
  if (!name) return 'Укажите персонажа: /param Кира | похоть=8';
  let pairTarget = pairSep ? (preferDisplayName(st, head.slice(pairSep.index + pairSep[0].length).trim()) || 'Игрок') : 'Игрок';
  const notes = [];
  for (const chunk of parts) {
    const m = chunk.match(/^([^=]{1,80})=(.+)$/);
    if (!m) { notes.push(`не распознано «${chunk.slice(0, 40)}»`); continue; }
    const left = m[1].trim();
    if (/^(кому|с кем|target|other|партнёр|партнер)$/i.test(left)) {
      pairTarget = preferDisplayName(st, m[2].trim());
      continue;
    }
    const val = Number(m[2].trim());
    if (!Number.isFinite(val)) { notes.push(`не число «${chunk.slice(0, 40)}»`); continue; }
    const [rawKey, ...restTarget] = left.split(/[:→]/);
    const key = paramKeyFrom(rawKey);
    if (!key) { notes.push(`неизвестный параметр «${rawKey}»`); continue; }
    const [lo, hi] = PARAM_RANGES[key];
    const v = clampParam(val, lo, hi);
    if (key === 'sympathy' || key === 'status' || key === 'crush') {
      const target = restTarget.length ? preferDisplayName(st, restTarget.join(':')) : pairTarget;
      if (!target || target.toLowerCase() === name.toLowerCase()) { notes.push('нужно указать другого персонажа'); continue; }
      if (!pointsEngine.getPair(st, name, target)) pointsEngine.ensureAcquaintance(st, name, target, { status: 1, sympathy: 0, crush: 5 });
      if (key === 'crush') pointsEngine.setCrush(st, name, target, v);
      else pointsEngine.setPair(st, name, target, { [key]: v });
      notes.push(`${target}: ${key}=${v}`);
    } else if (key === 'points') {
      st.generalPoints[name.toLowerCase()] = v;
      notes.push(`очки=${v}`);
    } else {
      pointsEngine.initCharStats(st, name)[key] = v;
      notes.push(`${key}=${v}`);
    }
  }
  save();
  return notes.length
    ? `⚙️ «${name}» обновлён: ${notes.join('; ')}\n\n${pointsEngine.charSynopsis(st, name, { partner: 'Игрок' })}`
    : `Параметры «${name}»:\n${pointsEngine.charSynopsis(st, name, { partner: 'Игрок' })}`;
}
function charMemoryView(st, name) {
  const summaries = Array.isArray(st.charSummaries?.[name]) ? st.charSummaries[name] : [];
  const personal = Array.isArray(st.charMessages?.[name]) ? st.charMessages[name] : [];
  const nameRe = charNameRe(name, { stem: true });
  const loreLines = (st.lore || []).filter(e => nameRe.test(String(e.text || ''))).slice(-5).map(e => e.text);
  const general = (st.generalMessages || []).filter(l => nameRe.test(String(l))).slice(-8);
  return [
    `🧠 Память «${name}»`,
    `Суммарии/ручные записи (${summaries.length}):`,
    ...(summaries.length ? summaries.slice(-6).map(s => '• ' + s) : ['• пока нет']),
    `Личный диалог (${personal.length}):`,
    ...(personal.length ? personal.slice(-8).map(s => '• ' + String(s).slice(0, 220)) : ['• пока нет']),
    `Упоминания в лоре (${loreLines.length}):`,
    ...(loreLines.length ? loreLines.map(s => '• ' + String(s).slice(0, 220)) : ['• пока нет']),
    `Реплики в общем чате (последние ${general.length}):`,
    ...(general.length ? general.slice(-5).map(s => '• ' + String(s).slice(0, 220)) : ['• пока нет']),
    '',
    'Добавить: /charmem Имя | текст · Очистить: /charmem Имя | clear · Суммаризировать: /summarize Имя',
  ].join('\n');
}
function charmem(st, arg) {
  const parts = String(arg || '').split('|');
  const rawName = String(parts.shift() || '').trim().replace(/^@/, '');
  const edit = parts.join('|').trim();
  if (!rawName) return 'Укажите персонажа: /charmem Имя [| текст|clear]';
  const name = resolveCharName(st, rawName);
  const key = cfg.createdCards?.[name]?.name || name;
  if (!edit) return charMemoryView(st, key);
  if (!Array.isArray(st.charSummaries)) st.charSummaries = {};
  if (/^(clear|сброс|очистить)$/i.test(edit)) {
    st.charSummaries[key] = [];
    if (st.charMessages) st.charMessages[key] = [];
    if (st.charLore) st.charLore[key] = '';
    save();
    return `🧠 Память «${key}» очищена (суммарии, личная история и лор персонажа).`;
  }
  const entry = `[Ручная запись] ${edit.slice(0, 600)}`;
  st.charSummaries[key] = [...(st.charSummaries[key] || []), entry].slice(-8);
  save();
  return `🧠 В память «${key}» добавлено (записей: ${st.charSummaries[key].length}): ${entry}`;
}
async function summarizeCharacter(st, arg) {
  const full = String(arg || '').trim().replace(/^@/, '');
  const dateMatch = full.match(/\s+(\d{2}\.\d{2}\.\d{2,4})\s*$/);
  const rawName = (dateMatch ? full.slice(0, dateMatch.index) : full).trim();
  if (!rawName) return 'Укажите персонажа: /summarize Имя [дата]';
  const name = resolveCharName(st, rawName);
  const card = cfg.createdCards?.[name] || await getCharacter(name);
  const date = dateMatch?.[1] || new Date().toLocaleDateString('ru-RU');
  const personal = (st.charMessages?.[name] || []).slice(-40).map(String);
  const nameRe = charNameRe(name, { stem: true });
  const general = (st.generalMessages || []).filter(l => nameRe.test(String(l))).slice(-25).map(String);
  const lines = [...personal, ...general];
  if (!lines.length) return `⚠️ «${name}»: нет сообщений для суммаризации. Напишите реплику или добавьте память: /charmem ${name} | текст`;
  const res = await kiraView(st, card, lines.slice(), date);
  const summary = String(res.text || '').replace(/^✅ Запись в лор добавлена:\s*/i, '').trim();
  const memKey = card.name || name;
  if (summary && !/Не удалось создать суммаризацию/.test(summary)) {
    if (!Array.isArray(st.charSummaries)) st.charSummaries = {};
    st.charSummaries[memKey] = [...(st.charSummaries[memKey] || []), summary].slice(-6);
    if (Array.isArray(st.charMessages?.[memKey]) && personal.length) st.charMessages[memKey] = st.charMessages[memKey].slice(personal.length);
    save();
  }
  return `✅ Суммаризация «${memKey}» по системе Киры:\n${summary}\n\nЗапись добавлена только в личную память персонажа (${(st.charSummaries?.[memKey] || []).length}); общий лор и память других персов не затронуты.`
    + (personal.length ? ` Личная история очищена (сжато ${personal.length} реплик).` : '');
}
async function addCharacterFromUrl(st, raw) {
  const url = String(raw || '').trim().match(/https?:\/\/\S+/)?.[0] || '';
  if (!/^https?:\/\/\S+[?&](?:data|char)=/i.test(url)) {
    return 'Укажите share-ссылку ai-character-chat: /addchar https://perchance.org/ai-character-chat?data=Имя~...gz';
  }
  let card;
  try { card = await fetchCardFromShareUrl(url); }
  catch (e) { return `⚠️ Не удалось загрузить карточку по ссылке: ${e.message || e}`; }
  const orig = card.name || 'Новый персонаж';
  const key = uniqueCharKey(st, orig);
  card.name = key;
  card.originalName = orig;
  card.shareUrl = url;
  if (key !== orig && !cfg.createdCards?.[orig]) cfg.charAliases[orig.toLowerCase()] = key;
  cfg.charUrls[key] = url;
  st.mode = 'general';
  createFromBackground(st, key);
  saveCreatedCard(card);
  charLocation(st, key, st.place);
  initCharStats(st, key);
  ensureAcquaintance(st, 'Игрок', key);
  generalNormalize(st);
  save();
  const desc = String(card.description || '').replace(/\s+/g, ' ').trim();
  return [
    `✅ Персонаж по ссылке добавлен: ${key}${key !== orig ? ` (псевдоним для «${orig}»; /alias ${key} → новое имя)` : ''}`,
    `Описание: ${desc.slice(0, 260)}${desc.length > 260 ? '…' : ''}`,
    card.reminderMessage ? `Ремайндер: ${String(card.reminderMessage).slice(0, 180)}` : '',
    `Локация: ${charLocation(st, key)} (рядом с игроком). Кнопка «💬 ${key}» или /gensay ${key} — дать ход; /char ${key} — личный чат; /edit ${key} — редактировать; /charmem ${key} — память; /summarize ${key} — суммаризация.`,
    '', generalRosterText(st),
  ].filter(Boolean).join('\n');
}
function backgroundListText() {
  const list = backgroundCast.characters || [];
  if (!list.length) return 'Фоновый состав не загружен.';
  return `🎭 Фоновые персонажи (${list.length}) — участвуют в сцене и сюжете, но не говорят, пока не созданы командой /create Имя:\n`
    + list.map(c => `• ${c.name}${c.role ? ' — ' + c.role : ''}`).join('\n')
    + '\n\n/create Имя — создать из них полноценного персонажа для диалога; /background Имя — карточка.';
}
function backgroundCardText(name) {
  const c = findBackground(name);
  if (!c) return `Фоновый персонаж «${name}» не найден. /background — список.`;
  return [
    `🎭 ${c.name}${c.age ? ', ' + c.age : ''}`,
    c.role ? `Роль: ${c.role}` : '',
    c.bio || '',
    c.personality ? `Характер: ${c.personality}` : '',
    c.speech_style ? `Стиль речи: ${c.speech_style}` : '',
    c.goals?.length ? `Цели: ${c.goals.join('; ')}` : '',
    c.relationships ? `Отношения: ${c.relationships}` : '',
    c.locations && Object.keys(c.locations).length ? `Локации: ${Object.keys(c.locations).join(', ')}` : '',
    '', 'Чтобы начать диалог: /create ' + c.name,
  ].filter(Boolean).join('\n');
}
function generalRosterText(st) {
  generalNormalize(st);
  const active = st.generalActive, passive = generalPassiveNames(st);
  const blind = st.generalBlind;
  return [
    '👥 Общий чат · участники',
    `📍 Ты сейчас: ${st.place}. Реагируют только те, кто в этой же локации.`,
    `🗣 Активные (отвечают и знают общий контекст): ${active.join(', ')}`,
    passive.length
      ? `👀 Пассивные (присутствуют, молчат, знают только сказанное вслух): ${passive.join(', ')}`
      : '👀 Пассивных пока нет — добавьте ещё участника или нажмите «👀» у имени.',
    `🚪 Не рядом: ${st.generalParticipants.filter(n => !isNearby(st, n)).map(n => `${n} (${charLocation(st, n)})`).join(', ') || 'никого'}`,
    blind.length
      ? `🙈 Не видят игрока (молчат, видят только сообщения сценария и события): ${blind.join(', ')}`
      : '🙈 Не видят игрока: пока нет — /genblind Имя оставляет в промте только сценарий и события.',
    '',
    'Как писать: просто отправьте сообщение — отвечает активный участник по очереди; @Имя — обратиться лично (пассивный станет активным).',
    'Ход персонажа: /gensay Имя [текст] или кнопка «💬 Имя» — дать конкретному персонажу ответить прямо сейчас (в том числе созданному через /create).',
    'Сценарий: /genscenario <текст|auto|clear>. В тексте можно указать строки «Всем: ...» (видно всем, включая 🙈) и «Активным: ...» (только активным с игроком). Движение по сценарию: /genstep (или /gensim) — следующее событие; /genauto on|off [мин] — авто-симуляция.',
    'Команды: /genadd Имя — добавить, /genremove Имя — убрать, /genactive Имя / /genpassive Имя — сменить роль, /new — очистить историю, /char Имя — личный чат.',
    'Локации и связь: /move Имя → Локация (или /move Игрок → Локация) — переместить; /locs — кто где; /sms Имя <текст> — личное сообщение тому, кто не рядом (другие его не видят).',
    'Статусы: /genblind Имя — не видит реплик игрока, /gensee Имя — вернуть видимость, /genstatus Имя — цикл 🗣→👀→🙈.',
    'Персонажи: /lib [поиск] и /libadd Имя — библиотека «Города» (184 перса); /addchar <share-ссылка> — добавить по ссылке; /edit Имя | Поле: значение — ручная правка карточки; /charmem Имя [| текст|clear] — память; /summarize Имя — суммария по системе Киры; /alias Имя → Псевдоним (/aliases) — различать одинаковые имена.',
    'Встречи: постоянные персонажи и сюжеты из /encounters живут в сюжете сами и могут встретить любых участников (не обязательно игрока). /encounter [Имя] [кому] — вызвать встречу, /encounters — список.',
  ].join('\n');
}
function generalApplyCommand(st, cmd, arg) {
  generalNormalize(st);
  if (['/param', '/params', '/параметры', '/стат', '/statsedit'].includes(cmd)) {
    st.lastResponse = applyParamCommand(st, arg);
    return st.lastResponse;
  }
  if (['/move', '/переместить', '/локация', '/gochar'].includes(cmd)) {
    const raw = String(arg || '').trim();
    const m = raw.match(/^(.+?)\s*(?:→|->|=>|=|\s+в\s+)\s*(.+)$/i);
    if (!m) {
      st.lastResponse = `Формат: /move Имя → Локация (например, /move ${st.generalParticipants[0] || 'Кира'} → ${st.place}). Доступные локации: ${(world.locations || []).map(l => l.name).join(', ')}.`;
      return st.lastResponse;
    }
    const loc = setCharLocation(st, m[1], m[2]);
    if (!loc) { st.lastResponse = 'Не удалось распознать локацию.'; return st.lastResponse; }
    generalNormalize(st);
    const who = resolveCharName(st, m[1]);
    st.lastResponse = `📍 ${who} → ${loc}.${isNearby(st, who) ? ' Теперь рядом с тобой.' : ' Не рядом с тобой (' + st.place + ') — в чате не слышит, доступен /sms.'}`;
    return st.lastResponse;
  }
  if (['/locs', '/локации', '/кто где', '/ктогде', '/wherechar'].includes(cmd)) {
    const lines = [`📍 Ты: ${st.place}`];
    for (const n of [...new Set([...(st.generalParticipants || []), ...Object.keys(st.charLocations || {})])].slice(0, 24)) {
      if (/^(Игрок|Player|Егор)$/i.test(n)) continue;
      lines.push(`• ${n}: ${charLocation(st, n)}${isNearby(st, n) ? ' (рядом)' : ''}`);
    }
    st.lastResponse = lines.join('\n');
    return st.lastResponse;
  }
  const names = String(arg || '').trim().split(/[,;\n]|\s+и\s+/i)
    .map(s => s.replace(/^@/, '').trim()).filter(Boolean);
  if (['/points', '/баллы', '/очки'].includes(cmd)) {
    st.mode = 'general';
    const text = String(arg || '').trim();
    if (/^(clear|reset|сброс|обнулить)$/i.test(text)) {
      resetPoints(st);
      st.lastResponse = '🏆 Очки и таблица симпатии обнулены.';
      return st.lastResponse;
    }
    const pm = text.match(/^(.+?)\s*([+-]\d{1,3})$/);
    if (pm) {
      const name = resolveName(st, pm[1]);
      const ch = addPoints(st, name, Number(pm[2]), 'вручную');
      st.lastResponse = ch ? `🏆 ${ch.name}: ${ch.before} → ${ch.after} (${ch.delta > 0 ? '+' : ''}${ch.delta}).\n\n` + pointsSummaryText(st)
        : 'Не удалось изменить очки.';
      return st.lastResponse;
    }
    st.lastResponse = pointsSummaryText(st);
    return st.lastResponse;
  }
  if (['/relations', '/симпатия', '/matrix', '/матрица'].includes(cmd)) {
    st.mode = 'general';
    st.lastResponse = relationsText(st, String(arg || '').trim());
    return st.lastResponse;
  }
  if (['/stats', '/таблица', '/статы', '/хар'].includes(cmd)) {
    st.mode = 'general';
    st.lastResponse = statsSummaryText(st, String(arg || '').trim());
    return st.lastResponse;
  }
  if (['/background', '/bg', '/фон', '/cast'].includes(cmd)) {
    return arg.trim() ? backgroundCardText(arg.trim()) : backgroundListText();
  }
  if (['/encounters', '/встречи'].includes(cmd)) {
    return (encounterCast.characters || []).map(c => `✦ ${c.name} — ${c.role}. ${c.hook}`).join('\n\n')
      + '\n\nОни встречаются участникам любого сюжета сами, без вызова игрока: /encounter [Имя] [кому].';
  }
  if (['/encounter', '/enc', '/встреча', '/генвстреча'].includes(cmd)) {
    st.mode = 'general';
    let rest = String(arg || '').trim().replace(/^@/, '');
    let forced = '';
    const names = (encounterCast.characters || []).map(c => c.name).sort((a, b) => b.length - a.length);
    for (const n of names) {
      const esc = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
      const m = rest.match(new RegExp('(^|[\\s,;])' + esc + '(?=$|[\\s,;]|\\s+и\\s)', 'i'));
      if (m) {
        forced = n;
        rest = (rest.slice(0, m.index) + rest.slice(m.index + m[0].length)).trim();
        break;
      }
    }
    const targets = rest.split(/[\s,;]+|\s+и\s+/i).filter(Boolean)
      .map(t => st.generalParticipants.find(p => p.toLowerCase() === t.replace(/^@/, '').toLowerCase()) || t.replace(/^@/, ''));
    const ev = triggerEncounter(st, {
      forceName: forced,
      forceTarget: targets.join(' и '),
      announce: true,
    });
    initializeCast(st, (st.generalParticipants || []).slice(-2));
    st.lastResponse = (ev ? `✦ Встреча добавлена в сюжет.\n${ev}` : 'Не удалось подобрать персонажа для встречи.')
      + '\n\n' + generalRosterText(st);
    delete st.pendingEncounterNote;
    return st.lastResponse;
  }
  if (['/genscenario', '/genscen', '/общийсценарий', '/задача'].includes(cmd)) {
    st.mode = 'general';
    const text = String(arg || '').trim();
    if (/^(clear|сброс|убрать|off)$/i.test(text)) {
      st.generalScenario = '';
      st.generalScenarioRules = '';
      st.generalScenarioBrief = '';
      st.generalVisibility = { all: '', active: '' };
      st.lore = (st.lore || []).filter(e => e?.source !== 'Сценарий · задача');
      st.lastResponse = '📜 Сценарий общего чата очищен.\n\n' + generalRosterText(st);
    } else if (text) {
      const cleaned = String(text).split('\n').map(l => l.replace(/\/[\p{L}\d_]+/gu, '').trim()).filter(Boolean).join('\n');
      const two = parseScenarioTwoStep(cleaned);
      st.generalScenario = two.visible.slice(0, 2000);
      st.generalScenarioRules = two.rules.slice(0, 6000);
      st.generalScenarioBrief = makeScenarioBrief(st.generalScenario);
      st.generalVisibility = parseScenarioVisibility(st.generalScenario);
      setScenarioUserNotes(st, st.generalScenario, st.generalScenarioRules);
      st.generalMessages = [];
      st.generalLocs = [];
      syncEventScene(st, st.generalScenario);
      st.lastResponse = `📜 Сценарий общего чата задан:\n${scenarioShortLine(st.generalScenario, 400)}`
        + (st.generalScenarioRules ? `\n📜 Правила: ${scenarioShortLine(st.generalScenarioRules, 240)}` : '')
        + '\n\nОбщий чат готов. ' + generalRosterText(st);
    } else {
      st.lastResponse = (st.generalScenario ? `📜 Текущий сценарий общего чата:\n${st.generalScenario}\n\n` : '📜 Сценарий общего чата пока не задан.\n')
        + 'Задайте задачу: /genscenario <текст> или /genscenario auto (сгенерировать).\n\n' + generalRosterText(st);
    }
    return st.lastResponse;
  }
  if (['/create', '/gencreate', '/создать', '/персонаж'].includes(cmd)) {
    if (!names.length) return 'Укажите имя фонового персонажа: /create Катя Римова. Список — /background.';
    const created = [];
    for (const n of names) {
      const res = createFromBackground(st, n);
      if (res) created.push(res.name);
    }
    st.mode = 'general';
    st.lastResponse = created.length
      ? `✅ Создан${created.length > 1 ? 'ы' : ''} персонаж${created.length > 1 ? 'и' : ''}: ${created.join(', ')}. Теперь участвуют в общем чате и отвечают; /char Имя — личный чат.\n\n${generalRosterText(st)}`
      : `Не удалось создать персонажа. /background — список фоновых персонажей.`;
    return st.lastResponse;
  }
  const find = q => st.generalParticipants.find(p => p.toLowerCase() === q.toLowerCase())
    || allPeople(st).map(p => typeof p === 'string' ? p : p?.name)
      .find(p => p && p.toLowerCase() === q.toLowerCase());
  if (['/genblind', '/gensight', '/невидит', '/скрытьигрока', '/gensee', '/видит', '/показатигрока', '/genstatus', '/статус'].includes(cmd)) {
    st.mode = 'general';
    const isBlind = ['/genblind', '/gensight', '/невидит', '/скрытьигрока'].includes(cmd);
    const isSee = ['/gensee', '/видит', '/показатигрока'].includes(cmd);
    const isCycle = ['/genstatus', '/статус'].includes(cmd);
    if (!names.length) {
      st.lastResponse = 'Укажите имя участника: ' + (isSee ? '/gensee Имя' : isCycle ? '/genstatus Имя' : '/genblind Имя') + '\n\n' + generalRosterText(st);
      return st.lastResponse;
    }
    const notes = [];
    for (const n of names) {
      let real = st.generalParticipants.find(p => p.toLowerCase() === n.toLowerCase());
      if (!real) {
        const fromBg = findBackground(n) ? createFromBackground(st, n) : null;
        real = fromBg?.name || find(n);
        if (real && !st.generalParticipants.some(p => p.toLowerCase() === real.toLowerCase())) st.generalParticipants.push(real);
      }
      if (!real) { notes.push(`«${n}» не найден`); continue; }
      if (!st.generalBlind) st.generalBlind = [];
      const has = st.generalBlind.some(p => p.toLowerCase() === real.toLowerCase());
      if (isBlind) {
        if (!has) st.generalBlind.push(real);
        st.generalActive = st.generalActive.filter(p => p.toLowerCase() !== real.toLowerCase());
        notes.push(`🙈 ${real} не видит реплики игрока`);
      } else if (isSee) {
        st.generalBlind = st.generalBlind.filter(p => p.toLowerCase() !== real.toLowerCase());
        if (!st.generalActive.some(p => p.toLowerCase() === real.toLowerCase())) st.generalActive.push(real);
        notes.push(`👁 ${real} снова видит игрока и активен`);
      } else {
        if (has) {
          st.generalBlind = st.generalBlind.filter(p => p.toLowerCase() !== real.toLowerCase());
          if (!st.generalActive.some(p => p.toLowerCase() === real.toLowerCase())) st.generalActive.push(real);
          notes.push(`🗣 ${real}: видит игрока, активен`);
        } else if (st.generalActive.some(p => p.toLowerCase() === real.toLowerCase())) {
          st.generalActive = st.generalActive.filter(p => p.toLowerCase() !== real.toLowerCase());
          notes.push(`👀 ${real}: пассивный, видит сказанное вслух`);
        } else {
          st.generalBlind.push(real);
          notes.push(`🙈 ${real}: не видит реплики игрока`);
        }
      }
    }
    generalNormalize(st);
    st.lastResponse = notes.join('\n') + '\n\n' + generalRosterText(st);
    return st.lastResponse;
  }
  if (['/genauto', '/автособытия'].includes(cmd)) {
    st.mode = 'general';
    const sub = String(arg || '').trim();
    if (/^(off|0|выкл|нет)$/i.test(sub)) {
      st.generalAuto = false;
      st.lastResponse = '⏹ Авто-симуляция событий выключена.\n\n' + generalRosterText(st);
    } else if (/^(on|1|вкл|да)?$/i.test(sub) || /^\d+\s*(мин|m|минут)?$/i.test(sub)) {
      st.generalAuto = true;
      const mins = sub ? Math.max(5, Math.min(120, parseInt(sub, 10) || 15)) : 15;
      st.generalAutoMinutes = mins;
      st.generalLastEventAt = Date.now();
      st.lastResponse = `▶️ Авто-симуляция включена: событие раз в ${mins} мин (можно /genstep вручную).\n\n` + generalRosterText(st);
    } else {
      st.lastResponse = `/genauto on|off [минуты] — автоматически продвигать сценарий.\nСейчас: ${st.generalAuto ? 'вкл, раз в ' + (st.generalAutoMinutes || 15) + ' мин' : 'выкл'}.\n\n` + generalRosterText(st);
    }
    return st.lastResponse;
  }
  let notice = '';
  if (cmd === '/general' || cmd === '/group' || cmd === '/общий') {
    st.mode = 'general';
    if (names.length) {
      const list = [];
      for (const n of names.slice(0, 8)) {
        const real = String(find(n) || n);
        if (!list.some(x => x.toLowerCase() === real.toLowerCase())) list.push(real);
      }
      st.generalParticipants = list;
      st.generalActive = list.slice(0, Math.min(2, list.length));
      initializeCast(st, list);
      generalNormalize(st);
      st.generalSpeakerIdx = 0;
      notice = `Состав обновлён: ${list.join(', ')}.`;
    }
  } else if (['/genadd', '/generaladd', '/добавить'].includes(cmd)) {
    if (!names.length) return 'Укажите имя: /genadd Имя (или нажмите кнопку ➕).';
    const added = [];
    for (const n of names) {
      if (st.generalParticipants.length >= 8) break;
      const created = findBackground(n) ? createFromBackground(st, n) : null;
      const real = created?.name || String(find(n) || n);
      if (!st.generalParticipants.some(p => p.toLowerCase() === real.toLowerCase())) {
        st.generalParticipants.push(real);
        st.generalActive.push(real);
        added.push(real);
      }
    }
    initializeCast(st, added);
    generalNormalize(st);
    notice = added.length ? `➕ Добавлено (активные): ${added.join(', ')}.` : 'Этот участник уже в чате.';
  } else if (['/genremove', '/gendel', '/убрать'].includes(cmd)) {
    if (!names.length) return 'Укажите имя: /genremove Имя.';
    const removed = [];
    for (const n of names) {
      const real = st.generalParticipants.find(p => p.toLowerCase() === n.toLowerCase());
      if (!real) continue;
      if (st.generalParticipants.length <= 1) break;
      st.generalParticipants = st.generalParticipants.filter(p => p !== real);
      st.generalActive = st.generalActive.filter(p => p !== real);
      removed.push(real);
    }
    generalNormalize(st);
    notice = removed.length ? `➖ Убрано: ${removed.join(', ')}.` : 'Имя не найдено в участниках.';
  } else if (['/genactive', '/genon', '/активен'].includes(cmd)) {
    const moved = [];
    for (const n of names) {
      const real = st.generalParticipants.find(p => p.toLowerCase() === n.toLowerCase());
      if (real && !st.generalActive.some(a => a.toLowerCase() === real.toLowerCase())) {
        st.generalActive.push(real); moved.push(real);
      }
    }
    notice = moved.length ? `🗣 Активные: ${moved.join(', ')}.` : 'Все указанные уже активны.';
  } else if (['/genpassive', '/genoff', '/пассивен'].includes(cmd)) {
    const moved = [];
    for (const n of names) {
      const real = st.generalParticipants.find(p => p.toLowerCase() === n.toLowerCase());
      if (!real) continue;
      if (st.generalActive.length <= 1) break;
      if (st.generalActive.some(a => a.toLowerCase() === real.toLowerCase())) {
        st.generalActive = st.generalActive.filter(a => a.toLowerCase() !== real.toLowerCase());
        moved.push(real);
      }
    }
    notice = moved.length ? `👀 Пассивные: ${moved.join(', ')}.` : 'Нельзя сделать пассивным единственного активного участника.';
  }
  st.lastResponse = [notice, generalRosterText(st)].filter(Boolean).join('\n');
  return st.lastResponse;
}
function visibleGeneralHistory(history, speakerName, participants, hidePlayer = false, st = null) {
  const known = new Set(participants.map(n => n.toLowerCase()));
  const speakerLoc = st ? String(charLocation(st, speakerName) || '').toLowerCase() : '';
  return (history || []).filter((line, i) => {
    if (st && history[i] !== undefined) {
      const tag = String(generalLocAt(st, i) || '').toLowerCase();
      if (tag.startsWith('sms:')) {
        if (tag.slice(4) !== String(speakerName || '').toLowerCase()) return false;
      } else if (speakerLoc && tag && tag !== speakerLoc) return false;
    }
    if (hidePlayer && /^(?:\[\[?Игрок\]\]?|Игрок|Player)\s*:/i.test(String(line).trim())) return false;
    const m = String(line).match(/^(.+?):\s*([\s\S]*)$/);
    if (!m) return true;
    const body = m[2];
    const at = body.match(/@([A-Za-zА-Яа-яЁё][\wА-Яа-яЁё-]*)/);
    const direct = body.match(/^([A-Za-zА-Яа-яЁё][\wА-Яа-яЁё-]*)\s*[,:]/);
    const target = (at?.[1] || direct?.[1] || '').toLowerCase();
    if (!target || !known.has(target)) return true;
    return target === speakerName.toLowerCase();
  });
}
// Из общей ленты оставляем только реплики, которые касаются говорящего:
// его собственные, обращённые к нему / упоминающие его и общие реплики игрока.
// Служебные строки («Событие:», «Сценарий:») живут в блоках текущего контекста.
function relevantToSpeakerHistory(history, speakerName, participants, hidePlayer = false, st = null) {
  const visible = visibleGeneralHistory(history, speakerName, participants, hidePlayer, st);
  const name = String(speakerName || '').toLowerCase();
  const nameRe = name ? new RegExp(escapeRe(name), 'i') : null;
  return visible.filter(line => {
    const s = String(line).trim();
    if (/^(?:\[\[?(?:Событие|Сценарий|Система|Lore|Summary|Итог мини-диалога)\]\]?|Событие|Сценарий|Система|Lore|Summary|Итог мини-диалога|✦\s*Встреча)\s*:/i.test(s)) return false;
    const m = s.match(/^(?:\[\[(.+?)\]\]|(.+?)):\s*([\s\S]*)$/);
    if (!m) return true;
    const who = (m[1] || m[2] || '').trim();
    const body = m[3] || '';
    if (/^(?:Игрок|Player)$/i.test(who)) {
      if (!nameRe) return true;
      const target = body.match(/@([A-Za-zА-Яа-яЁё][\wА-Яа-яЁё-]*)/)?.[1]?.toLowerCase();
      return !target || nameRe.test(body);
    }
    if (who.toLowerCase() === name) return true;
    return !nameRe || nameRe.test(body);
  });
}

// История разделена по собеседнику: Город, Кира, София и генератор не смешивают память.
function getHistory(st, mode = 'city', character = '') {
  if (mode === 'general') {
    if (!st.generalMessages) st.generalMessages = [];
    return st.generalMessages;
  }
  if (mode === 'scenario') {
    if (!st.scenario) st.scenario = { text: '', participants: [], activeIdx: 0, stage: 'scenario', messages: [] };
    if (!Array.isArray(st.scenario.messages)) st.scenario.messages = [];
    return st.scenario.messages;
  }
  if (mode === 'character' || mode === 'image') {
    if (!st.charMessages) st.charMessages = {};
    const key = String(character || 'generic');
    if (!st.charMessages[key]) st.charMessages[key] = [];
    return st.charMessages[key];
  }
  if (!st.messages) st.messages = [];
  return st.messages;
}

function cleanGeneralHistory(messages) {
  const out = [];
  for (const line of messages || []) {
    const m = String(line).match(/^(Игрок|[^:]{2,60}):\s*([\s\S]*)$/);
    if (!m) continue;
    const clean = cleanMemoryText(m[2]);
    if (clean) out.push(`${m[1]}: ${clean}`);
  }
  return out.slice(-32);
}
function cleanScenarioHistory(messages) {
  return cleanGeneralHistory(messages);
}

// Полная очистка сценарной памяти: сценарий, правила, ходы, сводки, общая лента,
// лор, события и память персонажей — чтобы старый сценарий не протекал в новый.
function clearScenarioMemory(st) {
  st.scenario = { text: '', rules: '', userSetup: '', outline: [], participants: [], active: [], activeIdx: 0, stage: 'scenario', messages: [], dialogue: [], leading: '', beats: [], summary: '', summaries: [], sinceSummary: 0, page: 0, place: '', speaker: '' };
  st.generalScenario = '';
  st.generalScenarioRules = '';
  st.generalScenarioBrief = '';
  st.generalVisibility = null;
  st.generalMessages = [];
  st.generalLocs = [];
  st.generalEventLog = [];
  st.generalSceneSummary = '';
  st.generalSpeakerIdx = 0;
  st.generalBlind = [];
  st.generalAuto = false;
  st.generalLastEventAt = 0;
  st.gmLeading = '';
  st.gamesLoreSeeded = false;
  st.activeGame = '';
  st.activeFetish = '';
  st.sideChat = null;
  st.lore = [];
  st._loreMigrated = true;
  st.charLore = {};
  st.charSummaries = {};
  st.charMessages = {};
  st.messages = [];
  st.charLocations = {};
  st.pendingEncounterNote = '';
  st.smsLog = {};
  try { localStorage.removeItem('perchance_lore_entries'); } catch (e) {}
}

// Начало диалога: стираем старые сообщения из ленты и всю память персонажа/лора.
function resetDialogueMemory(st, { scope = 'all', who = '', chatId } = {}) {
  const chatKey = String(chatId ?? cfg.lastChatId);
  cfg.feed = cfg.feed.filter(e => String(e.chatId || cfg.lastChatId) !== chatKey);
  st.messages = [];
  st.charLore = {};
  if (scope === 'all') {
    st.lore = [];
    st._loreMigrated = true;
    st.gamesLoreSeeded = false;
    st.charMessages = {};
    st.charSummaries = {};
    st.charProactive = {};
    st.generalMessages = [];
    st.generalSpeakerIdx = 0;
    if (scope === 'all' || scope === 'general') st.sideChat = null;
    clearScenarioMemory(st);
  } else if (scope === 'general') {
    // Общий чат сбрасывается отдельно: личные диалоги персонажей не трогаем.
    st.generalMessages = [];
    st.generalSpeakerIdx = 0;
    st.sideChat = null;
  } else if (scope === 'scenario') {
    clearScenarioMemory(st);
  } else {
    for (const map of [st.charMessages, st.charSummaries, st.charProactive]) {
      if (map && who) delete map[who];
    }
    st.lore = [];
    st._loreMigrated = true;
    st.gamesLoreSeeded = false;
  }
  try { localStorage.removeItem('perchance_lore_entries'); } catch (e) {}
}

const CARD_TTL_MS = 10 * 60 * 1000;
const CARD_FETCH_TIMEOUT_MS = 9000;

const CARD_FILE_BY_NAME = {
  'кира': 'kira', 'софия': 'sofia', 'sophia': 'sophia-en',
  'тарквин': 'tarkvin', 'морвенна': 'morvenna', 'элария': 'elaria',
  'dungeon master': 'dungeon-master', 'the sex game sweat': 'sex-game-sweat',
  'neptune': 'neptune', 'succubus curse rpg': 'succubus-curse',
  'the ferma': 'ferma', 'morana': 'morana',
  '18 image generator': 'image-generator', '18 image generator 💋 🔥': 'image-generator',
  'image generator': 'image-generator', 'генератор': 'image-generator',
  'img': 'image-generator', 'image': 'image-generator',
};
const EXACT_CARD_FILES = {
  'кира': 'kira', 'софия': 'sofia', 'sophia': 'sophia-en',
  'тарквин': 'tarkvin', 'морвенна': 'morvenna', 'элария': 'elaria',
  'dungeon master': 'dungeon-master', 'the sex game sweat': 'sex-game-sweat',
  'neptune': 'neptune', 'succubus curse rpg': 'succubus-curse',
  'the ferma': 'ferma', 'morana': 'morana',
};
const EXACT_CARD_CACHE = {};
async function loadExactCard(file, name) {
  if (!EXACT_CARD_CACHE[file]) {
    const resp = await fetch(`src/characters/${file}.json`);
    if (!resp.ok) return null;
    EXACT_CARD_CACHE[file] = stripCardCensorship(await resp.json());
  }
  const card = { ...EXACT_CARD_CACHE[file], key: file };
  characterCards[name] = card;
  return card;
}
function cardFileForName(name) {
  const k = String(name || '').trim().toLowerCase();
  if (CARD_FILE_BY_NAME[k]) return CARD_FILE_BY_NAME[k];
  return /кира/i.test(k) ? 'kira' : /софи/i.test(k) ? 'sofia'
    : /тарквин/i.test(k) ? 'tarkvin' : /морвенна/i.test(k) ? 'morvenna'
    : /элария/i.test(k) ? 'elaria' : 'image-generator';
}
// Пробные ведущие (каточки из ai-character-chat) — только инструкция ведущему сцены/событий.
// Никаких параметров,ulfonic/списков участников и памяти персонажей они не получают.
const LEADING_CARDS = {
  'roleplayer': 'gm-roleplayer',
  'ведущий': 'gm-vedushchiy',
  'gm': 'gm-vedushchiy',
  'ведущая': 'gm-vedushchiy',
};
const LEADING_LIST = ['Roleplayer', 'Ведущий'];
const LEADING_CACHE = {};
async function getScenarioLeadingCard(raw) {
  const key = String(raw || '').trim().toLowerCase();
  const file = LEADING_CARDS[key];
  if (!file) return null;
  if (!LEADING_CACHE[file]) {
    const resp = await fetch(`src/characters/${file}.json`);
    if (!resp.ok) return null;
    LEADING_CACHE[file] = await resp.json();
  }
  return LEADING_CACHE[file];
}
async function applyLeadingSelection(st, raw) {
  const arg = String(raw || '').trim();
  const low = arg.toLowerCase();
  const current = scenarioState(st).leading || st.gmLeading || 'не выбран';
  if (!arg || ['list', '?', 'список', 'help'].includes(low)) {
    return { text: `🎭 Ведущий (пробные карточки без параметров и лишних полей):\n• /gm Roleplayer — «Roleplayer»: ровно 3 предложения, реплики/мысли/действия, реализм-ролеплей\n• /gm Ведущий — «Ведущий»: 8 номеров, таймер, сигналы Стоп/Жёлтый/Зелёный, расписание этапов\n• /gm clear — убрать ведущего\nТекущий: ${current}` };
  }
  if (['clear', 'off', 'none', 'нет', 'убрать', 'сброс'].includes(low)) {
    scenarioState(st).leading = '';
    st.gmLeading = '';
    return { text: '🎭 Ведущий отключён: ходы сцены снова пишет базовый режиссёр.' };
  }
  const card = await getScenarioLeadingCard(arg);
  if (!card) return { text: '❌ Нет пробной карточки ведущего с таким именем. Доступны: /gm Roleplayer, /gm Ведущий, /gm clear.' };
  scenarioState(st).leading = card.name;
  st.gmLeading = card.name;
  return { card, text: `🎭 Ведущий «${card.name}» включён: ${(card.roleInstruction || '').length} симв. инструкции, ${(card.reminderMessage || '').length} симв. ремайндера. Параметры, состав участников и память не менялись.` };
}
function findBackground(name) {
  const q = String(name || '').trim().toLowerCase();
  if (!q) return null;
  return (backgroundCast.characters || []).find(c =>
    c.name.toLowerCase() === q || c.name.toLowerCase() === q.replace(/^@/, '')) || null;
}
function backgroundCardFor(entry) {
  const name = entry.name;
  const parts = [
    entry.age ? `Возраст: ${entry.age}` : '',
    entry.role ? `Роль: ${entry.role}` : '',
    entry.bio || '',
    entry.personality ? `Характер: ${entry.personality}` : '',
    entry.sex_type ? `Тип: ${entry.sex_type}` : '',
    entry.speech_style ? `Стиль речи: ${entry.speech_style}` : '',
    entry.speech_examples?.length ? `Примеры речи: ${entry.speech_examples.slice(0, 3).join(' | ')}` : '',
    entry.goals?.length ? `Цели: ${entry.goals.join('; ')}` : '',
    entry.scenarios?.length ? `Сценарии: ${entry.scenarios.slice(0, 4).join('; ')}` : '',
    entry.relationships ? `Отношения: ${entry.relationships}` : '',
  ].filter(Boolean).join('\n');
  const reminder = [backgroundCast.global_reminder, entry.reminder].filter(Boolean).join('\n');
  return normalizeCard({
    name, description: parts, roleInstruction: parts, reminderMessage: reminder,
    imagePromptPrefix: entry.visual_prompt ? entry.visual_prompt + ' ' : '',
    quick: [['🖼️ Фото', '/image селфи']],
  }, name);
}
function backgroundBlock(st, limit = 7) {
  const list = backgroundCast.characters || [];
  if (!list.length) return '';
  const place = String(st?.place || '').toLowerCase();
  const recent = (st?.messages || []).slice(-3).join(' ').toLowerCase();
  const scored = list.map(c => {
    let score = 0;
    for (const [loc, w] of Object.entries(c.locations || {})) {
      if (place.includes(loc.toLowerCase()) || loc.toLowerCase().includes(place)) score += Number(w) || 0;
    }
    for (const key of c.name.split(/\s+/)) {
      if (key.length > 3 && recent.includes(key.toLowerCase())) score += 0.5;
    }
    return { c, score };
  }).sort((a, b) => b.score - a.score);
  const chosen = (scored.some(x => x.score > 0) ? scored.filter(x => x.score > 0) : scored).slice(0, limit);
  const lines = chosen.map(({ c }) => `- ${c.name}${c.age ? ', ' + c.age : ''}${c.role ? ' — ' + c.role : ''}: ${String(c.bio || '').replace(/\s+/g, ' ').slice(0, 140)}`);
  return [
    '<BACKGROUND CAST (фоновые персонажи участвуют в сцене и сюжете, но НЕ говорят и не отвечают на реплики, пока не созданы персонажем через /create Имя)>',
    ...lines,
    backgroundCast.global_reminder ? `GLOBAL REMINDER: ${backgroundCast.global_reminder.replace(/\s+/g, ' ').trim()}` : '',
    '</BACKGROUND CAST>',
  ].filter(Boolean).join('\n');
}
// Справочник из хранимых файлов: фоновые персонажи (имя, возраст, кто это, локация)
// и те, кто может появиться (встречи). Используется ТОЛЬКО при генерации сценария/событий,
// в промт обычного чата не попадает.
function characterLibraryBrief(st, { limit = 40 } = {}) {
  const bgLines = [];
  const seen = new Set();
  for (const c of (backgroundCast.characters || []).slice(0, limit)) {
    const n = String(c.name || '').trim();
    if (!n || seen.has(n.toLowerCase())) continue;
    seen.add(n.toLowerCase());
    bgLines.push(`- ${n}, ${c.age || '?'} лет, ${String(c.role || 'житель').replace(/\s+/g, ' ').slice(0, 60)}, локация: ${charLocationOf(st, n)}`);
  }
  const encLines = [];
  for (const c of (encounterCast.characters || [])) {
    const n = String(c.name || '').trim();
    if (!n) continue;
    const loc = charLocationOf(st, n) || (c.places || [])[0] || charLocationsDefault.default || st?.place || '';
    encLines.push(`- ${n}${c.age ? ', ' + c.age + ' лет' : ''}, ${String(c.role || 'персонаж').replace(/\s+/g, ' ').slice(0, 60)}, локация: ${loc}${c.places?.length ? ' (места: ' + c.places.slice(0, 3).join(', ') + ')' : ''}`);
  }
  if (!bgLines.length && !encLines.length) return '';
  return [
    '<БИБЛИОТЕКА ПЕРСОВ (из файлов; имя, возраст, кто это, локация)>',
    bgLines.length ? 'Фоновые:\n' + bgLines.join('\n') : '',
    encLines.length ? 'Могут появиться (встречи):\n' + encLines.join('\n') : '',
    `Локация игрока сейчас: ${st?.place || charLocationsDefault.default}.`,
    '</БИБЛИОТЕКА ПЕРСОВ>',
  ].filter(Boolean).join('\n');
}
// --- Привязка участников к локациям ---
function canonLocation(raw) {
  const q = String(raw || '').trim().toLowerCase();
  if (!q) return '';
  const names = (world.locations || []).map(l => String(l.name || ''));
  return names.find(n => n.toLowerCase() === q)
    || names.find(n => n.toLowerCase().includes(q) || q.includes(n.toLowerCase()))
    || String(raw).trim();
}
function resolveCharName(st, raw) {
  const rawQ = String(raw || '').trim().toLowerCase();
  if (!rawQ) return '';
  const all = [
    ...(st?.generalParticipants || []),
    ...(st?.scenario?.participants || []),
    ...Object.keys(st?.charLocations || {}),
    ...(backgroundCast.characters || []).map(c => c.name),
    ...(encounterCast.characters || []).map(c => c.name),
    ...(world.people || []).map(p => typeof p === 'string' ? p : p?.name),
    'Кира', 'София', 'Игрок',
  ];
  const exact = all.find(n => String(n || '').toLowerCase() === rawQ);
  if (exact) return exact;
  const alias = canonicalAlias(raw);
  if (alias) return alias;
  return all.find(n => String(n || '').toLowerCase().includes(rawQ))
    || String(raw).trim();
}
function charLocationOf(st, name) {
  const d = String(name || '').trim();
  if (!d) return st?.place || '';
  if (/^(Игрок|Player|Егор)$/i.test(d)) return st?.place || '';
  const map = st?.charLocations && typeof st.charLocations === 'object' ? st.charLocations : {};
  const found = Object.keys(map).find(k => k.toLowerCase() === d.toLowerCase());
  if (found) return st.charLocations[found];
  const loaded = Object.keys(charLocationsDefault.locations || {}).length > 0;
  const def = Object.entries(charLocationsDefault.locations || {}).find(([k]) => k.toLowerCase() === d.toLowerCase())?.[1];
  return def ? canonLocation(def) : (loaded ? canonLocation(charLocationsDefault.default || st.place) : (st.place || ''));
}
function charLocation(st, name) {
  const loc = charLocationOf(st, name);
  if (!st.charLocations || typeof st.charLocations !== 'object') st.charLocations = {};
  const d = String(name || '').trim();
  const found = Object.keys(st.charLocations).find(k => k.toLowerCase() === d.toLowerCase());
  if (!found && d && !/^(Игрок|Player|Егор)$/i.test(d)) st.charLocations[d] = loc;
  return loc;
}
function setCharLocation(st, name, raw) {
  const loc = canonLocation(raw);
  if (!loc) return '';
  const real = resolveCharName(st, name);
  if (/^(Игрок|Player|Егор)$/i.test(real)) st.place = loc;
  else st.charLocations[real] = loc;
  return loc;
}
function isNearby(st, name) {
  if (!st) return false;
  const a = String(charLocation(st, name) || '').toLowerCase();
  const b = String(st.place || '').toLowerCase();
  return !!a && a === b;
}
function nearbyNames(st, names = null) {
  const list = names || generalNormalize(st).generalParticipants;
  return (list || []).filter(n => isNearby(st, n));
}
function syncGeneralLocs(st) {
  if (!Array.isArray(st.generalLocs)) st.generalLocs = [];
  const n = (st.generalMessages || []).length;
  if (st.generalLocs.length > n) st.generalLocs.length = n;
  while (st.generalLocs.length < n) st.generalLocs.push(st.place);
}
function generalLocAt(st, i) {
  syncGeneralLocs(st);
  return st.generalLocs[i] || st.place;
}
function pushGeneralLine(st, line, loc = st.place) {
  if (!Array.isArray(st.generalMessages)) st.generalMessages = [];
  if (!Array.isArray(st.generalLocs)) st.generalLocs = [];
  st.generalMessages.push(line);
  st.generalLocs.push(loc);
}
function trimGeneralWithLocs(st, maxChars = 16000) {
  trimHistory(st.generalMessages, maxChars);
  syncGeneralLocs(st);
}
// Сценарий и события могут явно задавать локацию и перемещения:
// «Локация: Кафе» / «Место: ...» / «Перемещения: Амина Котова → Кафе; Игрок → Машина»
// или отдельные строки «Амина Котова → Кафе». Возвращает список фактических перемещений.
function parseAndApplyLocations(st, text) {
  const moved = [];
  let place = '';
  const lines = String(text || '').split('\n');
  const applyToken = (token, fallbackLoc) => {
    const parts = String(token || '').split(/\s*(?:→|->|=>|=)\s*|\s+(?:в|переш(?:ёл|ел)\s+в|отправил(?:ся|ась)\s+в|едет\s+в|направил(?:ся|ась)\s+в)\s+/i);
    if (parts.length < 2) return;
    const name = resolveCharName(st, parts[0]);
    const loc = canonLocation(parts.slice(1).join(' ').trim() || fallbackLoc);
    if (name && loc) {
      setCharLocation(st, name, loc);
      moved.push(`${name} → ${loc}`);
    }
  };
  for (const raw of lines) {
    const line = String(raw || '').trim();
    const direct = line.match(/^(?:Локация|Место|Где)\s*:\s*(.+)$/i);
    if (direct) { place = canonLocation(direct[1]); continue; }
    const moves = line.match(/^(?:Перемещения|Локации участников|Где кто)\s*:\s*(.+)$/i);
    if (moves) {
      for (const part of String(moves[1]).split(/[;,]/)) applyToken(part, place || st.place);
      continue;
    }
    if (/^(?:Игрок|Player|Егор|[\p{L}][\p{L}\s.-]{2,40})\s*(?:→|->|=>)/u.test(line)) applyToken(line, place || st.place);
  }
  if (place && place !== st.place) {
    st.place = place;
    moved.unshift(`Игрок → ${place}`);
  }
  return { place, moved };
}
// Событие/сценарий может просто назвать персонажа в тексте («входит София», «Кира хватает за руку»),
// не прописывая «Перемещения:». Тогда персонаж всё равно оказывается в месте события и может отвечать.
function knownCharacterNames(st) {
  const names = [
    ...(st?.generalParticipants || []),
    ...Object.keys(st?.charLocations || {}),
    ...Object.keys(cfg.createdCards || {}),
    ...Object.keys(cfg.dynamicCards || {}),
    ...(backgroundCast.characters || []).map(c => c.name),
    ...(encounterCast.characters || []).map(c => c.name),
    ...(world.people || []).map(p => typeof p === 'string' ? p : p?.name),
    'Кира', 'София',
  ];
  const out = [];
  const seen = new Set();
  for (const n of names) {
    const q = String(n || '').trim();
    if (!q || /^(Игрок|Player|Егор)$/i.test(q)) continue;
    const k = q.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(q);
  }
  return out.sort((a, b) => b.length - a.length);
}
function charStemOf(name) {
  const w = String(name || '').trim().split(/\s+/)[0] || '';
  return w.replace(/(?:а|я|о|е|й|ь|и|ы|у|ю)$/iu, '').toLowerCase();
}
function charNameRe(name, { stem = false } = {}) {
  const full = String(name || '').trim();
  const first = full.split(/\s+/)[0] || '';
  const variants = [escapeRe(full)];
  if (stem) {
    const s = charStemOf(full);
    if (s.length >= 3) variants.push(escapeRe(s) + '(?:а|я|о|е|у|ю|ы|и|й|ь|ой|ою|аю|ую|его|ого|ему|ому|ым|им|ом|ем|ах|ях|ам|ями|ами|ов|ев|ей|ие|ия|ией)?');
    else variants.push(escapeRe(first));
  }
  return new RegExp('(?<![\\p{L}\\d_])(?:' + variants.join('|') + ')(?![\\p{L}\\d_])', 'iu');
}
function parseCharacterMentions(st, text) {
  const src = String(text || '');
  if (!src) return [];
  const names = knownCharacterNames(st);
  const participants = (st?.generalParticipants || []).map(n => n.toLowerCase());
  const out = [];
  const add = name => { if (!out.some(x => x.toLowerCase() === name.toLowerCase())) out.push(name); };
  // Точные совпадения имён/фамилий — сначала.
  for (const name of names) {
    if (charNameRe(name).test(src)) add(name);
  }
  // Падежные формы («Кире», «Софию», «Амины») — по основе первого слова.
  for (const name of names) {
    if (out.some(x => x.toLowerCase() === name.toLowerCase())) continue;
    const stem = charStemOf(name);
    if (stem.length < 3) continue;
    // При совпадении основ (Кира / Кира Сомова) выбираем участника чата.
    const rivals = names.filter(n => charStemOf(n) === stem);
    if (rivals.length > 1) {
      const inChat = rivals.find(n => participants.includes(n.toLowerCase()))
        || st?.generalParticipants?.find(n => charStemOf(n) === stem);
      if (inChat && inChat.toLowerCase() !== name.toLowerCase()) continue;
    }
    if (charNameRe(name, { stem: true }).test(src)) add(name);
  }
  return out;
}
function syncEventScene(st, text, { place = '' } = {}) {
  if (!st) return { place: '', moved: [], names: [], added: [], focus: '' };
  const parsed = parseAndApplyLocations(st, text);
  const scenePlace = place || parsed.place || st.place;
  const explicit = new Set(parsed.moved.map(m => String(m).split(' → ')[0].trim().toLowerCase()));
  const mentioned = parseCharacterMentions(st, text);
  const blind = (st.generalBlind || []).map(n => String(n).toLowerCase());
  const lines = String(text || '').split('\n');
  const added = [];
  for (const name of mentioned) {
    const lineIdx = lines.findIndex(l => charNameRe(name, { stem: true }).test(l));
    const line = lines[lineIdx] ?? '';
    // Фоновая сводка вида «- Катя Римова, 18 лет, ..., локация: Школа»:
    // её собственная локация приоритетнее места события, в общий чат её не тянем.
    const inlineLoc = line.match(/(?:^|[,;\s(])локация\s*:\s*([^,;)\n]+)/i);
    if (inlineLoc) {
      const loc = canonLocation(inlineLoc[1]);
      if (loc) setCharLocation(st, name, loc);
      continue;
    }
    if (/^\s*[-*•]\s/.test(line) && /\d{1,2}\s*лет|класс/i.test(line)) continue;
    if (!explicit.has(name.toLowerCase())) setCharLocation(st, name, scenePlace);
    if (!st.generalParticipants.some(p => p.toLowerCase() === name.toLowerCase())) added.push(name);
  }
  // Существующие участники всегда сохраняются; новые добавляются только если есть место.
  st.generalParticipants = capParticipants(st, [...st.generalParticipants, ...added]);
  for (const name of mentioned) {
    if (!st.generalParticipants.some(p => p.toLowerCase() === name.toLowerCase())) continue;
    if (blind.includes(name.toLowerCase())) continue;
    if (!Array.isArray(st.generalActive)) st.generalActive = [];
    if (!st.generalActive.some(p => p.toLowerCase() === name.toLowerCase())) st.generalActive.push(name);
    initializeCast(st, [name]);
    ensureAcquaintance(st, 'Игрок', name);
  }
  const active = generalNormalize(st).generalActive;
  const present = mentioned.filter(n => isNearby(st, n) && !blind.includes(n.toLowerCase()));
  st.generalEventChars = present.slice(0, 4);
  const focus = present[0] || '';
  if (focus) st.generalSpeakerIdx = Math.max(0, active.findIndex(n => n.toLowerCase() === focus.toLowerCase()));
  return { place: parsed.place, moved: parsed.moved, names: mentioned, added: st.generalParticipants.filter(n => added.some(a => a.toLowerCase() === n.toLowerCase())), focus };
}
// --- Постоянные встречающиеся персонажи и сюжеты любого сюжета ---
function findEncounter(name) {
  const q = String(name || '').trim().toLowerCase();
  if (!q) return null;
  return (encounterCast.characters || []).find(c => c.name.toLowerCase() === q) || null;
}
function encounterBlock(st) {
  const list = encounterCast.characters || [];
  if (!list.length) return '';
  const roster = (st?.generalParticipants || st?.scenario?.participants || []).slice(0, 5).join(', ') || 'участники сцены';
  return [
    '<ENCOUNTERS / постоянные персонажи сюжета>',
    encounterCast.rule,
    ...list.map(c => `- ${c.name}${c.kind === 'scenario' ? ' [сюжет/сценарий]' : ''}${CARD_FILE_BY_NAME[c.name.toLowerCase()] ? ' [точная карточка]' : ''}`),
    `Участники сейчас: ${roster}. Встреча может случиться с одним или несколькими из них — не обязательно с игроком.`,
    '</ENCOUNTERS>',
  ].filter(Boolean).join('\n');
}
function encounterMentionBlock(st, eventLines, speakerName) {
  const text = (eventLines || []).join('\n');
  const names = [];
  for (const c of encounterCast.characters || []) {
    if (speakerName && c.name.toLowerCase() === speakerName.toLowerCase()) continue;
    if (names.some(n => n.toLowerCase() === c.name.toLowerCase())) continue;
    if (new RegExp(escapeRe(c.name), 'i').test(text)) names.push(c.name);
  }
  if (!names.length) return '';
  return '<ENCOUNTERS IN SCENE>\n' + names.slice(0, 2).map(n => {
    const c = (encounterCast.characters || []).find(x => x.name === n);
    return `- ${n}: ${String(c?.role || '').slice(0, 90)}${CARD_FILE_BY_NAME[n.toLowerCase()] ? ' [точная карточка]' : ''}`;
  }).join('\n') + '\n(Не пиши за них реплики; только упомяни появление.)' + '\n</ENCOUNTERS>';
}
function pickEncounterTargets(st, count = 1) {
  const pool = (st?.generalParticipants?.length ? st.generalParticipants : (st?.scenario?.participants || []))
    .filter(n => n && !encounterNames().includes(String(n).toLowerCase()));
  const nonPlayer = pool.filter(n => !/^(Игрок|Player|Егор)$/i.test(String(n)));
  const candidates = (nonPlayer.length ? nonPlayer : pool).slice();
  const out = [];
  while (out.length < count && candidates.length) out.push(candidates.splice(Math.floor(Math.random() * candidates.length), 1)[0]);
  return out.length ? out : ['кто-то из участников сцены'];
}
function registerEncounterEvent(st, text) {
  const clean = cleanMemoryText(String(text || '').replace(/^(Событие|✦ Встреча)\s*:\s*/i, ''));
  if (!clean || !st) return '';
  const sync = syncEventScene(st, clean);
  if (!Array.isArray(st.generalEventLog)) st.generalEventLog = [];
  st.generalEventLog.push(clean);
  st.generalEventLog = st.generalEventLog.slice(-12);
  st.lastEvent = clean;
  const placeMatch = clean.match(/^(?:Встреча\s*·|Событие\s*·)\s*([^:]{2,60}):/i);
  const loc = placeMatch ? canonLocation(placeMatch[1]) : (sync.place || st.place);
  if (!Array.isArray(st.messages)) st.messages = [];
  st.messages.push('✦ ' + clean);
  if (st.messages.length > 60) st.messages = st.messages.slice(-60);
  st.lastEncounterAt = Date.now();
  st.lastEncounterIdx = 0;
  st.pendingEncounterNote = '✦ ' + clean;
  return clean;
}
function triggerEncounter(st, { forceName = '', forceTarget = '', announce = false } = {}) {
  const cast = (encounterCast.characters || []).filter(c => !forceName || c.name.toLowerCase() === String(forceName).toLowerCase());
  if (!cast.length || !st) return '';
  const c = cast[Math.floor(Math.random() * cast.length)];
  const targets = String(forceTarget || '').trim() || pickEncounterTargets(st, Math.random() < 0.35 ? 2 : 1).join(' и ');
  const place = st.place || (c.places || [])[Math.floor(Math.random() * (c.places || []).length)] || 'город';
  const exactCard = !!CARD_FILE_BY_NAME[c.name.toLowerCase()];
  const ev = exactCard
    ? (c.kind === 'scenario'
      ? `Встреча · ${place}: в текущий сюжет вторгается «${c.name}». Затрагивает: ${targets}. ${c.name} приходит сам по ходу событий, не по вызову игрока; не пиши реплик ни за игрока, ни за ${targets}, веди это как поворот сцены.`
      : `Встреча · ${place}: нежданно пересекаются пути — ${c.name} и ${targets}. ${c.name} появляется по ходу сюжета, не по вызову игрока, и может вступить в разговор с кем-то из присутствующих или просто наблюдать.`)
    : (c.kind === 'scenario'
      ? `Встреча · ${place}: в текущий сюжет вторгается «${c.name}» (${c.role}) — ${c.hook}. Затрагивает: ${targets}. ${c.name} приходит сам по ходу событий, не по вызову игрока; не пиши реплик ни за игрока, ни за ${targets}, веди это как поворот сцены.`
      : `Встреча · ${place}: нежданно пересекаются пути — ${c.name} (${c.role}) и ${targets}. Внешность: ${c.look}. Поведение: ${c.hook}. ${c.name} появляется по ходу сюжета, не по вызову игрока, и может вступить в разговор с кем-то из присутствующих или просто наблюдать.`);
  const clean = registerEncounterEvent(st, ev);
  if (announce && Array.isArray(st.generalParticipants) && !st.generalParticipants.some(p => p.toLowerCase() === c.name.toLowerCase()) && st.generalParticipants.length < 8) {
    st.generalParticipants.push(c.name);
    setCharLocation(st, c.name, st.place);
    generalNormalize(st);
  }
  return clean;
}
function maybeEncounter(st, { chance = 0.03, cooldownMs = 90000, announce = false, mode = 'general' } = {}) {
  if (!st || !encounterCast.characters?.length) return '';
  const now = Date.now();
  if (now - (st.lastEncounterAt || 0) < cooldownMs) return '';
  const msgs = mode === 'scenario' ? (st.scenario?.messages || []) : (st.generalMessages || []);
  if (msgs.length && msgs.length - (st.lastEncounterIdx ?? -999) < 4 && now - (st.lastEncounterAt || 0) < 10 * 60 * 1000) return '';
  if (Math.random() >= chance) return '';
  return triggerEncounter(st, { announce });
}

function shareFileUrl(url) {
  const m = String(url || '').match(/[?&](?:data|char)=([^&#]+)/);
  if (!m) return null;
  let val;
  try { val = decodeURIComponent(m[1]); } catch (e) { val = m[1]; }
  const file = val.split('~').slice(-1)[0];
  return /^[a-zA-Z0-9_-]+\.gz$/.test(file) ? 'https://user.uploads.dev/file/' + file : null;
}
function trimRoleInstruction(text) {
  const t = String(text || '');
  if (t.length <= 12000) return t;
  // В карточках ai-character-chat после основного персона часто идут блоки
  // «Примеры:» / патч-ноуты — они раздувают промт и приведены к middle-out обрезке.
  const marker = t.search(/\n{2,}Примеры\s*:/);
  if (marker > 3000) return t.slice(0, marker).trim();
  const cut = t.slice(0, 10000).lastIndexOf('\n\n');
  return (cut > 3000 ? t.slice(0, cut) : t.slice(0, 10000)).trim();
}
function normalizeCard(raw, fallbackName = '') {
  const c = raw?.addCharacter || raw?.character || raw || {};
  const card = {
    name: String(c.name || fallbackName || 'Персонаж').slice(0, 100),
    roleInstruction: String(c.roleInstruction || ''),
    description: String(c.description || trimRoleInstruction(c.roleInstruction)),
    reminderMessage: String(c.reminderMessage || ''),
    initialMessages: Array.isArray(c.initialMessages) ? c.initialMessages : [],
    customCode: String(c.customCode || ''),
    shortcutButtons: Array.isArray(c.shortcutButtons) ? c.shortcutButtons : [],
    imagePromptPrefix: String(c.imagePromptPrefix || ''),
    imagePromptSuffix: String(c.imagePromptSuffix || ''),
    imagePromptTriggers: String(c.imagePromptTriggers || ''),
    imagePrompt: String(c.imagePrompt || ''),
    messageWrapperStyle: String(c.messageWrapperStyle || ''),
    generalWritingInstructions: String(c.generalWritingInstructions || '@roleplay1'),
    modelName: String(c.modelName || 'perchance-ai'),
    temperature: Number(c.temperature ?? 0.8),
    maxTokensPerMessage: Number(c.maxTokensPerMessage ?? 500),
    fitMessagesInContextMethod: String(c.fitMessagesInContextMethod || 'summarizeOld'),
    autoGenerateMemories: String(c.autoGenerateMemories || 'none'),
    stopSequences: Array.isArray(c.stopSequences) ? c.stopSequences : [],
    maxParagraphCountPerMessage: Number(c.maxParagraphCountPerMessage || 0),
    loreBookUrls: Array.isArray(c.loreBookUrls) ? c.loreBookUrls : [],
    character_book: c.character_book || c.characterBook || null,
    quick: Array.isArray(c.quick) ? c.quick : [],
    proactive: c.proactive || null,
    shareUrl: c.shareUrl || '',
    dynamic: true,
  };
  return stripCardCensorship(card);
}
// Убираем привнесённые в карточки цензурные/безопасностные приписки,
// даже если карточка подтянулась свежей из share-ссылки.
function stripCardCensorshipText(s) {
  return String(s || '')
    .replace(/^.*Как звучит в 18\+:.*\r?\n?/gm, '')
    .replace(/18\+ примеры стиля \(только взрослые, по согласию\):/g, '18+ примеры стиля:')
    .replace(/В 18\+ — только по согласию, с чёткими границами(?: и стоп-словом)?\./g, '')
    .replace(/В 18\+ — [^.\n]+\./g, '')
    .replace(/Границы близости по симпатии[^.]*\./g, '')
    .replace(/Все персонажи на изображении — взрослые \(18\+\)\./g, '')
    .replace(/Все персонажи 18\+\./g, '')
    .replace(/,\s*fully clothed,?\s*non-sexualized\.?/gi, '')
    .replace(/fully clothed,?\s*non-sexualized(?:\s+styling)?\.?/gi, '')
    .replace(/Respectful,\s*age-appropriate portrait/gi, 'Portrait')
    .replace(/\bage-appropriate\b/gi, '')
    .replace(/Modest (soft-pink)/g, '$1')
    .replace(/,?\s*(?:только\s+)?по согласию/gi, '')
    .replace(/ с чёткими границами и стоп-словом/g, '')
    .replace(/ с чёткими границами/g, '')
    .replace(/18\+\./g, '.');
}
function stripCardCensorship(card) {
  if (!card || typeof card !== 'object') return card;
  for (const k of Object.keys(card)) {
    if (typeof card[k] === 'string') card[k] = stripCardCensorshipText(card[k]);
  }
  if (Array.isArray(card.initialMessages)) {
    card.initialMessages = card.initialMessages.map(m => m && typeof m === 'object'
      ? { ...m, content: stripCardCensorshipText(m.content) } : m);
  }
  return card;
}
// Загружаем карточку напрямую из gz по share-ссылке ai-character-chat,
// чтобы подхватывать актуальные правки автора персонажа (не только локальный снимок).
async function fetchCardFromShareUrl(url) {
  const fileUrl = shareFileUrl(url);
  if (!fileUrl) throw new Error('Некорректная share-ссылка (нужен ?data=...gz)');
  const res = await apiFetch(fileUrl, { signal: AbortSignal.timeout(CARD_FETCH_TIMEOUT_MS) });
  if (!res.ok) throw new Error('Файл карточки недоступен (' + res.status + ')');
  let blob = await res.blob();
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  // gzip magic 1f 8b
  if (bytes[0] === 0x1f && bytes[1] === 0x8b && typeof DecompressionStream !== 'undefined') {
    const text = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    blob = new Blob([text]);
  }
  const data = JSON.parse(await blob.text());
  return normalizeCard(data);
}
function cacheDynamicCard(card, url = '') {
  if (EXACT_CARD_FILES[String(card.name || '').trim().toLowerCase()] && !card.userEdited) return card;
  const key = card.name;
  const entry = { card, fetchedAt: Date.now(), shareUrl: url || card.shareUrl || '' };
  cfg.dynamicCards[key] = entry;
  characterCards[key] = card;
  save();
  return card;
}
async function getCharacter(name, { force = false } = {}) {
  const key = String(name || 'Кира');
  const exactFile = EXACT_CARD_FILES[key.trim().toLowerCase()];
  if (exactFile && !force) {
    const userEdited = cfg.createdCards?.[key];
    if (!userEdited?.userEdited) {
      const exactCard = await loadExactCard(exactFile, key);
      if (exactCard) return exactCard;
    }
  }
  if (!force && cfg.createdCards?.[key]) {
    const card = stripCardCensorship({ ...cfg.createdCards[key] });
    characterCards[key] = card;
    return card;
  }
  const cached = cfg.dynamicCards[key];
  if (!force && cached && Date.now() - (cached.fetchedAt || 0) < CARD_TTL_MS) {
    const card = stripCardCensorship({ ...cached.card });
    characterCards[key] = card;
    return card;
  }
  const bg = findBackground(key);
  if (bg && !force) {
    const card = stripCardCensorship(backgroundCardFor(bg));
    characterCards[key] = card;
    return card;
  }
  const known = /^(кира|софия|18 image generator|18 image generator 💋 🔥|image generator|генератор|img|image)$/i.test(key)
    || encounterNames().includes(key.trim().toLowerCase());
  if (!characterCards[key]) {
    if (!known) {
      characterCards[key] = normalizeCard({
        name: key,
        description: `${key} — житель/участник сцены в городе. Говорит коротко и естественно на русском, в своей роли, не подражая другим персонажам.`,
        reminderMessage: backgroundCast.global_reminder || '',
      }, key);
    } else {
      const file = cardFileForName(key);
      const data = await (await fetch(`src/characters/${file}.json`)).json();
      data.key = file;
      characterCards[key] = stripCardCensorship(data);
    }
  }
  const local = stripCardCensorship(characterCards[key]);
  const url = cached?.shareUrl || cfg.charUrls[key] || local.shareUrl || '';
  if (url) {
    try {
      const fresh = await Promise.race([
        fetchCardFromShareUrl(url),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), CARD_FETCH_TIMEOUT_MS)),
      ]);
      fresh.key = local.key || cardFileForName(key);
      if (fresh.name === key) return cacheDynamicCard(fresh, url);
    } catch (e) {
      console.warn('Dynamic card refresh failed, using local snapshot:', key, e.message || e);
    }
  }
  return local;
}
async function refreshCharacter(name, shareUrl = '') {
  const key = String(name || 'Кира');
  const url = shareUrl || cfg.charUrls[key] || cfg.dynamicCards[key]?.shareUrl || (await getCharacter(key)).shareUrl;
  if (shareUrl) cfg.charUrls[key] = shareUrl;
  const fresh = await fetchCardFromShareUrl(url);
  fresh.key = cardFileForName(fresh.name);
  return cacheDynamicCard(fresh, url);
}
async function updateCharacterFromField(name, rawUrl) {
  const url = String(rawUrl || '').trim();
  if (url) cfg.charUrls[name] = url;
  try {
    const card = await refreshCharacter(name, url);
    addFeed({ kind: 'sys', tag: 'Карточка', text: `🔄 «${card.name}» подтянута из ${shareFileUrl(url || card.shareUrl) || 'gz'}: ${card.roleInstruction.length} симв. описания, ${card.reminderMessage.length} симв. ремайндера, ${card.initialMessages.length} initial, ${card.customCode.length} симв. кода.` });
    save();
    renderState();
    return card;
  } catch (e) {
    console.warn('Character refresh failed:', e);
    addFeed({ kind: 'sys', tag: 'Карточка', text: `🔄 Не удалось подтянуть «${name}»: ${e.message || 'ошибка'}. Проверьте share-ссылку (?data=...gz).` });
    return null;
  }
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
function allPeople(st) { return [...world.people, ...(st?.customPeople || [])]; }
function findPerson(q, st) {
  const s = String(q || '').trim().toLowerCase();
  if (!s) return null;
  const list = allPeople(st);
  return list.find(p => p.name.toLowerCase() === s)
    || list.find(p => p.name.toLowerCase().includes(s)) || null;
}
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
// /newchar [Имя | роль | характер] — создаёт нового жителя и вводит его в сцену.
function createPerson(st, arg) {
  const parts = String(arg || '').split(/\s*[|—]\s*/).map(s => s.trim()).filter(Boolean);
  const list = allPeople(st);
  const name = parts[0] || '';
  if (name) {
    const existing = list.find(p => p.name.toLowerCase() === name.toLowerCase());
    if (existing) return { person: existing, created: false };
  }
  const first = [...new Set(world.people.map(p => String(p.name || '').split(' ')[0]).filter(Boolean))];
  const last = [...new Set(world.people.map(p => String(p.name || '').split(' ').slice(1).join(' ')).filter(Boolean))];
  let fullName = name;
  if (!fullName) {
    for (let i = 0; i < 40; i++) {
      const candidate = `${pick(first)} ${pick(last)}`;
      if (!list.some(p => p.name.toLowerCase() === candidate.toLowerCase())) { fullName = candidate; break; }
    }
    fullName = fullName || `${pick(first)} ${pick(last)}`;
  }
  const adultRoles = world.people.map(p => p.role).filter(r => {
    const m = String(r || '').match(/(\d{2})\s*лет/);
    return !m || Number(m[1]) >= 18;
  });
  const role = parts[1] || pick(adultRoles.length ? adultRoles : world.people.map(p => p.role));
  const trait = parts[2] || pick(world.people.map(p => p.trait).filter(Boolean));
  const meetPlaces = [st.place, 'улица', 'кафе']
    .filter((v, i, a) => a.findIndex(x => String(x).toLowerCase() === String(v).toLowerCase()) === i);
  const person = {
    name: fullName, role, trait,
    meet: meetPlaces.map((p, i) => `${p} ${i === 0 ? 60 : 20}%`).join(', '),
  };
  if (!Array.isArray(st.customPeople)) st.customPeople = [];
  st.customPeople.push(person);
  if (st.customPeople.length > 60) st.customPeople = st.customPeople.slice(-60);
  return { person, created: true };
}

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
    case '/newchar2': {
      const made = createPerson(st, arg);
      ctx.person = made.person;
      ctx.createdPerson = made.created;
      st.lastPerson = made.person.name;
      if (!st.knownPeople.includes(made.person.name)) st.knownPeople.push(made.person.name);
      ctx.notes.push(`${made.created ? 'Создан новый персонаж' : 'Персонаж из библиотеки введён в сцену'}: ${made.person.name} (${made.person.role || 'житель'}, ${made.person.trait || '—'}), сейчас в «${st.place}»`);
      break;
    }
    case '/info': {
      ctx.person = findPerson(arg, st);
      if (ctx.person) {
        st.lastPerson = ctx.person.name;
        ctx.notes.push(`Персона: ${ctx.person.name} (${ctx.person.role || 'житель'}, ${ctx.person.trait || '—'})`);
      }
      break;
    }
    case '/dialog': {
      const names = arg.split(/[,;]|\s+и\s+/i).map(x => x.trim()).map(x => findPerson(x, st)).filter(Boolean).map(p => p.name);
      const who = names.length ? names : [pick(allPeople(st)).name];
      st.dialog = { participants: who, place: st.place };
      for (const n of who) if (!st.knownPeople.includes(n)) st.knownPeople.push(n);
      ctx.notes.push(`Диалог в «${st.place}»: ${who.join(', ')}`);
      break;
    }
    case '/join': {
      ctx.person = findPerson(arg, st);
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
${lore.people}${st.customPeople?.length ? '\n' + st.customPeople.slice(-30).map(p => `- ${p.name} — ${p.role || 'житель'}${p.trait ? '; ' + p.trait : ''}; встречи: ${p.meet || ''}`).join('\n') : ''}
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
    const relevant = allPeople(st).filter(p => mentions(userText, p.name) || mentions(ctx?.notes, p.name)).slice(0, 3);
    const extra = relevant.length
      ? '<ПЕРСОНЫ В ХОДЕ>\n' + relevant.map(p => `- ${p.name} — ${p.role || 'житель'}; ${p.trait || ''}; встречи: ${p.meet || ''}`).join('\n') + '\n</ПЕРСОНЫ В ХОДЕ>\n'
      : '';
    maybeEncounter(st, { chance: 0.03 });
    const extraAll = extra.trim() ? extra.trim() + '\n' : '';
    const build = () => staticPrefix(st, history) + '\n' + stateBlock(st, userText, ctx, extraAll)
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
      const people = allPeople(st);
      let here = people.filter(p => (p.meet || '').toLowerCase().includes(place));
      if (!here.length) {
        const key = place.split(/\s+/)[0];
        here = people.filter(p => (p.meet || '').toLowerCase().includes(key));
      }
      const names = here.slice(0, 14).map(p => `${p.name} (${p.role || 'житель'})`);
      const dlg = st.dialog && st.dialog.place === st.place ? `\n💬 Сейчас идёт диалог: ${st.dialog.participants.join(', ')}.` : '';
      return `👥 <b>«${st.place}» · ${clock(st)}</b>\n${names.length ? names.join('\n') : 'Из библиотеки жителей здесь пока никто не отмечен — только прохожие.'}${dlg}\n\n/dialog &lt;имя&gt; — открыть диалог.`;
    }
    case '/people': {
      const people = allPeople(st);
      let list = arg ? people.filter(p => p.name.toLowerCase().includes(arg.toLowerCase())) : people;
      const shown = list.slice(0, 22).map(p => `• ${p.name} — ${p.role || 'житель'}${st.customPeople?.some(c => c.name === p.name) ? ' ✨' : ''}`).join('\n');
      return `👥 <b>Жители города</b>: ${people.length}${arg ? ` (найдено: ${list.length})` : ''}\n${shown || 'Никого не найдено.'}\n\n/info &lt;имя&gt; — карточка, /newchar [Имя | роль | характер] — создать нового.`;
    }
    case '/info': {
      const p = ctx.person;
      if (!p) return `Не нашёл «${arg}» в библиотеке людей. Попробуйте /people ${arg || ''}`.trim();
      return `👤 <b>${p.name}</b>\nРоль: ${p.role || 'житель'}\nХарактер: ${p.trait || '—'}\nВстречи: ${p.meet || 'по городу'}\n\n/dialog ${p.name} — открыть диалог, /newchar ${p.name} — добавить в сцену.`;
    }
    case '/newchar':
    case '/newchar2': {
      const p = ctx.person;
      return `${ctx.createdPerson ? '➕ <b>Создан новый персонаж</b>' : '👤 <b>Персонаж уже есть в городе</b>'}: <b>${p.name}</b>\nРоль: ${p.role || 'житель'}\nХарактер: ${p.trait || '—'}\nВстречи: ${p.meet || 'по городу'}\n\nВ сцене: ${st.knownPeople.join(', ')}\n/dialog ${p.name} — открыть диалог, /info ${p.name} — карточка.`;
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
const PHOTO_PROMPT_COMMANDS = new Set(['/photoprompt', '/imageprompt', '/imgprompt', '/promptphoto', '/фотопромт', '/промтфото', '/промткартинки', '/промтдляфото']);
const PHOTO_PROMPT_RE = /^\/(photoprompt|imageprompt|imgprompt|promptphoto|фотопромт|промтфото|промткартинки|промтдляфото)\b/i;
const PHOTO_MENTION_RE = /(селфи|фотк\w*|фото|снимк\w*|картинк\w*|изображени\w*|selfie|photo|picture|image)/i;

// ============================================================================
// Карточки ai-character-chat: описание, reminder, initialMessages, customCode
// ============================================================================

const IMAGE_MENTION_NOTE = 'Note: If you want to add an AI-generated image to a message (only when asked/relevant), use this syntax: `<image>A photo of a cute cat wearing a hat</image>` and an image will be generated using the description you use. But make sure your image descriptions are longer and more detailed than this example.';

// Генерация фото всегда идёт от текста, который написал сам персонаж:
// Кира — `[SELFIE: ...]` (как в её карточке), София и другие — промт в `<image>...</image>`.
function extractImageTag(text) {
  const t = String(text || '');
  const m = t.match(/\[(?:SELFIE|VIDEO|СЕЛФИ|ВИДЕО|ПРОМТ|PROMPT)\s*:\s*([\s\S]*?)\]/i)
    || t.match(/<image>([\s\S]*?)<\/image>/i);
  if (!m || !m[1].trim()) return null;
  return { prompt: m[1].trim(), tag: m[0], caption: t.replace(m[0], '').replace(/\s+/g, ' ').trim() };
}
// Короткая сцена для фото: чтобы описание селфи/кадра опиралось на место, время,
// сценарий, последнее событие и реплики, а не было вырвано из контекста.
function sceneContextForPhoto(st, { mode = 'general', history = [] } = {}) {
  if (!st) return '';
  const parts = [`Место: ${st.place || '—'}; время: ${clock(st)}`];
  if (mode === 'general') {
    const near = nearbyNames(st);
    if (near.length) parts.push(`Кто рядом: ${near.slice(0, 6).join(', ')}`);
    const brief = scenarioBriefFor(st, 'active');
    if (brief) parts.push(`Сценарий (кратко): ${brief.slice(0, 320)}`);
  } else if (mode === 'scenario') {
    const sc = scenarioState(st);
    if (sc?.text) parts.push(`Сценарий: ${cleanMemoryText(sc.text).slice(0, 320)}`);
  }
  const recent = (history || []).slice(-3).map(l => cleanMemoryText(l).slice(0, 180)).filter(Boolean);
  if (recent.length) parts.push('Последние реплики: ' + recent.join(' | '));
  return parts.join('\n').slice(0, 900);
}
function photoContextLine(context) {
  return context ? `\nКОНТЕКСТ СЦЕНЫ (обязательно учти в описании фото: то же место, время суток, свет, обстановка, кто рядом и что происходит сейчас; не выдумывай другие локации, события и персонажей):\n${context}\n` : '';
}
function photoPromptContext(st, { mode = 'general', history = [], card = null } = {}) {
  const parts = [sceneContextForPhoto(st, { mode, history })];
  if (card) {
    const look = cleanCardText(card.imagePromptPrefix || ensureCardImagePrompt(card), card.name);
    if (look) parts.push(`Внешность ${card.name} (промт): ${look.slice(0, 600)}`);
  }
  return parts.filter(Boolean).join('\n').slice(0, 1600);
}
function cleanPhotoPromptText(text) {
  return String(text || '')
    .replace(/<image>[\s\S]*?<\/image>/gi, '')
    .replace(/^\[(?:SELFIE|VIDEO|СЕЛФИ|ВИДЕО|ПРОМТ|PROMPT)\s*:\s*/i, '')
    .replace(/\]$/, '')
    .replace(/^(?:промт|prompt)\s*:\s*/i, '')
    .replace(/^["'«`]+|["'»`]+$/g, '')
    .replace(/\s+/g, ' ').trim();
}
async function buildPhotoPrompt(st, userText, job) {
  const mode = job.mode || 'city';
  const arg = String(userText || '').replace(/^\/\S+\s*/, '').trim();
  const card = (mode === 'character' || job.character)
    ? await getCharacter(job.character || st.character || 'Кира').catch(() => null)
    : (st.character ? await getCharacter(st.character).catch(() => null) : null);
  const history = card ? getHistory(st, 'character', card.name)
    : mode === 'scenario' ? (scenarioState(st).messages || [])
    : (st.generalMessages || []);
  const context = photoPromptContext(st, { mode, history, card });
  const lang = /\b(?:на\s+русском|по-русски|russian)\b/i.test(arg) ? 'Russian' : 'English';
  const instruction = [
    'You write ONE ready-to-use image generation prompt based strictly on the current scene context.',
    'Use the same place, time of day, lighting, surroundings, characters and their appearance, and what is happening right now. Do not invent other locations, events, outfits or people.',
    `Return ONLY the prompt in ${lang}: 2–4 detailed sentences covering subject, appearance/pose/action, setting, lighting, mood and framing/style. No quotes, no tags, no labels, no dialogue, no explanations, no questions.`,
    context ? `<CURRENT SCENE CONTEXT>\n${context}\n</CURRENT SCENE CONTEXT>` : '',
    arg ? `<WHAT THE PLAYER WANTS IN THE SHOT>\n${arg}\n</WHAT THE PLAYER WANTS IN THE SHOT>` : '',
    'PROMPT:',
  ].filter(Boolean).join('\n\n');
  let gen = { text: '', info: null };
  try {
    gen = await generateAi({ instruction, stopSequences: ['\n\n'], label: 'Промт для фото по контексту' });
  } catch (e) {
    console.warn('Photo prompt generation failed:', e);
  }
  let prompt = cleanPhotoPromptText(gen.text);
  if (!prompt) {
    const fallback = [
      card?.name || (mode === 'general' ? 'scene' : ''),
      arg,
      context ? context.replace(/\n/g, '; ') : '',
      'detailed cinematic photo, consistent lighting, natural composition',
    ].filter(Boolean).join(', ').replace(/\s+/g, ' ');
    prompt = cleanCardText(fallback, card?.name || 'Игрок').slice(0, 800);
  }
  st.lastPhotoPrompt = prompt;
  return { prompt, info: gen.info };
}
function imageTagTask(card, request, { strict = false, context = '' } = {}) {
  const req = String(request || '').replace(/^\/(image|photo|img|фото|картинка)\s*/i, '').trim();
  const ask = req ? `Запрос игрока: ${req}\n` : '';
  const ctx = photoContextLine(context);
  if (card.key === 'kira') {
    return strict
      ? `Напиши от лица Кира короткую подпись и ОБЯЗАТЕЛЬНО один маркер [SELFIE: детальное описание селфи — что на тебе, где, ракурс, выражение лица, свет]. Без всего остального, без вопросов.${ctx}`
      : `${ask}Напиши короткую реплику от Кира в своём стиле и обязательно добавь маркер [SELFIE: детальное описание селфи — что на тебе, где, ракурс, выражение лица, свет], как ты обычно делаешь. Всё, что напишешь внутри [SELFIE: ...], уйдёт на генерацию изображения. Не задавай уточняющих вопросов.${ctx}`;
  }
  return strict
    ? `Напиши от лица ${card.name} короткую реплику и ОБЯЗАТЕЛЬНО один точный промт в теге <image>детальное описание</image>. Без всего остального, без вопросов.${ctx}`
    : `${ask}Напиши короткую реплику от ${card.name} в своём стиле и обязательно верни точный промт для изображения в теге <image>детальное описание</image>. Всё, что напишешь внутри <image>...</image>, уйдёт на генерацию изображения. Не задавай уточняющих вопросов.${ctx}`;
}

function cleanCardText(text, name) {
  return String(text || '')
    .replaceAll('{{char}}', name)
    .replaceAll('{{user}}', 'Игрок')
    .replace(/<!--hidden-from-ai-start-->.+?<!--hidden-from-ai-end-->/gs, '')
    .trim();
}
// Внешность из карточки («Внешность» → блок ```text), чтобы фото персонажа
// соответствовало её описанию даже без собственного imagePromptPrefix.
function reminderWithBoundaries(card, fallbackName = '') {
  return cleanCardText(card?.reminderMessage, card?.name || fallbackName);
}
function ensureCardImagePrompt(card) {
  if (!card) return '';
  const bg = findBackground(card.name);
  let p = String(card.imagePrompt || '').trim();
  if (!p) p = String(card.description || card.roleInstruction || '').match(/Промт изображения:\s*(.+)/i)?.[1]?.trim() || '';
  if (!p) p = String(bg?.visual_prompt || '').trim();
  if (!p) {
    const ext = String(card.description || '').match(/Внешность:\s*(.+?)(?:\n|$)/i)?.[1]?.trim()
      || appearanceFromCard(card)
      || String(card.roleInstruction || '').replace(/^NOTE:.*?character:\s*/i, '').slice(0, 300);
    const age = Number(String(card.description || '').match(/Возраст:\s*(\d+)/i)?.[1] || bg?.age || '') || '';
    const role = String(card.description || '').match(/Роль:\s*(.+?)(?:\n|$)/i)?.[1]?.trim() || String(bg?.role || '');
    p = `${age ? age + '-year-old, ' : ''}${role ? role.replace(/\s+/g, ' ').slice(0, 80) + ', ' : ''}${String(ext).slice(0, 260)}`;
  }
  p = String(p).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (p && !/[A-Za-z]/.test(p)) {
    const age = Number(String(card.description || '').match(/Возраст:\s*(\d+)/i)?.[1] || bg?.age || '') || '';
    const role = String(card.description || '').match(/Роль:\s*(.+?)(?:\n|$)/i)?.[1]?.trim() || String(bg?.role || '');
    p = `${age ? age + '-year-old, ' : ''}${role ? role.replace(/\s+/g, ' ').slice(0, 80) + ', ' : ''}${p}`;
  }
  return p;
}
function appearanceFromCard(card) {
  const src = card?.roleInstruction || card?.description || '';
  const section = String(src).match(/##\s*Внешность\s*([\s\S]*?)(?=\n##\s|\n#\s|$)/i)?.[1] || src;
  const block = String(section).match(/```(?:text)?\s*([\s\S]*?)```/i)?.[1];
  return cleanCardText(block || '', card?.name || '').replace(/\s+/g, ' ').slice(0, 900);
}
function visibleInitialMessages(card) {
  // initialMessages с hiddenFrom:["ai"] в движке не попадают в промт (например, подсказка UI Софии).
  return (card.initialMessages || []).filter(m => !(m.hiddenFrom || []).includes('ai'));
}
// В начале диалога просим модель выполнить сценарий старта из initialMessages
// (у Киры — дата/время и выбор одного из 3 вариантов начала), а не продолжать старую переписку.
function startScenarioDirective(card) {
  const scenario = visibleInitialMessages(card)
    .filter(m => m.author === 'system')
    .map(m => cleanCardText(m.content, card.name)).join('\n');
  if (/3 варианта начала|Начинаешь диалог с даты и времени/i.test(scenario)) {
    return {
      task: `Напиши первое сообщение от ${card.name} в самом начале диалога. Строго следуй сценарию из сообщения [[System]] в <MESSAGES>: начни с даты и времени в формате [ДД.ММ.ГГ. ЧЧ:ММ, место], затем дай пользователю выбрать один из 3 вариантов начала (1. анонимный чат, 2. познакомились в общей компании, 3. давно переписываетесь). Не выбирай вариант за пользователя, не пиши за игрока, не продолжай прошлую переписку.`,
      skipTimeNote: true,
    };
  }
  return null;
}
function formatMessagesText(lines, name) {
  return lines.join('\n\n') || '(Nothing yet. You\'re writing the start of the chat.)';
}
// Общий ориентир: каждый персонаж пишет САМ за себя своим голосом, а не «автор» за всех подряд.
const CHARACTER_SELF_DIRECTIVE = 'Пиши только от своего лица, в первом лице, своим живым голосом, манерой и словарём из карточки выше — не от автора, сценариста, ведущей или третьего лица, не за игрока и не за других участников. Реагируй на то, что только что произошло и сказали другие, а не на старые команды. Не повторяй чужие и свои прежние реплики, не вставляй общих комментариев вроде «началось», «ставки приняты», «опять менеджмент» — говори и действуй конкретно, оставаясь в своём образе.';
// Живой контекст текущего хода: последние реплики сцены / общего чата, чтобы персы слышали друг друга.
// Это временный контекст промта, а не память персонажа: в личную историю и лор он не попадает.
function liveContextBlock(lines, label = 'ЧТО ТОЛЬКО ЧТО ПРОИЗОШЛО') {
  const clean = (lines || []).map(l => cleanMemoryText(l)).filter(Boolean).slice(-10);
  if (!clean.length) return '';
  return `<${label} (живой контекст сейчас, не твоя личная память; не продолжай и не пересказывай чужие реплики как свои):\n${clean.join(NL)}\n</${label}>`;
}
// Единый каркас задачи для персонажа в общем чате и в сценарии: пишет сам персонаж,
// своим голосом от первого лица, а не «общий чат» / «сценарист» от лица всех.
function characterOwnVoiceDirectives({ cityContext = '', brief = '', extra = '' } = {}) {
  return [
    CHARACTER_SELF_DIRECTIVE,
    'Не подхватывай и не продолжай реплики других персонажей как свои: каждая строка в <MESSAGES> и в живом контексте принадлежит только тому, чьё имя стоит перед двоеточием.',
    cityContext ? 'Используй <CITY CONTEXT> как место и время, не выдумывай новых фактов о городе.' : '',
    brief ? 'Действуй строго по <SCENARIO / кратко для перса>, не подменяя сюжет и не выдумывая новых персонажей.' : '',
    'Говорят только активные участники.',
    extra,
  ].filter(Boolean).join(' ');
}
function characterOwnVoiceTask(name, opts = {}) {
  return `Your task is to write the next 1–2 messages as ${name} only. ${characterOwnVoiceDirectives(opts)}`;
}
// Порядок блоков точно повторяет getBotReply из ai-character-chat:
// importantNotesText → roleInstruction → <MESSAGES> (Lore + initialMessages + история) →
// </MESSAGES> → релевантный лор/память → image note (если упомянуты фото) → reminder → >>> TASK.
function buildAiCharInstruction(card, { messages, task, withImageNote = false, extraNote = '', charStatPrompt: statBlock = '', contextBlocks = '', withInitialMessages = true, withLore = true, liveContext = '' }) {
  const name = card.name;
  const description = cleanCardText(trimRoleInstruction(card.description || card.roleInstruction), name);
  const initLines = withInitialMessages ? visibleInitialMessages(card).map(m =>
    `[[${m.author === 'ai' ? name : 'System'}]]: ${cleanCardText(m.content, name)}`) : [];
  const reminder = reminderWithBoundaries(card, name);
  const loreLine = withLore ? loreMessageForThread() : '';
  const allLines = [...(loreLine ? [loreLine] : []), ...initLines, ...messages];
  const retrieval = relevantRetrievalText(card, messages);
  const mentionsImages = /\b(images?|pics?|selfies?|pictures?|photos?|art|artwork|paintings?|drawings?|draw|paint|generator|generate|generating|ai.?artist|ai.?art|фото|фотк\w*|селфи|снимк\w*|картинк\w*|изображени\w*)\b/i
    .test(allLines.join('\n') + '\n' + description + '\n' + retrieval);
  return [
    `NOTE: In case it's useful here's a description of the **${name}** character: ` + description,
    '\n---\n',
    'The messages so far:', '', '<MESSAGES>', formatMessagesText(allLines, name), '</MESSAGES>',
    '', liveContext, contextBlocks, extraNote,
    statBlock,
    retrieval ? `<ignore_this_if_irrelevant>\n${retrieval}\n</ignore_this_if_irrelevant>\n` : '',
    (withImageNote || mentionsImages) ? IMAGE_MENTION_NOTE : '',
    `Note: All story characters should speak/act for themselves only. Keep each character's actions contained within their *own* messages. ${CHARACTER_SELF_DIRECTIVE}`,
    statBlock ? 'Личность, голос, манера и словарь из описания выше — главный ориентир; параметры ниже лишь фон, не произноси цифры и не превращай реплику в отчёт.' : '',
    reminder ? `\nREMINDER for writing ${name}'s messages: "${reminder}"` : '',
    '', `>>> TASK: ${task}`,
  ].filter(Boolean).join('\n').trim();
}

// Лор чата (единый для всех персонажей в этом диалоге, как thread lorebook в ai-character-chat).
function addLoreEntry(st, text, source = 'Игрок') {
  const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 1200);
  if (!clean) return null;
  if (!Array.isArray(st.lore)) st.lore = [];
  const entry = { text: clean, ts: Date.now(), source };
  st.lore.push(entry);
  if (st.lore.length > 100) st.lore = st.lore.slice(-100);
  return entry;
}

// --- Лор Кривограда: фетиши (1–16), типажи, события и игры из people-lib.txt ---
const GAMES_LORE_SOURCE = 'Кривоград · фетиши/игры';
// Заметки игрока про сценарий: единственное, что из сценария попадает в память персонажей.
function setScenarioUserNotes(st, visible = '', rules = '') {
  if (!st) return '';
  if (!Array.isArray(st.lore)) st.lore = [];
  st.lore = st.lore.filter(e => e?.source !== 'Сценарий · задача');
  const parts = [String(visible || '').replace(/\s+/g, ' ').trim().slice(0, 400), String(rules || '').replace(/\s+/g, ' ').trim().slice(0, 400)].filter(Boolean);
  for (const p of parts) addLoreEntry(st, p, 'Сценарий · задача');
  return parts.join('\n');
}
function ensureGamesLore(st) {
  if (!st || st.gamesLoreSeeded || !gamesLore?.fetishCodes?.length) return;
  st.gamesLoreSeeded = true;
  if (!Array.isArray(st.lore)) st.lore = [];
  for (const f of gamesLore.fetishCodes) addLoreEntry(st, `Фетиш ${f.id} «${f.name}»: ${f.text}`, GAMES_LORE_SOURCE);
  for (const g of gamesLore.games || []) addLoreEntry(st, `Игра «${g.title}» (ур. ${g.level}): ${g.hook || g.intro || ''}`, GAMES_LORE_SOURCE);
}
function findFetishCode(q) {
  const s = String(q || '').trim().toLowerCase().replace(/[«»]/g, '');
  if (!s) return null;
  const byId = /^\d{1,2}$/.test(s) ? (gamesLore.fetishCodes || []).find(f => f.id === Number(s)) : null;
  if (byId) return byId;
  return (gamesLore.fetishCodes || []).find(f => s.includes(f.name.toLowerCase()) || f.name.toLowerCase().includes(s)) || null;
}
function findGameEntry(q) {
  const s = String(q || '').trim().toLowerCase().replace(/[«»]/g, '');
  if (!s) return null;
  const games = gamesLore.games || [];
  return games.find(g => g.title.toLowerCase().replace(/[«»]/g, '').includes(s))
    || (/а слабо|видео/.test(s) ? games.find(g => /а слабо/.test(g.title.toLowerCase())) : null)
    || (/кинк|клуб/.test(s) ? games.find(g => /клуб/.test(g.title.toLowerCase())) : null)
    || (/случайн|дом/.test(s) ? games.find(g => /дом/.test(g.title.toLowerCase())) : null)
    || null;
}
function participantFetishCodes(st) {
  const names = [
    ...((st?.scenario?.participants) || []),
    ...(st?.generalActive || []),
    ...(st?.generalParticipants || []),
    st?.character,
  ].filter(Boolean);
  const codes = new Set();
  for (const n of names) {
    const bio = findLibEntry(n)?.text || peopleLibBio(n) || '';
    for (const m of String(bio).matchAll(/\*\*Фетиши:\*\*\s*([\d,\s]+)/gi))
      for (const c of m[1].split(/[,\s]+/)) if (/^\d{1,2}$/.test(c)) codes.add(Number(c));
  }
  return [...codes];
}
function gamesLoreSelection(st, { idea = '', limit = 2, withGame = true, rotate = true } = {}) {
  ensureGamesLore(st);
  const codesList = gamesLore.fetishCodes || [];
  const games = gamesLore.games || [];
  const text = `${idea} ${st?.activeGame || ''} ${st?.generalScenario || ''} ${st?.scenario?.text || ''}`.toLowerCase();
  const fetishes = [];
  const push = f => { if (f && !fetishes.some(x => x.id === f.id)) fetishes.push(f); };
  if (st?.activeFetish) push(findFetishCode(st.activeFetish));
  for (const f of codesList) if (text.includes(f.name.toLowerCase())) push(f);
  const codes = participantFetishCodes(st);
  const rot = Number(st?.gamesLoreIdx) || 0;
  for (let i = 0; i < codes.length && fetishes.length < limit; i++) push(findFetishCode(codes[(rot + i) % codes.length]));
  for (let i = 0; i < codesList.length && fetishes.length < limit; i++) push(codesList[(rot + i) % codesList.length]);
  const game = findGameEntry(st?.activeGame) || findGameEntry(idea)
    || games.find(g => text.includes(g.title.toLowerCase().replace(/ \(по видео\)/, '')))
    || (withGame && games.length ? games[rot % games.length] : null);
  if (rotate) st.gamesLoreIdx = rot + 1;
  return { fetishes: fetishes.slice(0, limit), game };
}
function gamesLoreBrief(st, { idea = '', maxChars = 650, withGame = true, limit = 2, rotate = true } = {}) {
  if (!gamesLore?.fetishCodes?.length) return '';
  const sel = gamesLoreSelection(st, { idea, limit, withGame, rotate });
  const parts = [];
  const gameLine = sel.game
    ? `• Игра «${sel.game.title}» (ур. ${sel.game.level}): ${sel.game.hook || sel.game.intro || ''}`.slice(0, 300)
    : '';
  // Выбранная/совпавшая игра идёт первой, чтобы не обрезаться при лимите.
  if (gameLine) parts.push(gameLine);
  for (const f of sel.fetishes) parts.push(`• Фетиш ${f.id} «${f.name}»: ${f.text}`.slice(0, 165));
  if (!parts.length) return '';
  const head = '<ФЕТИШИ И ИГРЫ · КРИВОГРАД (взять по чуть)>\n';
  const tail = '\n</ФЕТИШИ И ИГРЫ>';
  const budget = Math.max(80, maxChars - head.length - tail.length);
  const kept = [];
  let used = 0;
  for (const p of parts) {
    const room = budget - used - (kept.length ? 1 : 0);
    if (room < 40) break;
    kept.push(p.slice(0, room));
    used += p.slice(0, room).length + (kept.length > 1 ? 1 : 0);
  }
  return head + kept.join('\n') + tail;
}
function gamesListText() {
  const games = (gamesLore.games || []).map(g => `• «${g.title}» (ур. ${g.level})`).join('\n');
  const codes = (gamesLore.fetishCodes || []).map(f => `${f.id} ${f.name}`).join('; ');
  return `🎲 Лор игр и фетишей Кривограда\nИгры:\n${games}\nФетиш-коды: ${codes}\n\n/games <название или код> — выбрать игру/фетиш для сценария; /games clear — сбросить.`;
}
function selectGamesLore(st, arg) {
  ensureGamesLore(st);
  const sub = String(arg || '').trim();
  if (!sub) return gamesListText();
  if (/^(clear|сброс|off|нет)$/i.test(sub)) {
    st.activeGame = '';
    st.activeFetish = null;
    return '🎲 Игра/фетиш сброшены — генератор сценария снова придумывает завязку сам.';
  }
  const g = findGameEntry(sub);
  if (g) {
    st.activeGame = g.title;
    st.activeFetish = null;
    return `🎲 Выбрана игра «${g.title}» (ур. ${g.level}).\n${g.hook || g.intro || ''}\n\nЗапустите /scenario auto или /genscenario auto — генератор возьмёт это в сценарий и поведёт игру по шагам.`;
  }
  const f = findFetishCode(sub);
  if (f) {
    st.activeFetish = f.id;
    st.activeGame = '';
    return `🔥 Выбран фетиш ${f.id} «${f.name}»: ${f.text}\n\nЗапустите /scenario auto или /genscenario auto — генератор вплетёт его в сценарий.`;
  }
  return `Не нашёл «${sub}». Доступно: ${gamesListText()}`;
}
// Краткая тезисная строка из хода сцены/события — без реплик и действий за персонажей.
function conciseBeat(text, max = 180) {
  const clean = cleanMemoryText(text).replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const first = clean.split(/(?<=[.!?])\s+/)[0] || clean;
  const noQuotes = first.replace(/[«"][^»"]*[»"]/g, '').replace(/^[\s:•\-]+/, '').trim();
  let out = (noQuotes || first).slice(0, max).trim();
  if (out.length >= max) out = out.replace(/\s+\S*$/, '').trim();
  return out;
}
// Что происходит прямо сейчас — одна строка для памяти персонажей (без полного сценария).
function currentSituationLine(st) {
  if (!st) return '';
  const sc = st.scenario || {};
  const beat = sc.stage === 'running' ? (sc.outline || []).slice(-1)[0] || conciseBeat((sc.beats || []).slice(-1)[0] || '') : '';
  const ev = (st.generalEventLog || []).slice(-1)[0] || '';
  const latest = beat || conciseBeat(ev, 160);
  return [latest ? `${sc.place || st.place}: ${latest}` : '', `Время: ${clock(st)}`].filter(Boolean).join(' · ');
}
function loreMessageForThread() {
  const ctx = currentLoreContext;
  const st = ctx?.st;
  if (!st) return '';
  ensureGamesLore(st);
  const isNarrator = ctx.mode === 'narrator';
  const allLore = (st.lore || []).filter(e => e?.source !== GAMES_LORE_SOURCE);
  if (!isNarrator) {
    // В памяти персонажей НЕТ полного сценария, правил, ходов рассказчика и чужих реплик:
    // только что игрок написал про сценарий + что происходит сейчас + его личные воспоминания
    // (личные воспоминания подключаются отдельно через st.charSummaries[имя]).
    const userNotes = allLore
      .filter(e => e.source === 'Сценарий · задача' || e.source === 'Игрок')
      .slice(-10).map(e => `• ${e.text}`);
    const now = currentSituationLine(st);
    const parts = [
      userNotes.length ? `📌 Что я задал(а) про сценарий:\n${userNotes.join('\n')}` : '',
      now ? `🔸 Сейчас происходит:\n${now}` : '',
    ].filter(Boolean);
    return parts.length ? `[[Lore]]: 📚 Память сцены:\n${parts.join('\n')}` : '';
  }
  // Память самого сценариста: только начало + задача + тезисно что было (+ игра/фетиш).
  const startAndTask = allLore
    .filter(e => e.source === 'Сценарий · задача' || e.source === 'Сценарий · начало')
    .slice(-8).map(e => `• ${e.text}`);
  const sc = scenarioState(st);
  const outline = (sc.outline || []).slice(-14).map((b, i) => `${i + 1}. ${b}`);
  const theme = `${st?.activeGame || ''} ${st?.activeFetish || ''} ${st?.generalScenario || ''} ${sc.text || ''}`;
  const gameBrief = gamesLoreBrief(st, {
    maxChars: 420, limit: 2, rotate: false,
    withGame: Boolean(st?.activeGame && findGameEntry(st.activeGame)) || /игр|фетиш|а слабо|кинк|случайн|вечеринк/i.test(theme),
  });
  const parts = [
    startAndTask.length ? `🎬 Начало и задача:\n${startAndTask.join('\n')}` : '',
    outline.length ? `📝 Тезисно что было:\n${outline.join('\n')}` : '',
    gameBrief,
  ].filter(Boolean);
  return parts.length ? `[[Lore]]: 📚 Память сценария:\n${parts.join('\n')}` : '';
}
function loadSavedLoreEntries() {
  try {
    const arr = JSON.parse(localStorage.getItem('perchance_lore_entries') || '[]');
    return Array.isArray(arr) ? arr.filter(e => e?.summary).map(e => ({ text: String(e.summary).trim(), date: e.date })) : [];
  } catch (e) { return []; }
}
function cardLoreFacts(card) {
  const facts = [];
  for (const book of card?.character_book || card?.characterBook ? [card.character_book || card.characterBook] : []) {
    for (const e of book?.entries || []) if (e?.content) facts.push(String(e.content).trim());
  }
  for (const url of card?.loreBookUrls || []) {
    const cached = cfg.dynamicCards?.[url]?.facts;
    if (cached) facts.push(...cached);
  }
  return facts;
}
// Подбор релевантных фактов/событий по перекрытию слов (аналог retrieveMemoriesAndLore
// из ai-character-chat, без внешней модели эмбеддингов).
function relevantRetrievalText(card, messages) {
  const st = currentLoreContext?.st;
  if (!st) return '';
  const recent = String(messages.slice(-8).join(' ')).toLowerCase();
  const words = new Set(recent.match(/[\p{L}\d_]{3,}/gu) || []);
  const memName = currentLoreContext?.charName || card.name;
  const entries = [
    ...(st.charSummaries?.[memName] || []).map(text => ({ text, type: 'memory' })),
    ...cardLoreFacts(card).map(text => ({ text, type: 'lore' })),
  ];
  const scored = entries.map(e => {
    const toks = new Set(String(e.text).toLowerCase().match(/[\p{L}\d_]{3,}/gu) || []);
    let score = 0;
    for (const w of toks) if (words.has(w)) score++;
    return { ...e, score };
  }).filter(e => e.score > 0).sort((a, b) => b.score - a.score).slice(0, 6);
  if (!scored.length) return '';
  const lines = ['Below are some random things/facts/happenings/memories that may or may not be relevant to what happens next. You must COMPLETELY IGNORE this stuff if it\'s not relevant the to current situation. Do NOT shoehorn them into the story if they\'re not useful/relevant.'];
  for (const e of scored) {
    lines.push(`${e.type === 'memory' ? '* Previous Event (ignore this if it\'s irrelevant): ' : '* Fact (ignore this if it\'s irrelevant): '}${e.text}`);
  }
  return lines.join('\n');
}

// Контекст текущего промта: от него зависит, что попадает в [[Lore]].
// narrator — память сценариста; character/general/scenario_reply — только заметки игрока + текущая ситуация.
let currentLoreContext = null;
function setLoreContext(st, mode = 'character', charName = '') {
  currentLoreContext = { st, mode, charName };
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
async function summarizeOldLines(lines, name) {
  try {
    const gen = await generateAi({
      instruction: `Кратко (1–2 предложения, без выдумывания) перескажи эти более ранние реплики из чата с ${name} так, чтобы сохранить факты для будущих ответов:\n\n${lines.join('\n')}`,
      stopSequences: ['\n\n'], label: `${name} · сжатие памяти`,
    });
    return String(gen.text || '').trim().slice(0, 400) || null;
  } catch (e) { return null; }
}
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
  const gen = await generateAi({ instruction, stopSequences: ['\n\n'], label: `${card.name} · /view суммаризация` });
  const summary = gen.text || `[${dateLabel}] Не удалось создать суммаризацию. #ошибка`;
  // Личная память конкретного персонажа: НЕ пишем в общий лор и не делим с другими персонажами.
  history.splice(0, history.length);
  if (!Array.isArray(st.charSummaries)) st.charSummaries = {};
  st.charSummaries[card.name] = [...(st.charSummaries[card.name] || []), summary].slice(-6);
  save();
  return { text: summary, info: gen.info, card };
}

// ============================================================================
// Генерация изображений (text-to-image-plugin + «18 image generator 💋 🔥»)
// ============================================================================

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
  const rawPrompt = String(prompt || '').replace(/<image>|<\/image>/gi, '').replace(/^\[(?:SELFIE|VIDEO|СЕЛФИ|ВИДЕО|ПРОМТ|PROMPT)\s*:\s*/i, '').replace(/\]$/, '').trim();
  if (!rawPrompt) return { text: 'Не смог разобрать описание фото.', photo: null };
  try {
    const generateImage = await waitForImagePlugin();
    const prefix = cleanCardText(card?.imagePromptPrefix || (card ? ensureCardImagePrompt(card) : '') || '', card?.name || 'Кира');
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
  const hasArg = !!String(commandArg(userText) || '').trim();
  const exactPrompt = isExplicitCommand && !hasArg ? st.lastPhotoPrompt || '' : '';
  const request = exactPrompt || (isExplicitCommand ? commandArg(userText) || userText : userText);
  const contextLine = contextCard && contextCard.name !== card.name
    ? `Контекст текущей переписки: персонаж ${contextCard.name}.` : '';
  const photoCtx = sceneContextForPhoto(st, { mode: 'character', history });
  const task = [
    `Запрос игрока: ${request}`,
    contextLine,
    photoCtx ? `Контекст сцены:\n${photoCtx}` : '',
    'Напиши короткую реплику в своём стиле и ВОБЯЗАТЕЛЬНО добавь точный промт для изображения в формате <image>детальное описание</image>.',
    'Без уточняющих вопросов.',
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
  let prompt = exactPrompt || (tagMatch ? tagMatch[1].trim() : String(request || '').replace(/^\/(image|photo|img|фото|картинка)\s*/i, '').trim());
  if (!prompt) prompt = contextCard?.name === 'Кира' ? 'Kira candid selfie at home, smiling at the phone' : 'detailed cinematic portrait';
  if (!tagMatch && photoCtx) prompt = `${photoCtx.replace(/\n/g, '; ')}. ${prompt}`;
  const personaCaption = gen.text
    .replace(new RegExp('^\\[\\[' + escapeRe(card.name) + '[^\\]]*\\]\\]:\\s*', 'i'), '')
    .replace(/<image>[\s\S]*?<\/image>/gi, '').replace(/\s+/g, ' ').trim();
  // Для фото в режиме персонажа держим его внешность из карточки (Кира: свой префикс, София: «Внешность»).
  const imageCard = contextCard && contextCard.key !== 'image-generator' ? contextCard : card;
  const isContextChar = !!contextCard && contextCard.key !== 'image-generator';
  const photoResult = await generatePhoto({
    prompt,
    card: {
      ...imageCard,
      imagePromptSuffix: imageCard === card
        ? imageCard.imagePromptSuffix || ''
        : `${imageCard.imagePromptSuffix || ''} ${card.imagePromptSuffix || ''}`.trim(),
    },
    caption: isContextChar ? `📸 ${String(request).slice(0, 140)}` : (personaCaption || undefined),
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
  setLoreContext(st, 'character', job?.character || st.character || '');
  const history = getHistory(st, 'character', card.name);
  const isProactive = job.kind === 'proactive';
  const isGreeting = job.kind === 'greeting' || job.start === true;
  const cmd = normalizeCommand(userText);
  const arg = commandArg(userText);

  // Карточка «18 image generator 💋 🔥»: любое сообщение → фото.
  if (card.key === 'image-generator') {
    return generateImagePersonaResponse(st, userText, job);
  }
  // explicit /image /photo в режиме персонажа: сначала ждём реплику персонажа с маркером,
  // потом отправляем на генерацию только то, что она написала внутри маркера.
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
  const forceImage = IMAGE_COMMANDS.has(cmd) || job.kind === 'image';
  const shownUser = forceImage
    ? (String(userText).replace(/^\/(image|photo|img|фото|картинка)\s*/i, '').trim() || 'пришли селфи')
    : userText;
  const needTag = forceImage || (!isProactive && !isGreeting && PHOTO_MENTION_RE.test(userText));
  const photoCtx = sceneContextForPhoto(st, { mode: 'character', history });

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
    const build = (histLines, strict = false) => {
      const start = (isGreeting || histLines.length === 0) ? startScenarioDirective(card) : null;
      const msgs = [
        ...(st.charSummaries?.[card.name] || []).map(s => `[[Summary (earlier events, ignore the writing style)]]: ${s}`),
        ...promptHistoryLines(histLines),
        ...((isProactive || isGreeting) ? [] : [`[[Игрок]]: ${shownUser}`]),
      ];
      task = needTag ? imageTagTask(card, shownUser, { strict, context: photoCtx })
        : start ? start.task
        : isProactive
          ? `Напиши next сообщение от ${card.name}: пиши первой в образе, коротко и живо, с учётом времени и места (${clock(st)} · ${st.place}), без ответа на воображаемое сообщение. Не говори за игрока.`
          : `Your task is to write the next 3 messages in this chat.`;
      return buildAiCharInstruction(card, {
        messages: msgs,
        task,
        withImageNote: true,
        extraNote: start?.skipTimeNote ? '' : `Контекст времени и места: ${clock(st)} · ${st.place}`,
        // Только собранный краткий синтез параметров этого персонажа + отношения с игроком.
        charStatPrompt: charSynopsis(st, card.name),
      });
    };
    instruction = build(history);
    const meta = (await waitForAiPlugin())({ getMetaObject: true });
    const limit = meta.idealMaxContextTokens ? Math.min(meta.idealMaxContextTokens * 0.9, 7600) : budget;
    while (meta.countTokens(instruction) > limit && history.length > 4) {
      const dropped = history.splice(0, 4);
      if ((card.autoGenerateMemories || 'none') !== 'none') {
        const summary = await summarizeOldLines(dropped, card.name);
        if (summary) {
          if (!Array.isArray(st.charSummaries[card.name])) st.charSummaries[card.name] = [];
          st.charSummaries[card.name].push(summary);
          st.charSummaries[card.name] = st.charSummaries[card.name].slice(-4);
        }
      }
      instruction = build(history);
    }
    startWith = `[[${card.name} (using the REMINDER)]]:`;
    try {
      gen = await generateAi({ instruction, startWith, stopSequences, label: `${card.name} · ${needTag ? 'запрос фото' : 'диалог'}` });
    } catch (e) {
      console.warn('Character generation failed:', e);
      gen = { text: '', info: null };
    }
  }

  const cleanGenText = t => String(t || '')
    .replace(new RegExp('^\\[\\[' + escapeRe(card.name) + '[^\\]]*\\]\\]:\\s*', 'i'), '')
    .replace(new RegExp('^' + escapeRe(card.name) + ':\\s*', 'i'), '')
    .replace(/\n\[\[[\s\S]*$/, '')
    .trim();
  let reply = cleanGenText(gen?.text);

  // Счётчик реплик для PROACTIVE ENGINE v3.2 (София) и лора (Кира).
  if (card.key === 'sofia' && !isGreeting && !forceImage) {
    const P = charProactiveState(st, card.name, card);
    P.aiCountSinceLast += 1;
  }

  // Ждём ответ персонажа в формате [SELFIE: ...] (Кира) или <image>...</image> (София),
  // и только написанное внутри маркера отправляем на генерацию изображения.
  let tag = extractImageTag(reply);
  if (!tag && needTag) {
    try {
      const retryInstruction = buildAiCharInstruction(card, {
        messages: [
          ...(st.charSummaries?.[card.name] || []).map(s => `[[Summary (earlier events, ignore the writing style)]]: ${s}`),
          ...promptHistoryLines(history),
          `[[Игрок]]: ${shownUser}`,
        ],
        task: imageTagTask(card, shownUser, { strict: true, context: photoCtx }),
        withImageNote: true,
      });
      const retry = await generateAi({
        instruction: retryInstruction, startWith: `[[${card.name} (using the REMINDER)]]:`,
        stopSequences, label: `${card.name} · маркер фото`,
      });
      const retryReply = cleanGenText(retry?.text);
      tag = extractImageTag(retryReply);
      if (tag) { reply = retryReply; gen = { ...gen, info: retry?.info || gen?.info }; }
    } catch (e) { console.warn('Image tag retry failed:', e); }
  }

  let photo = null;
  if (tag) {
    const result = await generatePhoto({ prompt: tag.prompt, card, caption: tag.caption || undefined });
    reply = result.text;
    photo = result.photo;
    if (photo && tag.caption) photo.caption = tag.caption;
    if (photo && tag.caption) reply = tag.caption;
  } else if (forceImage) {
    const enriched = photoCtx ? `${photoCtx.replace(/\n/g, '; ')}. ${shownUser}` : shownUser;
    const result = await generatePhoto({ prompt: enriched, card, caption: reply || undefined });
    reply = result.text;
    photo = result.photo;
  }

  if (!reply && !photo) reply = card.name === 'Кира'
    ? 'бля, связь подсекла… ну давай, пиши ещё раз, я тут 😏'
    : 'Прости, мысль рассыпалась. Давай с начала — ты был на чём-то интересном?';
  if (!isProactive && !isGreeting && !IMAGE_COMMANDS.has(cmd) && job.kind !== 'image') {
    const cleanUser = cleanMemoryText(userText);
    if (cleanUser) history.push('Игрок: ' + cleanUser);
  }
  const cleanReply = cleanMemoryText(reply);
  if (cleanReply) history.push(`${card.name}: ${cleanReply}`);
  if (history.length > 20) history.splice(0, history.length - 20);
  return { text: reply, card, history, info: gen?.info || null, photo };
}

// Общий чат: собственный общий контекст (generalMessages), личные диалоги каждого перса не трогаются.
function cityContextForGeneral(st) {
  if (!st) return '';
  const lines = [`Место: ${st.place}`, `Время: ${clock(st)}`];
  const near = nearbyNames(st, st.generalParticipants);
  if (near.length) lines.push(`Рядом: ${near.slice(0, 8).join(', ')}`);
  return lines.join('\n');
}
function ensureEncounterInGeneral(st, name) {
  const c = findEncounter(name);
  if (!c || !st?.generalParticipants) return null;
  if (!st.generalParticipants.some(p => p.toLowerCase() === c.name.toLowerCase())) {
    st.generalParticipants.push(c.name);
    if (st.generalParticipants.length > 8) st.generalParticipants = st.generalParticipants.slice(-8);
  }
  if (!Array.isArray(st.generalActive)) st.generalActive = [];
  if (!st.generalActive.some(p => p.toLowerCase() === c.name.toLowerCase())) st.generalActive.push(c.name);
  setCharLocation(st, c.name, st.place);
  generalNormalize(st);
  initializeCast(st, [c.name]);
  return c.name;
}
// Сразу после события даём ему живой ход: персонаж, которого коснулось событие,
// реагирует в образе и даёт игроку конкретный повод ответить.
async function buildEventReaction(st, eventText, speakerName) {
  // Персонаж не получает текст события и полный сценарий: он знает только короткую
  // версию и делает выводы из диалогов, поэтому реакция идёт через обычный ход общего чата.
  return buildGeneralResponse(st, '', { forceSpeaker: speakerName, kind: 'proactive', noPlayerLine: true });
}
// --- Мини-диалоги: отдельная беседа подмножества участников внутри общего чата ---
const SIDE_CMDS = new Set([
  '/side', '/mini', '/sidechat', '/мини', '/минидиалог', '/отдельныйдиалог',
  '/sidejoin', '/sideleave', '/sidesay', '/sidestatus', '/sideend', '/endside', '/exitmini', '/выйтиизмини',
]);
function parseSideNames(st, raw) {
  const known = [...knownCharacterNames(st), ...(st.generalParticipants || [])]
    .filter((v, i, a) => v && a.findIndex(x => x.toLowerCase() === v.toLowerCase()) === i)
    .sort((a, b) => b.length - a.length);
  const text = String(raw || '');
  const out = [];
  for (const n of known) {
    const re = new RegExp('(?:^|[\\s@,;])' + escapeRe(n).replace(/\s+/g, '\\s+') + '(?![\\p{L}\\d_])', 'iu');
    if (re.test(text) && !out.some(x => x.toLowerCase() === n.toLowerCase())) out.push(resolveCharName(st, n) || n);
  }
  return out;
}
function sideChatText(st) {
  const sc = st.sideChat;
  if (!sc) return 'Мини-диалог не активен.';
  return `🫂 Мини-диалог · ${sc.place}${sc.title ? ` · ${sc.title}` : ''}\nУчастники: ${sc.participants.join(', ')}\nРеплик: ${(sc.messages || []).length}. /sidesay Имя <текст> — дать ход, /sidejoin Имя, /sideleave Имя, /sideend — выйти обратно в общий чат.`;
}
function startSideChat(st, arg) {
  const raw = String(arg || '').trim();
  const [namesPart, ...topicParts] = raw.split(/\s*\|\s*/);
  const title = topicParts.join(' | ').trim().slice(0, 160);
  generalNormalize(st);
  const nearby = nearbyNames(st, st.generalParticipants);
  let names = parseSideNames(st, namesPart);
  if (!names.length) names = nearby.slice(0, 2);
  names = names.filter(n => st.generalParticipants.some(p => p.toLowerCase() === n.toLowerCase()));
  if (!names.length) names = nearby.slice(0, 2);
  if (!names.length) return 'Некого отвести в мини-диалог: рядом с тобой нет активных участников.';
  names = names.slice(0, 6);
  for (const n of names) ensureAcquaintance(st, 'Игрок', n);
  st.sideChat = {
    id: 'side-' + Date.now(),
    title, place: st.place, participants: names, activeIdx: 0,
    messages: [], locs: [], createdAt: Date.now(),
  };
  return `🫂 Мини-диалог начат в «${st.place}»: ${names.join(', ')}${title ? ` · ${title}` : ''}.\nЭти персы ведут отдельную беседу, не слышат общий чат и не видят его реплик. "/sideend" — выйти обратно в общий чат с коротким итогом.`;
}
async function endSideChat(st) {
  const sc = st.sideChat;
  if (!sc) return 'Мини-диалог не активен.';
  st.sideChat = null;
  const lines = (sc.messages || []).slice(-6);
  let summary = '';
  if (lines.length) {
    try {
      const gen = await generateAi({
        instruction: `Собери ОДНО короткое предложение (до 180 символов) о том, к чему пришла отдельная беседа в локации «${sc.place}» между ${sc.participants.join(', ')}. Без имён «Игрок» в кадре, без реплик и мета-комментариев, только факт для общего чата.\n\n${lines.join('\n')}`,
        stopSequences: ['\n'], label: '🫂 Итог мини-диалога',
      });
      summary = cleanMemoryText(gen?.text || '').replace(/^["«]|["»]$/g, '').slice(0, 220);
    } catch (e) { console.warn('Side chat summary failed:', e); }
  }
  if (!summary) {
    const last = lines.slice(-1)[0] || '';
    summary = last ? `Отдельный разговор (${sc.participants.join(', ')}) завершился: ${cleanMemoryText(last).slice(0, 160)}` : `Отдельный разговор (${sc.participants.join(', ')}) завершился.`;
  }
  const line = `Итог мини-диалога: ${summary}`;
  pushGeneralLine(st, line, sc.place);
  if (!Array.isArray(st.generalEventLog)) st.generalEventLog = [];
  st.generalEventLog.push(line);
  st.generalEventLog = st.generalEventLog.slice(-12);
  trimGeneralWithLocs(st);
  return `↩️ Вы вышли из мини-диалога. В общий чат добавлен короткий итог:\n${line}`;
}
async function buildSideChatResponse(st, userText, job) {
  setLoreContext(st, 'character', job?.character || st.character || '');
  const sc = st.sideChat;
  if (!sc) return null;
  const names = sc.participants;
  const atText = String(userText || '').match(/@([^@\n,;!?]+)/)?.[1]?.trim() || '';
  const mentioned = names.find(n => n.toLowerCase() === atText.toLowerCase());
  const forceName = job?.forceSpeaker ? resolveCharName(st, job.forceSpeaker) : '';
  const speakerName = forceName || mentioned || names[Math.abs(sc.activeIdx || 0) % names.length];
  if (forceName && !names.some(n => n.toLowerCase() === forceName.toLowerCase())) {
    return { text: `«${forceName}» не в этом мини-диалоге (участники: ${names.join(', ')}).`, card: { name: 'Система' }, info: null, photo: null, system: true };
  }
  if (!mentioned && !forceName) sc.activeIdx = (Math.abs(sc.activeIdx || 0) + 1) % names.length;
  const card = await getCharacter(speakerName);
  const history = sc.messages || [];
  const cmd = normalizeCommand(userText);
  const isImage = IMAGE_COMMANDS.has(cmd) || job?.kind === 'image';
  const shownUser = isImage
    ? (String(userText).replace(/^\/(image|photo|img|фото|картинка)\s*/i, '').trim() || 'пришли селфи')
    : userText;
  const isProactive = job?.kind === 'proactive';
  const needTag = isImage || (!isProactive && PHOTO_MENTION_RE.test(userText));
  const photoCtx = sceneContextForPhoto(st, { mode: 'general', history });
  const contextBlocks = [
    `<SIDE CHAT / отдельная беседа>\nМесто: ${sc.place}; время: ${clock(st)}${sc.title ? `\nТема: ${sc.title}` : ''}\nУчастники: ${names.join(', ')}\nЭта беседа идёт отдельно от общего чата: остальные участники её не слышат.\n</SIDE CHAT>`,
    `<CITY CONTEXT>\n${cityContextForGeneral(st)}\n</CITY CONTEXT>`,
  ].filter(Boolean).join('\n');
  const build = (strict = false) => {
    const msgs = [
      ...(st.charSummaries?.[card.name] || []).map(s => `[[Summary (earlier events, ignore the writing style)]]: ${s}`),
      ...promptHistoryLines(history),
      ...(isProactive ? [] : [`[[Игрок]]: ${shownUser}`]),
    ];
    const directives = [
      `Пиши только от имени ${card.name} в отдельной беседе с ${names.filter(n => n.toLowerCase() !== card.name.toLowerCase()).join(', ') || 'игроком'}.`,
      'Не пиши за игрока и за остальных участников общего чата, не отвечай на команды.',
      'Этот разговор никто кроме перечисленных участников не слышит.',
    ].filter(Boolean).join(' ');
    return buildAiCharInstruction(card, {
      messages: msgs,
      task: needTag ? imageTagTask(card, shownUser, { strict, context: photoCtx })
        : `Your task is to write the next 3 messages in this chat. ${directives}`,
      withImageNote: true,
      extraNote: `Контекст времени и места: ${clock(st)} · ${sc.place}`,
      charStatPrompt: charSynopsis(st, card.name, { extraPartners: names }),
      contextBlocks,
    });
  };
  const startWith = `[[${card.name} (using the REMINDER)]]:`;
  const stopSequences = ['\n\n[[', '\n[['];
  let gen;
  try {
    gen = await generateAi({ instruction: build(false), startWith, stopSequences, label: `🫂 Мини-диалог · ${card.name}` });
  } catch (e) {
    console.warn('Side chat generation failed:', e);
    gen = { text: '', info: null };
  }
  const cleanGenText = t => String(t || '')
    .replace(new RegExp('^\\[\\[' + escapeRe(card.name) + '[^\\]]*\\]\\]:\\s*', 'i'), '')
    .replace(new RegExp('^' + escapeRe(card.name) + ':\\s*', 'i'), '')
    .replace(/\n\[\[[\s\S]*$/, '').trim();
  let reply = cleanGenText(gen?.text);
  recalcAfterMessage(st, gen?.text, { actors: [card.name] });
  let tag = extractImageTag(reply);
  if (!tag && needTag) {
    try {
      const retry = await generateAi({ instruction: build(true), startWith, stopSequences, label: `🫂 Мини-диалог · ${card.name} (маркер)` });
      const retryReply = cleanGenText(retry?.text);
      tag = extractImageTag(retryReply);
      if (tag) { reply = retryReply; gen = { ...gen, info: retry?.info || gen?.info }; }
    } catch (e) { console.warn('Side chat tag retry failed:', e); }
  }
  let photo = null;
  if (tag) {
    const result = await generatePhoto({ prompt: tag.prompt, card, caption: tag.caption || undefined });
    reply = result.text;
    photo = result.photo;
    if (photo && tag.caption) { photo.caption = tag.caption; reply = tag.caption; }
  } else if (isImage) {
    const enriched = photoCtx ? `${photoCtx.replace(/\n/g, '; ')}. ${shownUser}` : shownUser;
    const result = await generatePhoto({ prompt: enriched, card, caption: reply || undefined });
    reply = result.text;
    photo = result.photo;
  }
  if (!reply && !photo) reply = `${card.name}: прости, мысль рассыпалась…`;
  if (!isProactive) {
    const cu = cleanMemoryText(shownUser);
    if (cu) sc.messages.push('Игрок: ' + cu);
  }
  const cr = cleanMemoryText(reply);
  if (cr) sc.messages.push(`${card.name}: ${cr}`);
  if (sc.messages.length > 24) sc.messages.splice(0, sc.messages.length - 24);
  return { text: reply, card, info: gen?.info || null, photo };
}
async function buildGeneralResponse(st, userText, job) {
  setLoreContext(st, 'general', job?.character || '');
  generalNormalize(st);
  const forceName = job?.forceSpeaker ? resolveCharName(st, job.forceSpeaker) : '';
  const atText = forceName ? '' : (String(userText || '').match(/@([^@\n,;!?]+)/)?.[1]?.trim() || '');
  if (atText) {
    const namesByLen = (encounterCast.characters || []).map(c => c.name).sort((a, b) => b.length - a.length);
    const encAt = namesByLen.find(n => new RegExp('^' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+') + '(?=$|[\\s,;.!?])', 'i').test(atText));
    if (encAt) ensureEncounterInGeneral(st, encAt);
  }
  // Персонаж не в локации игрока: в чате он не слышит реплику; доступно только СМС.
  if (atText && Object.keys(charLocationsDefault.locations || {}).length > 0) {
    const known = [...(st.generalParticipants || []), ...(backgroundCast.characters || []).map(c => c.name), ...(encounterCast.characters || []).map(c => c.name), 'Кира', 'София'];
    const target = known.find(n => String(n).toLowerCase() === atText.toLowerCase())
      || known.find(n => atText.toLowerCase().includes(String(n).toLowerCase()) && String(n).length >= 3);
    if (target && !isNearby(st, target)) {
      if (/\b(?:смс|sms|сообщени)/i.test(String(userText))) {
        const body = String(userText).replace(/@[^@\n,;!?]+/, '').replace(/^\s*(?:смс|sms)\s*:?\s*/i, '').trim();
        if (body) return buildSmsResponse(st, target, body, job);
      }
      return {
        text: `${target} сейчас не рядом (${charLocation(st, target)}), а ты в ${st.place} — он/она не слышит этот разговор. Напиши /sms ${target} <текст> или /move ${target} → ${st.place}.`,
        card: { name: 'Система' }, info: null, photo: null, promoted: '', notNearby: true,
      };
    }
  }
  const names = st.generalParticipants;
  let active = st.generalActive.slice();
  let passive = generalPassiveNames(st);
  const cards = [];
  for (const name of names.slice(0, 8)) {
    try { cards.push(await getCharacter(name)); } catch (e) {}
  }
  if (!cards.length) return buildCharacterResponse(st, userText, { ...job, mode: 'character', character: 'Кира' });
  const mentioned = forceName ? cards.find(c => c.name.toLowerCase() === forceName.toLowerCase())
    : cards.find(c => new RegExp('(?:^|[\\s@])' + escapeRe(c.name) + '(?![\\p{L}\\d_])', 'iu').test(String(userText)));
  const blind = generalBlindNames(st).map(n => n.toLowerCase());
  if (forceName && (!mentioned || blind.includes(mentioned.name.toLowerCase()) || !isNearby(st, mentioned.name))) {
    return {
      text: !mentioned ? `«${forceName}» не в составе общего чата — добавьте /genadd ${forceName} или /create ${forceName}.`
        : blind.includes(mentioned.name.toLowerCase()) ? `🙈 ${mentioned.name} не видит игрока: /gensee ${mentioned.name}.`
          : `${mentioned.name} сейчас не рядом (${charLocation(st, mentioned.name)}), а ты в ${st.place} — /move ${mentioned.name} → ${st.place}.`,
      card: { name: 'Система' }, info: null, photo: null, promoted: '', notNearby: true,
    };
  }
  if (mentioned && blind.includes(mentioned.name.toLowerCase())) {
    return {
      text: `🙈 ${mentioned.name} не видит реплики игрока и не отвечает на обращения. Чтобы вернуть видимость и сделать активным: /gensee ${mentioned.name}`,
      card: mentioned, info: null, photo: null, promoted: '', blindHint: true,
    };
  }
  let promoted = '';
  if (mentioned && passive.some(n => n.toLowerCase() === mentioned.name.toLowerCase())) {
    st.generalActive.push(mentioned.name);
    active = st.generalActive.slice();
    passive = generalPassiveNames(st);
    promoted = mentioned.name;
  }
  const activeCards = active.map(n => cards.find(c => c.name.toLowerCase() === n.toLowerCase())).filter(Boolean);
  if (!activeCards.length) {
    return {
      text: `Рядом с тобой в «${st.place}» сейчас никого из участников нет. Те, кто в других локациях, этот разговор не слышат — напиши им /sms <Имя> <текст> или перемести их /move <Имя> → ${st.place}.`,
      card: { name: 'Система' }, info: null, photo: null, promoted: '', notNearby: true,
    };
  }
  const idx = Math.abs(st.generalSpeakerIdx || 0) % activeCards.length;
  const speaker = activeCards.find(c => c.name.toLowerCase() === String(mentioned?.name || '').toLowerCase()) || activeCards[idx];
  if (!activeCards.some(c => c.name.toLowerCase() === String(mentioned?.name || '').toLowerCase())) st.generalSpeakerIdx = (idx + 1) % activeCards.length;
  const rawHistory = getHistory(st, 'general', '');
  const isBlind = blind.includes(speaker.name.toLowerCase());
  const history = relevantToSpeakerHistory(rawHistory, speaker.name, names, isBlind, st);
  if (isBlind) {
    const resp = await buildBlindScenarioReply(st, speaker.name);
    if (resp) {
      const cr = cleanMemoryText(resp.text);
      if (cr) pushGeneralLine(st, `${speaker.name}: ${cr}`, charLocation(st, speaker.name));
      trimGeneralWithLocs(st);
      return { text: resp.text, card: resp.card, history, info: resp.info, photo: null, promoted, blind: true };
    }
  }
  const isProactive = job.kind === 'proactive';
  const cmd = normalizeCommand(userText);
  const isImage = IMAGE_COMMANDS.has(cmd) || job.kind === 'image';
  const shownUser = isImage
    ? (String(userText).replace(/^\/(image|photo|img|фото|картинка)\s*/i, '').trim() || 'пришли селфи')
    : userText;
  const needTag = isImage || (!isProactive && PHOTO_MENTION_RE.test(userText));
  const noPlayerLine = !!job?.noPlayerLine;
  const photoCtx = sceneContextForPhoto(st, { mode: 'general', history: rawHistory });

  const build = (strict = false) => {
    const msgs = [
      ...(st.charSummaries?.[speaker.name] || []).map(s => `[[Summary (earlier events, ignore the writing style)]]: ${s}`),
      ...promptHistoryLines(history),
      ...((isProactive || isBlind || noPlayerLine) ? [] : [`[[Игрок]]: ${shownUser}`]),
    ];
    const loreLine = loreMessageForThread();
    const cityContext = cityContextForGeneral(st);
    const cityBlock = cityContext ? `<CITY CONTEXT>\n${cityContext}\n</CITY CONTEXT>` : '';
    const isActiveSpeaker = active.some(a => a.toLowerCase() === speaker.name.toLowerCase());
    if (isActiveSpeaker) ensureAcquaintance(st, 'Игрок', speaker.name);
    const brief = scenarioBriefFor(st, isActiveSpeaker ? 'active' : 'passive');
    const scenarioBlock = brief ? `<SCENARIO / кратко для перса>\n${brief}\n</SCENARIO>` : '';
    const blindNames = generalBlindNames(st);
    const rosterBlock = `<PARTICIPANTS>\n🗣 ${active.join(', ')}${passive.length ? '\n👀 ' + passive.join(', ') : ''}${blindNames.length ? '\n🙈 ' + blindNames.join(', ') : ''}\n</PARTICIPANTS>`;
    const aroundBlock = st.generalSceneSummary ? `<ЧТО ПРОИСХОДИТ ВОКРУГ (обстановка, без реплик за персов)>\n${st.generalSceneSummary.slice(0, 600)}\n</ЧТО ПРОИСХОДИТ ВОКРУГ>` : '';
    const contextBlocks = [cityBlock, scenarioBlock, rosterBlock, aroundBlock].filter(Boolean).join('\n');
    // Живой контекст последних реплик общего чата: перс слышит других, но это не его личная память.
    const liveContext = liveContextBlock(
      (st.generalMessages || []).slice(-8).filter(l => {
        const colon = l.indexOf(': ');
        const who = colon >= 0 ? l.slice(0, colon) : '';
        return who !== 'Игрок' && who.toLowerCase() !== speaker.name.toLowerCase();
      })
    );
    const task = needTag ? imageTagTask(speaker, shownUser, { strict, context: photoCtx })
      : characterOwnVoiceTask(speaker.name, {
        cityContext, brief,
        extra: isBlind ? 'Ты не видишь и не слышишь игрока — не упоминай его; реагируй только на короткий сценарий.' : '',
      });
    return buildAiCharInstruction(speaker, {
      messages: msgs,
      task,
      withImageNote: true,
      withInitialMessages: false, // в общем чате не подмешиваем личный сценарий старта карточки
      liveContext,
      charStatPrompt: charSynopsis(st, speaker.name, { extraPartners: active }),
      extraNote: `Контекст времени и места: ${clock(st)} · ${st.place}`,
      contextBlocks,
    });
  };
  const startWith = `[[${speaker.name} (using the REMINDER)]]:`;
  const stopSequences = ['\n\n[[', '\n[['];
  let gen = null;
  try {
    let instruction = build(false);
    const meta = (await waitForAiPlugin())({ getMetaObject: true });
    const limit = meta.idealMaxContextTokens ? Math.min(meta.idealMaxContextTokens * 0.9, 7600) : 6800;
    while (meta.countTokens(instruction) > limit && history.length > 4) {
      const dropped = history.splice(0, 4);
      if ((speaker.autoGenerateMemories || 'none') !== 'none') {
        const summary = await summarizeOldLines(dropped, speaker.name);
        if (summary) {
          if (!Array.isArray(st.charSummaries[speaker.name])) st.charSummaries[speaker.name] = [];
          st.charSummaries[speaker.name].push(summary);
          st.charSummaries[speaker.name] = st.charSummaries[speaker.name].slice(-4);
        }
      }
      instruction = build(false);
    }
    gen = await generateAi({ instruction, startWith, stopSequences, label: `Общий чат · ${speaker.name}` });
  } catch (e) {
    console.warn('General chat generation failed:', e);
    gen = { text: '', info: null };
  }
  const cleanGenText = t => String(t || '')
    .replace(new RegExp('^\\[\\[' + escapeRe(speaker.name) + '[^\\]]*\\]\\]:\\s*', 'i'), '')
    .replace(new RegExp('^' + escapeRe(speaker.name) + ':\\s*', 'i'), '')
    .replace(/\n\[\[[\s\S]*$/, '').trim();
  let reply = cleanGenText(gen?.text);
  recalcAfterMessage(st, gen?.text, { actors: [speaker.name] });
  let tag = extractImageTag(reply);
  if (!tag && needTag) {
    try {
      const retry = await generateAi({ instruction: build(true), startWith, stopSequences, label: `Общий чат · ${speaker.name} (маркер)` });
      const retryReply = cleanGenText(retry?.text);
      recalcAfterMessage(st, retry?.text, { actors: [speaker.name] });
      tag = extractImageTag(retryReply);
      if (tag) { reply = retryReply; gen = { ...gen, info: retry?.info || gen?.info }; }
    } catch (e) { console.warn('General chat tag retry failed:', e); }
  }
  let photo = null;
  if (tag) {
    const result = await generatePhoto({ prompt: tag.prompt, card: speaker, caption: tag.caption || undefined });
    reply = result.text;
    photo = result.photo;
    if (photo && tag.caption) photo.caption = tag.caption;
    if (photo && tag.caption) reply = tag.caption;
  } else if (isImage) {
    const enriched = photoCtx ? `${photoCtx.replace(/\n/g, '; ')}. ${shownUser}` : shownUser;
    const result = await generatePhoto({ prompt: enriched, card: speaker, caption: reply || undefined });
    reply = result.text;
    photo = result.photo;
  }
  if (!reply && !photo) reply = `${speaker.name}: прости, мысль рассыпалась…`;
  if (!isProactive && !noPlayerLine) {
    const cu = cleanMemoryText(shownUser);
    if (cu) pushGeneralLine(st, 'Игрок: ' + cu, st.place);
  }
  const cr = cleanMemoryText(reply);
  if (cr) pushGeneralLine(st, `${speaker.name}: ${cr}`, charLocation(st, speaker.name));
  trimGeneralWithLocs(st);
  maybeEncounter(st, { chance: 0.03, announce: true });
  return { text: reply, card: speaker, history, info: gen?.info || null, photo, promoted, blind: isBlind };
}

// Личная СМС-переписка с персонажем, который сейчас не в локации игрока.
async function buildSmsResponse(st, name, body, job) {
  const card = await getCharacter(resolveCharName(st, name));
  const key = String(card.name || name).trim().toLowerCase();
  if (!Array.isArray(st.smsLog[key])) st.smsLog[key] = [];
  const log = st.smsLog[key];
  const loc = charLocation(st, card.name);
  const cleanBody = cleanMemoryText(body);
  ensureAcquaintance(st, 'Игрок', card.name);
  const instruction = [
    `NOTE: In case it's useful here's a description of the **${card.name}** character: ` +
      cleanCardText(trimRoleInstruction(card.description || card.roleInstruction), card.name),
    '\n---\n',
    `Контекст: игрок в «${st.place}», ${card.name} в «${loc}». Это личная СМС-переписка: другие персонажи её не видят и не слышат.`,
    'The messages so far:', '', '<MESSAGES>',
    formatMessagesText([...log.slice(-6), `[[Игрок]]: ${cleanBody}`], card.name), '</MESSAGES>',
    `\nREMINDER for writing ${card.name}'s messages: "${reminderWithBoundaries(card)}"`,
    charSynopsis(st, card.name, { partner: 'Игрок' }),
    '', `>>> TASK: Напиши 1 короткое СМС-сообщение от ${card.name} в ответ на сообщение игрока. Только её реплика, без ремарок и без упоминания других персонажей.`,
  ].filter(Boolean).join('\n').trim();
  const gen = await generateAi({ instruction, startWith: `[[${card.name} (using the REMINDER)]]:`, stopSequences: ['\n\n[[', '\n[['], label: `📱 СМС · ${card.name}` });
  let reply = String(gen?.text || '')
    .replace(new RegExp('^\\[\\[' + escapeRe(card.name) + '[^\\]]*\\]\\]:\\s*', 'i'), '')
    .replace(/\n\[\[[\s\S]*$/, '').trim();
  if (!reply) reply = '…ладно, увидимся.';
  const cleanReply = cleanMemoryText(reply);
  log.push('Игрок: ' + cleanBody);
  log.push(`${card.name}: ${cleanReply}`);
  if (log.length > 16) log.splice(0, log.length - 16);
  pushGeneralLine(st, `📱 СМС · Игрок → ${card.name}: ${cleanBody}`, 'sms:' + key);
  pushGeneralLine(st, `📱 СМС · ${card.name}: ${cleanReply}`, 'sms:' + key);
  recalcAfterMessage(st, cleanReply, { actors: [card.name] });
  return { text: `📱 СМС от ${card.name}: ${reply}`, card, history: null, info: gen?.info || null, photo: null, sms: true };
}

// --- Отдельный сценарный режим: сценарий → участники → ходы сценария / реплики персов ---
function scenarioState(st) {
  if (!st.scenario || typeof st.scenario !== 'object') {
    st.scenario = { text: '', rules: '', userSetup: '', outline: [], participants: [], active: [], activeIdx: 0, stage: 'scenario', messages: [], dialogue: [], leading: '', beats: [], summary: '', summaries: [], sinceSummary: 0, page: 0, place: '' };
  }
  if (typeof st.scenario.rules !== 'string') st.scenario.rules = '';
  if (typeof st.scenario.userSetup !== 'string') st.scenario.userSetup = '';
  if (typeof st.scenario.leading !== 'string') st.scenario.leading = '';
  if (!Array.isArray(st.scenario.outline)) st.scenario.outline = [];
  if (!Array.isArray(st.scenario.participants)) st.scenario.participants = [];
  if (!Array.isArray(st.scenario.active)) st.scenario.active = [];
  if (!Array.isArray(st.scenario.beats)) st.scenario.beats = [];
  if (!Array.isArray(st.scenario.summaries)) st.scenario.summaries = [];
  if (!Array.isArray(st.scenario.messages)) st.scenario.messages = [];
  if (!Array.isArray(st.scenario.dialogue)) st.scenario.dialogue = [];
  if (typeof st.scenario.activeIdx !== 'number') st.scenario.activeIdx = 0;
  if (typeof st.scenario.sinceSummary !== 'number') st.scenario.sinceSummary = 0;
  if (typeof st.scenario.page !== 'number') st.scenario.page = 0;
  return st.scenario;
}
// Строго: кто сейчас в активном чате сцены (присутствует и отвечает), а кто нет.
function scenarioActiveOf(st, sc = scenarioState(st)) {
  const parts = sc.participants || [];
  if (!parts.length) return [];
  const match = n => parts.find(p => p.toLowerCase() === String(n || '').trim().toLowerCase());
  const source = (Array.isArray(sc.active) && sc.active.length) ? sc.active : parts;
  let active = source.map(match).filter(Boolean);
  if (!active.length) active = parts.slice(0, 1);
  sc.active = [...active];
  return active;
}
function scenarioInactiveOf(st, sc = scenarioState(st)) {
  const active = scenarioActiveOf(st, sc).map(n => n.toLowerCase());
  return (sc.participants || []).filter(n => !active.includes(n.toLowerCase()));
}
function scenarioSpeaker(sc, active = null) {
  const list = active || (sc.active?.length ? sc.active : (sc.participants || []));
  return list.length ? list[Math.abs(sc.activeIdx || 0) % list.length] : '';
}
function scenarioButtonState(st) {
  const sc = scenarioState(st);
  const active = scenarioActiveOf(st, sc);
  return {
    stage: sc.stage, participants: sc.participants, active,
    inactive: scenarioInactiveOf(st, sc), speaker: scenarioSpeaker(sc, active),
    candidates: scenarioCandidateChars(st), page: sc.page || 0,
    activeIdx: sc.activeIdx || 0, place: sc.place || st.place,
    rules: sc.rules || '',
    leading: sc.leading || '',
  };
}
function scenarioCandidateChars(st) {
  const out = [];
  const names = [
    'Кира', 'София', '18 image generator 💋 🔥',
    ...(Array.isArray(cfg.characters) ? cfg.characters.map(c => c.name) : []),
    ...Object.keys(cfg.createdCards || {}),
    ...Object.keys(cfg.dynamicCards || {}),
    ...(encounterCast.characters || []).map(c => c.name),
    ...(backgroundCast.characters || []).map(c => c.name),
    ...(peopleLibEntries || []).map(e => e.name),
    ...Object.keys(cfg.dynamicCards || {}),
    ...(st.generalParticipants || []),
    ...(st.customPeople || []).map(p => typeof p === 'string' ? p : p?.name),
    ...(scenarioState(st).participants || []),
  ];
  for (const n of names) {
    if (n && !out.some(x => x.toLowerCase() === String(n).toLowerCase())) out.push(String(n));
  }
  return out;
}
function scenarioExtraNote(st, sc, { brief = false, speaker = '' } = {}) {
  const city = cityContextForGeneral(st);
  const body = brief
    ? [
        sc.userSetup ? `<ЧТО Я ЗАДАЛ(А) ПРО СЦЕНАРИЙ (только мои слова):\n${String(sc.userSetup).slice(0, 400)}\n</ЧТО Я ЗАДАЛ(А) ПРО СЦЕНАРИЙ>` : '',
        `<ЧТО СЕЙЧАС ПРОИСХОДИТ (обстановка, без реплик и действий за других):\n${currentSituationLine(st) || `Место: ${sc.place || st.place}. ${clock(st)}`}\n</ЧТО СЕЙЧАС ПРОИСХОДИТ>`
      ].filter(Boolean).join('\n')
    : `🎬 СЦЕНАРИЙ (задан игроком в начале — единственная основа сюжета, развивай только его, не подменяй и не добавляй новых линий/персонажей/встреч):\n${sc.text || '(сценарий ещё не задан)'}`;
  const active = scenarioActiveOf(st, sc);
  const inactive = scenarioInactiveOf(st, sc);
  const rosterLines = [
    `<АКТИВНЫЙ ЧАТ (присутствуют, видят и слышат всё)>: ${active.join(', ') || '(никого)'}`,
    inactive.length ? `<НЕ В АКТИВНОМ ЧАТЕ (молчат, ничего не знают, не появляются в сцене)>: ${inactive.join(', ')}` : '',
    `Место сцены: ${sc.place || st.place}.`,
    !brief && (sc.outline || []).length ? `<ТЕЗИСНО ЧТО БЫЛО (не повторяй дословно):\n${sc.outline.slice(-10).map((b, i) => `${i + 1}. ${b}`).join(NL)}\n</ТЕЗИСНО ЧТО БЫЛО>` : '',
  ].filter(Boolean).join('\n');
  return [
    !brief && city ? `<CITY CONTEXT> (текущая ситуация в городе — используй, если уместно; не выдумывай новых фактов)\n${city}\n</CITY CONTEXT>` : '',
    body,
    rosterLines,
    `👥 Участники сцены: ${sc.participants.join(', ') || '(не выбраны)'}.${speaker ? ` Отвечаешь ТОЛЬКО ты — ${speaker}.` : ''} Пиши только от своего имени, не пиши реплик, мыслей или действий за других участников, за игрока и за тех, кто не в активном чате.`,
  ].filter(Boolean).join('\n\n');
}
function cleanScenarioText(text, name) {
  return String(text || '')
    .replace(new RegExp('^\\[\\[' + escapeRe(name) + '[^\\]]*\\]\\]:\\s*', 'i'), '')
    .replace(new RegExp('^' + escapeRe(name) + ':\\s*', 'i'), '')
    .replace(/^👥\s*[^:]+:\s*/, '')
    .replace(/\n\[\[[\s\S]*$/, '').trim();
}
// Сценарная память (sc.messages / outline / beats / summary) хранит ТОЛЬКО ходы и сводки ведущего.
// Реплики игрока и персонажей живут отдельно в sc.dialogue и нужны лишь для промта ответа персонажа.
function pushScenario(sc, name, text) {
  const clean = cleanMemoryText(text);
  if (!name || !clean) return;
  if (name === 'Сценарий' || name === 'Сводка') {
    sc.messages.push(`${name}: ${clean}`);
    if (sc.messages.length > 32) sc.messages.splice(0, sc.messages.length - 32);
    if (name === 'Сценарий') {
      const bullet = conciseBeat(clean, 160);
      if (bullet) sc.outline = [...(sc.outline || []), bullet].slice(-14);
    }
    return;
  }
  if (!Array.isArray(sc.dialogue)) sc.dialogue = [];
  sc.dialogue.push(`${name}: ${clean}`);
  if (sc.dialogue.length > 40) sc.dialogue.splice(0, sc.dialogue.length - 40);
}
async function scenarioCardFor(name, st) {
  const cached = cfg.dynamicCards?.[name]?.card;
  if (cached && cached.name.toLowerCase() === String(name).toLowerCase()) return cached;
  const card = await getCharacter(name);
  if (card.name.toLowerCase() === String(name).toLowerCase()) return card;
  const person = findPerson(name, st);
  return {
    ...card, name, reminderMessage: '', initialMessages: [],
    description: person
      ? `${name}, ${person.role || 'житель города'}. Характер: ${person.trait || 'свой'}. Говори от первого лица, кратко и в образе.`
      : card.description || card.roleInstruction,
  };
}
// «Генератор сценария»: придумывает завязку по текущему городу и лору.
// Пишет ДВА шага: 1) «Видно всем:» — что видят все участники; 2) «Правила сценария:» — правила для ведущего.
async function generateScenario(st, job) {
  setLoreContext(st, 'narrator');
  const city = cityContextForGeneral(st);
  const loreLine = loreMessageForThread();
  const locList = (world.locations || []).map(l => l.name).join(', ');
  const idea = String(job?.text || '').replace(/^\/scenario\s+auto\b/i, '').replace(/^\/scen(?:ario|е)?\s*/i, '').trim();
  const candidates = scenarioCandidateChars(st);
  const instruction = [
    'Ты — сценарист («Режиссёр сюжета») ролевой игры «Город».',
    'Напиши сценарий ДВУМЯ ШАГАМИ, строго с двумя метками:',
    'ШАГ 1 — строкой «Видно всем:» и затем 3–5 предложений на русском: обстановка, завязка, конфликт или интрига, чем заняты персонажи и первый шаг истории. Только то, что видят и знают ВСЕ участники. Без реплик, мыслей и действий от имени персонажей и игрока.',
    'ШАГ 2 — строкой «Правила сценария:» и затем правила для ВЕДУЩЕГО: кто определяет кто что с кем когда и как, как считается выполненным задание (участник(и) детально описали что сделали), темп от ненавязчивого знакомства и флирта к нарастанию градуса и полной реализации фетишей к концу, порядок ведения. Правила не являются репликами персонажей и не показываются как текст сцены.',
    'Опирайся на текущее состояние города, не противоречь ему и не выдумывай новых глобальных фактов. Никаких списков, кроме меток двух шагов, строк «Локация:» и «Перемещения:».',
    'ОБЯЗАТЕЛЬНО укажи локацию отдельной строкой «Локация: <название>» (только из списка локаций) и, если персонажи или игрок меняют место, отдельную строку «Перемещения: Имя → Локация; Игрок → Локация». В событии участвуют только те, кто оказался в одной локации; остальные ничего не знают и не реагируют.',
    `Доступные локации: ${locList}.`,
    idea ? `Пожелание игрока: ${idea}` : 'Пожеланий нет — придумай завязку под текущую обстановку.',
    city ? `<CITY CONTEXT>\n${city}\n</CITY CONTEXT>` : '',
    loreLine ? `<LORE>\n${loreLine}\n</LORE>` : '',
    candidates.length ? `Добавленные персонажи: ${candidates.join(', ')}.` : '',
    characterLibraryBrief(st),
    gamesLoreBrief(st, { idea, maxChars: 650 }),
    'Блок <ФЕТИШИ И ИГРЫ> — источник мотивов и игр: возьми 1–2 элемента (или выбранную игру) и сделай их основой завязки в ШАГЕ 1, а в ШАГЕ 2 задай ведущему порядок их постепенного раскрытия; не пересказывай правила целиком.',
  ].filter(Boolean).join('\n\n');
  const gen = await generateAi({ instruction, stopSequences: ['\n\n---'], label: '🎬 Генератор сценария' });
  const raw = String(gen?.text || '').replace(/^\s*(сценарий|завязка)\s*:/i, '').trim();
  const { visible, rules } = parseScenarioTwoStep(raw);
  const text = visible || raw;
  return { text, rules, locations: parseAndApplyLocations(st, text), info: gen?.info || null };
}
// Шаг 2 для вручную введённого сценария: правила для ведущего по видимой завязке.
async function generateScenarioRules(st, visible) {
  setLoreContext(st, 'narrator');
  const instruction = [
    'Ты — режиссёр сюжета ролевой игры «Город». Напиши ПРАВИЛА ДЛЯ ВЕДУЩЕГО к уже заданной видимой завязке: 4–8 коротких пунктов на русском, без заголовков и реплик персонажей.',
    'Правила определяют: кто решает кто что с кем когда и как; что считается выполненным заданием (участник(и) детально описали что сделали); темп от знакомства и флирта к постепенному повышению градуса; порядок раскрытия фетишей/игр к концу; кто в сцене присутствует и кто о чём знает.',
    `Видно всем (шаг 1):\n${visible}`,
    st.place ? `Место: ${st.place}.` : '',
    gamesLoreBrief(st, { maxChars: 400 }),
    '>>> TASK: Только правила для ведущего, без метки «Правила сценария:» и без видимого текста сцены.',
  ].filter(Boolean).join('\n\n');
  const gen = await generateAi({ instruction, stopSequences: ['\n\n---'], label: '📜 Правила сценария' });
  const rules = String(gen?.text || '').replace(/^\s*(?:📜\s*)?правила(?:\s+сценария|\s+для\s+ведущего)?\s*:/i, '').trim().slice(0, 6000);
  return { rules, info: gen?.info || null };
}
async function generateGeneralScenario(st, idea = '') {
  setLoreContext(st, 'narrator');
  const city = cityContextForGeneral(st);
  const loreLine = loreMessageForThread();
  const locList = (world.locations || []).map(l => l.name).join(', ');
  const instruction = [
    'Ты — сценарист («Режиссёр сюжета») ролевой игры «Город».',
    'Напиши ДВА ШАГА, строго с метками:',
    'ШАГ 1 — строкой «Видно всем:» и затем 3–5 предложений на русском: обстановка, завязка, конфликт или интрига, чем заняты участники и первый шаг истории. Только то, что видят все участники, без реплик от имени персонажей и игрока.',
    'ШАГ 2 — строкой «Правила сценария:» и затем правила для ведущего: кто определяет кто что с кем когда и как, когда задание считается выполненным, темп от знакомства к нарастанию градуса и реализации фетишей.',
    'Не добавляй заголовков и списков, кроме меток двух шагов и служебных строк ниже.',
    'В конце при необходимости добавь две отдельные строки: «Всем: ...» (что видно и известно каждому участнику, включая тех, кто не видит игрока) и «Активным: ...» (что знают только активные участники, находящиеся с игроком).',
    'Отдельной последней строкой добавь «Кратко для персов: ...» — 1–2 коротких предложения (до 250 символов) о том, что именно происходит и что нужно делать участникам, без «Всем:/Активным:», локаций и перемещений. Эту краткую версию будут видеть персонажи.',
    'ОБЯЗАТЕЛЬНО укажи локацию отдельной строкой «Локация: <название>» (только из списка локаций) и, если нужно перевести персонажей или игрока, строку «Перемещения: Имя → Локация; Игрок → Локация». Реагируют и знают о разговоре только те, кто в одной локации с игроком; остальные не рядом и не слышат.',
    `Доступные локации: ${locList}.`,
    `Участники общего чата: ${(st.generalParticipants || []).join(', ')}.`,
    idea ? `Пожелание игрока: ${idea}` : 'Пожеланий нет — придумай завязку под текущую обстановку и участников.',
    city ? `<CITY CONTEXT>\n${city}\n</CITY CONTEXT>` : '',
    characterLibraryBrief(st),
    loreLine ? `<LORE>\n${loreLine}\n</LORE>` : '',
    gamesLoreBrief(st, { idea, maxChars: 650 }),
    'Блок <ФЕТИШИ И ИГРЫ> — источник мотивов и игр: возьми 1–2 элемента (или выбранную игру) и сделай их основой задачи, не пересказывая правила целиком; если игра выбрана, задай её первый шаг.',
  ].filter(Boolean).join('\n\n');
  const gen = await generateAi({ instruction, stopSequences: ['\n\n---'], label: '📜 Сценарий общего чата' });
  const raw = String(gen?.text || '').replace(/^\s*(сценарий|задача|завязка)\s*:/i, '').trim();
  const two = parseScenarioTwoStep(raw);
  const visible = two.visible || raw;
  const briefMatch = visible.match(/^\s*Кратко для персов\s*:\s*(.+)$/im);
  const text = visible.replace(/^\s*Кратко для персов\s*:\s*.+$/im, '').trim();
  return { text, brief: makeScenarioBrief(briefMatch?.[1] || text), rules: two.rules, visibility: parseScenarioVisibility(text), locations: syncEventScene(st, text), info: gen?.info || null };
}
// «Генератор событий»: продвигает сценарий на один шаг — конкретное событие / поворот, без реплик персов.
// По образцу «режиссёра сюжета» из базового генератора 8q91f25mcn (storyDirectorInstruction):
// один яркий ход в настоящем времени, фиксированный пассивный фон локации по именам,
// первое предложение = Named + глагол + место, конец = открытый крючок для игрока.
function passiveCastLineForGeneral(st, excludeNames = []) {
  const place = String(st.place || '').toLowerCase().replace(/ё/g, 'е');
  const ex = new Set((excludeNames || []).map(n => String(n).toLowerCase()));
  const all = (backgroundCast.characters || [])
    .filter(c => !ex.has(String(c.name).toLowerCase()))
    .map(c => {
      let w = 0, maxW = 0;
      for (const [k, v] of Object.entries(c.locations || {})) {
        const kk = String(k).toLowerCase().replace(/ё/g, 'е');
        const n = Number(v) || 0;
        maxW = Math.max(maxW, n);
        if (place && (place.includes(kk) || kk.includes(place))) w = Math.max(w, n);
      }
      return { name: c.name, role: String(c.role || '').split(',')[0].trim(), w, maxW };
    });
  // Если для локации нет привязанного фона (например, «Общежитие»), берём
  // постоянный состав из ближайших по весу персонажей, чтобы режиссёр
  // всегда работал с именами из библиотеки, а не выдумывал «прохожих».
  const matched = all.filter(x => x.w > 0);
  const pool = (matched.length ? matched : all).sort((a, b) => (b.w - a.w) || (b.maxW - a.maxW));
  return pool.slice(0, 6)
    .map(r => `${r.name}${r.role ? ` (${r.role})` : ''}`).join('; ');
}
async function generateGeneralEvent(st, idea = '') {
  setLoreContext(st, 'narrator');
  generalNormalize(st);
  const city = cityContextForGeneral(st);
  const loreLine = loreMessageForThread();
  const locList = (world.locations || []).map(l => l.name).join(', ');
  const near = nearbyNames(st);
  const active = generalActiveNames(st);
  const inactive = st.generalParticipants.filter(n => !active.some(a => a.toLowerCase() === n.toLowerCase()));
  const events = (st.generalEventLog || []).slice(-4);
  const recentGeneral = (st.generalMessages || []).slice(-10);
  const passiveCast = passiveCastLineForGeneral(st, st.generalParticipants);
  const instruction = [
    'Ты — режиссёр сюжета текстовой ролевой игры «Город». Твоя задача — написать, что происходит ДАЛЬШЕ: один яркий сюжетный ход в настоящем времени (1–3 абзаца на русском).',
    'Продвинь сценарий, который игрок задал в начале, на ОДИН шаг: событие или поворот, который логично вытекает ИМЕННО из этого сценария и подталкивает участников к следующему действию.',
    'ГЛАВНОЕ ПРАВИЛО: <SCENARIO> — единственная основа сюжета. Не подменяй его, не уводи в другую историю, не придумывай новых персонажей, локаций или встреч сверх заданного. Если сценарий задан, каждое событие должно быть следующим шагом именно его завязки; остальные блоки (<CITY CONTEXT>, <RECENT CHAT>, <LORE>, библиотека персонажей) — только фон и не должны менять заданный сюжет.',
    'Первое предложение — конкретное действие: НАЗВАННЫЙ человек (из «Активный чат / Рядом сейчас», НЕ из «Не в активном чате») + глагол + место. Событие должно либо вклиниться в то, что герои делают сейчас, либо прервать их.',
    'НЕ ПОВТОРЯЙСЯ: сверься с <EVENT LOG> и <ЧТО ПРОИСХОДИТ ВОКРУГ>, не пересказывай уже случившиеся ходы и детали, добавляй новое развитие.',
    'Концы доводи до крючка: обращение к героям, вопрос, угроза или возможность — но не решай за игрока «Игрок» и не пиши за него реплик, мыслей и действий. Не добавляй заголовков, списков и подсказок — только текст события, к которому персонажи смогут отреагировать.',
    'ЗАПРЕЩЕНА вода: нельзя «что-то происходит», «какая-то суета», «шум», «атмосфера», «жизнь кипит», погоду/город без действующего лица. Каждое предложение — проверяемый факт сцены.',
    'Событие происходит с теми, кто РЯДОМ с игроком. ОБЯЗАТЕЛЬНО упомяни по имени хотя бы одного участника из «Рядом сейчас», с которым оно происходит, чтобы он мог сразу отреагировать и дать игроку следующий ход; не уводи всех участников в другую локацию без явной строки «Перемещения». Если сюжет требует смены места, добавь отдельную строку «Локация: <название>» и/или «Перемещения: Имя → Локация; Игрок → Локация».',
    passiveCast ? `ПАССИВНЫЙ ФОН РЯДОМ (${st.place}):\n${passiveCast}\nЭто постоянный состав фона этой локации: вплети 2–4 из них в сцену фоном (они рядом, занимаются своими делами), остальных можно мельком упомянуть, упоминай их ТОЛЬКО по именам из этого списка. Безликих «прохожих», «спортсменов», «бабушек», «толпу» не выдумывай; сами в разговор не вступают, пока к ним не обратятся.` : 'Безликих «прохожих», «толпы» и новых именованных персонажей не выдумывай — только перечисленные выше.',
    st.generalScenario ? `<SCENARIO>\n${cleanMemoryText(st.generalScenario)}\n</SCENARIO>` : '<SCENARIO>Сценарий не задан — двигай текущую ситуацию в городе.</SCENARIO>',
    scenarioRulesBlock(st.generalScenarioRules, 900),
    `Доступные локации: ${locList}. Активный чат / рядом сейчас: ${near.join(', ') || 'никого'}. Место игрока: ${st.place}.`,
    inactive.length ? `<НЕ В АКТИВНОМ ЧАТЕ (не знают и не реагируют, не упоминать как присутствующих)>: ${inactive.join(', ')}` : '',
    st.generalSceneSummary ? `<ЧТО ПРОИСХОДИТ ВОКРУГ (не повторяй дословно)>\n${st.generalSceneSummary}\n</ЧТО ПРОИСХОДИТ ВОКРУГ>` : '',
    events.length ? `<EVENT LOG / что уже произошло>\n${events.map(e => '• ' + e).join('\n')}\n</EVENT LOG>` : '',
    city ? `<CITY CONTEXT>\n${city}\n</CITY CONTEXT>` : '',
    `Участники общего чата: ${st.generalParticipants.join(', ')}.`,
    recentGeneral.length ? `<RECENT CHAT>\n${recentGeneral.join('\n')}\n</RECENT CHAT>` : '',
    loreLine ? `<LORE>\n${loreLine}\n</LORE>` : '',
    gamesLoreBrief(st, {
      idea, maxChars: 360, limit: 1,
      withGame: Boolean(st.activeGame) || /игр|фетиш|а слабо|кинк|случайн|вечеринк/i.test(`${idea} ${st.generalScenario || ''}`),
    }),
    'Если в сценарии или блоке <ФЕТИШИ И ИГРЫ> задана игра, продвигай именно её следующий этап (с чего начать → куда развивать → где предел), не пересказывая правила и не уводя в новую линию.',
    idea ? `Направление от игрока: ${idea}` : '',
  ].filter(Boolean).join('\n\n');
  const gen = await generateAi({ instruction, stopSequences: ['\n\n---'], label: '⚡ Генератор событий' });
  const text = String(gen?.text || '').replace(/^\s*(событие|события|ход)\s*:/i, '').trim().slice(0, 1800);
  const locations = syncEventScene(st, text);
  recalcAfterMessage(st, text, { scene: true });
  return { text, locations, info: gen?.info || null };
}

// /create: генерирует полноценного персонажа из био (фонового или заданного игроком),
// возвращает ему удалённые ранее параметры (таблицу, типаж, фетиши, цели, сценарии)
// и добавляет в активный общий чат.
function parseCreatedCharacterText(raw, fallbackName = '') {
  const fields = {};
  for (const line of String(raw || '').split(/\r?\n/)) {
    const m = line.trim().match(/^([^:]{2,32}):\s*(.+)$/);
    if (!m) continue;
    const key = m[1].trim().toLowerCase().replace(/^[\d.•\-\s]+/, '');
    if (m[2].trim()) fields[key] = m[2].trim();
  }
  const statKeys = {
    похоть: 'lust', раскрепощённость: 'openness', карма: 'karma', похуй: 'indifference',
    желание: 'desire', ревность: 'jealousy', инициатива: 'initiative', краш: 'crush',
  };
  const stats = {};
  const scan = s => {
    for (const m of String(s || '').matchAll(/([А-Яа-яЁё]+)\s*(\d+)\s*\/\s*(\d+)/g)) {
      const field = statKeys[m[1].toLowerCase()];
      if (field) stats[field] = Number(m[2]);
    }
  };
  scan(fields['параметры'] || fields['таблица параметров'] || '');
  for (const [k, v] of Object.entries(fields)) {
    const field = statKeys[k] || (k.startsWith('краш') ? 'crush' : null);
    const num = Number(String(v).match(/\d+/)?.[0]);
    if (field && Number.isFinite(num)) stats[field] = num;
  }
  return { fields, stats, name: fields['имя'] || fallbackName };
}
async function generateCreatedCharacter(st, argText) {
  const raw = String(argText || '').trim();
  const nameHeader = raw.match(/^Имя:\s*([^\n|]+)/i);
  const split = nameHeader ? null : raw.match(/^([^|:]+)(?:[|:]\s*([\s\S]+))?$/);
  const askedName = String(nameHeader ? nameHeader[1] : (split?.[1] || raw || '')).trim().replace(/^@/, '');
  const extraBio = String(nameHeader ? raw : (split?.[2] || '')).trim();
  let entry = findBackground(askedName);
  if (!entry && askedName) {
    const words = askedName.toLowerCase().split(/\s+/);
    entry = (backgroundCast.characters || []).find(c => {
      const n = c.name.toLowerCase();
      return words.length > 1 && n.includes(words[0]) && n.includes(words[words.length - 1]);
    }) || null;
  }
  const name = entry?.name || askedName || 'Новый персонаж';
  const sourceBio = [
    entry ? backgroundCardText(entry.name) : '',
    entry?.sex_type ? `Тип: ${entry.sex_type}` : '',
    entry?.scenarios?.length ? `Сценарии: ${entry.scenarios.join('; ')}` : '',
    entry?.visual_prompt ? `Внешность: ${entry.visual_prompt}` : '',
    extraBio,
  ].filter(Boolean).join('\n');
  const instruction = [
    'Ты — генератор персонажей для NSFW-ролевой игры «Город».',
    `Создай полную карточку персонажа «${name}» на русском строго на основе заданного био, не противоречь ему и не выдумывай глобальных фактов о городе.`,
    'Выведи ТОЛЬКО указанные строки, без markdown-заголовков, списков и пояснений:',
    `Имя: ${name}`,
    'Возраст: <полных лет, обязательно ≥18>',
    'Роль: <кто это, чем занимается>',
    'Типаж: <архетип/типаж персонажа, например «Дикарка», «Холодный охотник», «Стерва-манипулятор»>',
    'Внешность: <детальное описание для генерации фото>',
    'Био: <2–4 предложения о прошлом, образе жизни и мотивах>',
    'Характер: <черты, манеры>',
    'Фетиши: <конкретные фетиши и предпочтения через запятую, согласованные с био>',
    'Стиль речи: <как говорит>',
    `Стиль общения: <выбери ОДИН из списка: ${Object.values(styleBook.styles || {}).map(s => s.name).join(', ')}; можно указать номер или своё точное название, если оно подходит под био>`,
    'Примеры речи: <2–3 живые реплики через « | », в точном стиле общения персонажа>',
    'Цели: <2–4 цели через «; »>',
    'Сценарии: <2–3 завязки через «; »>',
    'Отношения: <связи с игроком и миром>',
    'Промт изображения: <готовый детальный промт на английском для генерации фото/портрета этого персонажа: возраст, внешность, одежда, поза, освещение, фон, стиль>',
    'Параметры: Похоть N/10, Раскрепощённость N/10, Карма N/10, Похуй N/10, Желание N/10, Ревность N/5, Инициатива N/5, Краш N/10',
    'Числа в «Параметры» подбери целыми в указанных диапазонах так, чтобы они точно соответствовали био, типажу и фетишам (Карма 1 — полный отказ от табу, 10 — супер-цензор; Похуй 1 — страх осуждения и следования нормам, 10 — нет границ чужих). Крайние значения (0, 1, 9, 10) ставь редко и только если био прямо этого требует; по умолчанию держи 3–7 (для шкал /5 — 2–4), особенно не ставь 10 для Похоти и Похуя без явного основания.',
    '',
    '<BIO>',
    sourceBio || `Имя: ${name}. Био не задано — придумай взрослого жителя города, соответствующего имени.`,
    '</BIO>',
  ].filter(Boolean).join('\n');
  const gen = await generateAi({ instruction, stopSequences: ['\n\n---'], label: '🎭 Создание персонажа' });
  const { fields, stats } = parseCreatedCharacterText(gen.text, name);
  const origName = entry?.name || name;
  const cardName = uniqueCharKey(st, origName);
  if (cardName !== origName && !cfg.createdCards?.[origName]) cfg.charAliases[origName.toLowerCase()] = cardName;
  const order = ['возраст', 'роль', 'типаж', 'внешность', 'био', 'характер', 'фетиши', 'стиль речи', 'примеры речи', 'цели', 'сценарии', 'отношения'];
  const style = mapCommunicationStyle(fields['стиль общения'] || fields['типаж'] || fields['характер'] || fields['стиль речи']);
  const imagePrompt = String(fields['промт изображения'] || fields['изображение'] || '').trim();
  // Промт генерации изображений хранится прямо в био персонажа.
  if (imagePrompt && fields['био']) fields['био'] = `${fields['био'].trim()}\nПромт изображения: ${imagePrompt}`;
  else if (imagePrompt && !fields['био']) fields['био'] = `Промт изображения: ${imagePrompt}`;
  if (style) {
    fields['стиль общения'] = `${style.name} — ${style.desc}; пример: ${style.ex}`;
    // Полный пример реплики из таблицы стилей переносится в созданного персонажа.
    fields['примеры речи'] = [style.ex, fields['примеры речи']].filter(Boolean).join(' | ');
  }
  const clampStat = (v, lo, hi, def) => Number.isFinite(Number(v)) ? Math.max(lo, Math.min(hi, Math.round(Number(v)))) : def;
  const finalStats = {
    lust: clampStat(stats.lust, 0, 10, entry?.stats?.lust ?? 6),
    openness: clampStat(stats.openness, 0, 10, entry?.stats?.openness ?? 6),
    karma: clampStat(stats.karma, 1, 10, entry?.stats?.karma ?? 5),
    indifference: clampStat(stats.indifference, 1, 10, entry?.stats?.indifference ?? 5),
    desire: clampStat(stats.desire, 0, 10, 6),
    jealousy: clampStat(stats.jealousy, 1, 5, entry?.stats?.jealousy ?? 3),
    initiative: clampStat(stats.initiative, 1, 5, entry?.stats?.initiative ?? 3),
    crush: clampStat(stats.crush, 1, 10, entry?.stats?.crush ?? 6),
  };
  const profileLines = order.filter(k => fields[k]).map(k => `${k[0].toUpperCase() + k.slice(1)}: ${fields[k]}`);
  profileLines.push(
    'ТАБЛИЦА ПАРАМЕТРОВ (внутренний ориентир, не произносить вслух):',
    `🔥 Похоть: ${finalStats.lust}/10; 🗣 Раскрепощённость: ${finalStats.openness}/10; ⚖ Карма: ${finalStats.karma}/10; 🥱 Похуй: ${finalStats.indifference}/10; 💓 Желание: ${finalStats.desire}/10; 💢 Ревность: ${finalStats.jealousy}/5; 🎯 Инициатива: ${finalStats.initiative}/5; 💘 Краш к Игроку: ${finalStats.crush}/10`,
  );
  const description = profileLines.join('\n');
  const visual = imagePrompt || fields['внешность'] || entry?.visual_prompt || '';
  const sampleLine = style?.ex || String(fields['примеры речи'] || '').split('|')[0].replace(/^[«"\s]+/, '').trim() || '';
  const reminder = [CREATED_REMINDER, sampleLine ? `Пример реплики: ${sampleLine.startsWith('«') ? sampleLine : '«' + sampleLine + '»'}` : ''].filter(Boolean).join(' ');
  const card = normalizeCard({
    name: cardName, description, roleInstruction: description,
    reminderMessage: reminder,
    imagePromptPrefix: visual ? visual.replace(/\.$/, '') + '. ' : '',
    imagePrompt: imagePrompt || visual,
    quick: [['🖼️ Фото', '/image селфи']],
  }, cardName);
  if (imagePrompt) card.imagePrompt = imagePrompt;
  st.mode = 'general';
  createFromBackground(st, cardName);
  saveCreatedCard(card);
  charLocation(st, cardName, st.place);
  const row = initCharStats(st, cardName);
  for (const [k, v] of Object.entries(finalStats)) if (k !== 'crush') row[k] = v;
  row.presetApplied = true;
  setCrush(st, cardName, 'Игрок', finalStats.crush);
  generalNormalize(st);
  save();
  const summary = [
    `✅ Сгенерирован и добавлен в общий чат: ${cardName}`,
    fields['возраст'] ? `Возраст: ${fields['возраст']}${fields['роль'] ? ' · ' + fields['роль'] : ''}` : '',
    fields['типаж'] ? `Типаж: ${fields['типаж']}` : '',
    style ? `Стиль общения: ${style.name} — ${style.desc}\nПример: ${style.ex}` : '',
    fields['фетиши'] ? `Фетиши: ${fields['фетиши']}` : '',
    imagePrompt ? `Промт изображения сохранён в био: ${imagePrompt.slice(0, 120)}${imagePrompt.length > 120 ? '…' : ''}` : '',
    `Таблица параметров: 🔥${finalStats.lust} 🗣${finalStats.openness} ⚖${finalStats.karma} 🥱${finalStats.indifference} 💓${finalStats.desire} 💢${finalStats.jealousy}/5 🎯${finalStats.initiative}/5 💘${finalStats.crush}/10`,
    `Локация: ${charLocation(st, cardName)} (рядом с игроком). Кнопка «💬 ${cardName}» или /gensay ${cardName} — дать ход; /char ${cardName} — личный чат.`,
    '',
    generalRosterText(st),
  ].filter(Boolean).join('\n');
  return { text: summary, card, info: gen?.info || null };
}
// Реплика «слепого» участника: он видит только сообщения сценария/событий и ничего из чата.
async function buildBlindScenarioReply(st, name = '') {
  setLoreContext(st, 'general', name);
  generalNormalize(st);
  const target = st.generalBlind.find(p => !name || p.toLowerCase() === name.toLowerCase()) || st.generalBlind[0];
  if (!target) return null;
  const card = await getCharacter(target);
  const brief = scenarioBriefFor(st, 'blind');
  const instruction = [
    `NOTE: In case it's useful here's a description of the **${card.name}** character: ` +
      cleanCardText(trimRoleInstruction(card.description || card.roleInstruction), card.name),
    '\n---\n',
    `<CITY CONTEXT>\n${cityContextForGeneral(st)}\n</CITY CONTEXT>`,
    brief ? `<SCENARIO / кратко для перса>\n${brief}\n</SCENARIO>` : '',
    'The messages so far:', '', '<MESSAGES>',
    ...(brief ? ['Сценарий: ' + brief] : []),
    '</MESSAGES>',
    charSynopsis(st, card.name, { withRelation: false }),
    '',
    `\nREMINDER for writing ${card.name}'s messages: "${reminderWithBoundaries(card)}"`,
    '', `>>> TASK: Напиши 1 короткую реплику/действие от имени ${card.name}, исходя только из короткого сценария выше. Ты НЕ видишь игрока, его реплик и переписки других персонажей — не упоминай игрока, не отвечай ему и не придумывай того, чего нет в сценарии. Не пиши за других персонажей.`,
  ].filter(Boolean).join('\n').trim();
  const gen = await generateAi({ instruction, startWith: `[[${card.name} (using the REMINDER)]]:`, stopSequences: ['\n\n[[', '\n[['], label: `🙈 Сценарий · ${card.name}` });
  const reply = String(gen?.text || '').replace(new RegExp('^\\[\\[' + escapeRe(card.name) + '[^\\]]*\\]\\]:\\s*', 'i'), '').replace(/\n\[\[[\s\S]*$/, '').trim();
  return { text: reply || `${card.name} молча смотрит в окно.`, card, info: gen?.info || null };
}
// Убираем повторяющиеся строки внутри одного блока, не вырезая текст других блоков
// (иначе дословная инструкция ведущего или правила могут потерять строки, совпавшие со сценарием).
function scenarioDedupeLines(raw, max = 1600) {
  const lines = [];
  const local = new Set();
  for (const line of String(raw || '').split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    const norm = t.toLowerCase()
      .replace(/^\s*(?:\[?system\]?\s*:?\s*)?(?:\d+[.)]\s*|[-—•]\s*)/i, '')
      .replace(/\s+/g, ' ').trim();
    if (norm.length < 2 || local.has(norm)) continue;
    local.add(norm);
    lines.push(t);
  }
  return lines.join('\n').slice(0, max).trim();
}
// Ход «Сценария»: ОДИН новый шаг в настоящем времени, только сцена/обстановка/событие вокруг,
// без повторов и без реплик/действий за персонажей (кроме речи ведущей по её инструкции).
async function buildScenarioNarrator(st, { direction = '' } = {}) {
  setLoreContext(st, 'narrator');
  const sc = scenarioState(st);
  const active = scenarioActiveOf(st, sc);
  const inactive = scenarioInactiveOf(st, sc);
  const place = sc.place || st.place;
  const passiveCast = passiveCastLineForGeneral(st, [...sc.participants, 'Игрок']);
  const beats = (sc.beats || []).slice(-6);
  const hist = promptHistoryLines(sc.messages).slice(-10);
  const lead = await getScenarioLeadingCard(sc.leading || st.gmLeading);
  const visible = scenarioDedupeLines(sc.text, 1200);
  const rules = scenarioDedupeLines(sc.rules, 1200);
  const leadText = lead ? scenarioDedupeLines([
    lead.roleInstruction || '',
    lead.reminderMessage || '',
    lead.generalWritingInstructions || '',
  ].join('\n'), 2400) : '';
  const leadBlock = lead && leadText
    ? `<ИНСТРУКЦИЯ ВЕДУЩЕГО «${lead.name}» (дословно)>\n${leadText}\n</ИНСТРУКЦИЯ ВЕДУЩЕГО>` : '';
  const instruction = [
    `Ты — сценарист и реальная ведущая события текстовой ролевой игры «Город». Ты пишешь ОДИН новый ход сцены в настоящем времени, от первого лица, на русском: 1–3 коротких абзаца. Ты не сухой диспетчер — ты живая распорядительница вечера: держишь листок с именами, зачитываешь пару, формулируешь задание, подаёшь сигнал и ждёшь, пока участники опишут, что именно сделали.

Если сцена — это событие, ты отталкиваешься только от правил события и предыдущих ходов. Не выдумываешь новые правила на ходу, не отменяешь рамки, не расширяешь согласие. Продвигаешь события по факту: объявляешь новый этап, смену локации, новое задание, сигнал. Говоришь прямо и конкретно, но не канцеляритом: «Так, листок у меня в руке. На бумажке имена — Алина и Максим. Ваше задание…» После задания ты не пишешь за них — ты оставляешь паузу и ждёшь детального описания действий.

Первое предложение — проверяемый факт обстановки: место, свет, звуки, предметы, движение. Без воды вроде «что-то происходит», «какая-то суета», «атмосфера». При смене места добавляй отдельной строкой «Локация: <название>» и/или «Перемещения: Имя → Локация».

Ты имеешь право:
— описывать обстановку и движение события;
— говорить от первого лица как ведущая: правила, задания, сигналы, вопросы, команды;
— держать листок с именами, зачитывать пару и давать конкретное задание;
— объявлять этапы и продвигать события по факту;
— принимать решение, сработал ли заход, исходя из динамики сцены;
— ждать, пока участники подробно опишут свои действия, и не засчитывать короткие ответы и автоматические действия.

Ты НЕ имеешь права:
— писать реплики, диалоги, мысли, чувства, намерения или действия за других персонажей;
— писать за игрока;
— повторять уже бывшие действия, фразы, детали и повороты;`,
    `<АКТИВНЫЙ ЧАТ>: ${active.join(', ') || '(никого)'}`,
    inactive.length ? `<НЕ В АКТИВНОМ ЧАТЕ (не появляются, ничего не знают)>: ${inactive.join(', ')}` : '',
    `Место: ${place}. Время: день ${st.day || 1}, ${String(st.hour ?? 14)}:00.`,
    passiveCast ? `ПАССИВНЫЙ ФОН РЯДОМ (${place}): ${passiveCast}\n(только статичная обстановка, без реплик, действий и выдуманных имён)` : '',
    visible ? `<СЦЕНАРИЙ (основа)>\n${visible}\n</СЦЕНАРИЙ>` : '',
    rules ? `<ПРАВИЛА СЦЕНАРИЯ (для ведущего)>\n${rules}\n</ПРАВИЛА СЦЕНАРИЯ>` : '',
    leadBlock,
    gamesLoreBrief(st, { idea: direction, maxChars: 300, limit: 1, withGame: Boolean(st.activeGame) || /игр|фетиш|а слабо|кинк|случайн/i.test(sc.text || '') }),
    (sc.outline || []).length ? `<ТЕЗИСНО ЧТО БЫЛО:\n${sc.outline.slice(-8).map((b, i) => `${i + 1}. ${b}`).join(NL)}\n</ТЕЗИСНО ЧТО БЫЛО>` : '',
    beats.length ? `<ПРЕДЫДУЩИЕ ХОДЫ (НЕ ПОВТОРЯЙ):\n${beats.map((b, i) => `${i + 1}. ${b}`).join('\n')}\n</ПРЕДЫДУЩИЕ ХОДЫ>` : '',
    sc.summary ? `<ЧТО ПРОИСХОДИТ ВОКРУГ:\n${sc.summary}\n</ЧТО ПРОИСХОДИТ ВОКРУГ>` : '',
    hist.length ? `<ПОСЛЕДНИЕ СООБЩЕНИЯ (только контекст, не повторяй реплики и не пиши за персонажей):\n${formatMessagesText(hist, 'Сценарий')}\n</ПОСЛЕДНИЕ СООБЩЕНИЯ>` : '',
    `>>> TASK: Один новый ход сцены (без реплик и действий за персонажей).${direction ? ` Направление: ${direction}` : ''}`,
  ].filter(Boolean).join('\n').trim();
  const gen = await generateAi({ instruction, stopSequences: ['\n\n[[', '\n[['], label: '🎬 Сценарий · ход' });
  const text = cleanScenarioText(gen?.text, 'Сценарий');
  if (text) {
    recalcAfterMessage(st, text, { scene: true });
    pushScenario(sc, 'Сценарий', text);
    sc.beats = [...(sc.beats || []), text.slice(0, 420)].slice(-12);
    const bullet = conciseBeat(text, 160);
    if (bullet && !(sc.outline || []).includes(bullet)) sc.outline = [...(sc.outline || []), bullet].slice(-14);
    const loc = parseAndApplyLocations(st, text);
    if (loc.length) sc.place = st.place;
    sc.sinceSummary = (sc.sinceSummary || 0) + 1;
  }
  maybeEncounter(st, { chance: 0.03, mode: 'scenario' });
  return { text: text || 'Сценарий не ответил — попробуйте ещё раз.', info: gen?.info || null };
}
// Иногда чат сам делает короткую сводку «что происходит вокруг» — без реплик и действий за персонажей.
async function buildSceneSummary(st, mode = 'scenario') {
  setLoreContext(st, 'narrator');
  const isSc = mode === 'scenario';
  const sc = isSc ? scenarioState(st) : null;
  const active = isSc ? scenarioActiveOf(st, sc) : generalActiveNames(st);
  const inactive = isSc ? scenarioInactiveOf(st, sc) : st.generalParticipants.filter(n => !active.some(a => a.toLowerCase() === n.toLowerCase()));
  const source = isSc
    ? [...(sc.beats || []).slice(-6), ...(sc.outline || []).slice(-6), ...(sc.messages || []).slice(-6), ...(sc.summary ? [sc.summary] : [])]
    : [...(st.generalEventLog || []).slice(-4), ...(st.generalMessages || []).slice(-6)];
  const prev = isSc ? sc.summary : st.generalSceneSummary;
  const instruction = [
    'Ты — суммаризатор текущей сцены ролевой игры «Город». Напиши 2–3 коротких предложения «что происходит вокруг» на настоящий момент.',
    'ТОЛЬКО обстановка, место, время и уже случившиеся проверяемые факты. ЗАПРЕЩЕНО писать реплики, мысли, чувства, намерения или действия за персонажей и за игрока; не придумывай новых событий и не добавляй цензурных или мета-комментариев.',
    `Активный чат: ${active.join(', ') || '(никого)'}.${inactive.length ? ` Не в активном чате (не упоминать): ${inactive.join(', ')}.` : ''}`,
    `Место: ${isSc ? (sc.place || st.place) : st.place}.`,
    isSc ? `🎬 Сценарий (кратко): ${makeScenarioBrief(sc.text || '')}` : (st.generalScenario ? `🎬 Сценарий (кратко): ${makeScenarioBrief(st.generalScenario)}` : ''),
    scenarioRulesBlock(isSc ? sc.rules : st.generalScenarioRules, 400),
    prev ? `<ПРЕДЫДУЩАЯ СВОДКА (не повторяй дословно)>\n${prev}\n</ПРЕДЫДУЩАЯ СВОДКА>` : '',
    '<ЧТО УЖЕ ПРОИЗОШЛО>',
    source.length ? source.join('\n').slice(-2600) : '(пока тихо)',
    '</ЧТО УЖЕ ПРОИЗОШЛО>',
    '>>> TASK: Краткая сводка «что происходит вокруг» (2–3 предложения, без имён реплик и действий от персонажей).',
  ].filter(Boolean).join('\n\n');
  const gen = await generateAi({ instruction, stopSequences: ['\n\n---'], label: '🌫 Сводка сцены' });
  const text = cleanMemoryText(gen?.text || '').slice(0, 900);
  if (!text) return null;
  if (isSc) {
    sc.summary = text;
    sc.summaries = [...(sc.summaries || []), text].slice(-3);
    sc.sinceSummary = 0;
    pushScenario(sc, 'Сводка', text);
  } else {
    st.generalSceneSummary = text;
    st.generalSinceSummary = 0;
    if (!Array.isArray(st.generalEventLog)) st.generalEventLog = [];
    st.generalEventLog.push('Сводка: ' + text);
    st.generalEventLog = st.generalEventLog.slice(-12);
    if (!Array.isArray(st.messages)) st.messages = [];
    st.messages.push('🌫 ' + text);
    if (st.messages.length > 60) st.messages = st.messages.slice(-60);
  }
  return { text, info: gen?.info || null };
}
async function maybeScenarioSummary(st) {
  const sc = scenarioState(st);
  if ((sc.sinceSummary || 0) >= 6) return buildSceneSummary(st, 'scenario');
  return null;
}
async function maybeGeneralSummary(st) {
  st.generalSinceSummary = (Number(st.generalSinceSummary) || 0) + 1;
  if (st.generalSinceSummary >= 4) return buildSceneSummary(st, 'general');
  return null;
}
// Ответ одного актуального персонажа в сценарии (или КАЖДОГО активного по очереди при multiple).
// Каждый ход генерируется отдельным изолированным промтом: в промт идёт только карточка
// текущего говорящего, чтобы не перегружать память всеми персонажами сразу.
async function buildScenarioReplies(st, userText, job) {
  setLoreContext(st, 'scenario_reply', job?.character || '');
  const sc = scenarioState(st);
  const isMulti = job?.kind === 'scenmulti';
  const isCmd = /^\/(scenreply|scenmulti|scennext|далее|next|следующий|шаг)\b|^\(ответ от имени/i.test(String(userText || '').trim());
  const shownUser = cleanMemoryText(isCmd ? '' : userText);
  const active = scenarioActiveOf(st, sc);
  if (!active.length) return { text: 'Нет активных участников чата — включите хотя бы одного: /scenactive Имя', sender: '', senderLabel: '', info: null, photo: null, system: true };
  const names = active;
  const needTag = PHOTO_MENTION_RE.test(String(userText || '')) || job?.kind === 'image';
  const mention = names.find(n => new RegExp('(?:^|[\\s@])' + escapeRe(n) + '(?![\\p{L}\\d_])', 'iu').test(String(userText || '')));
  const forced = job?.forceSpeaker || job?.scenario?.forceSpeaker;
  const forcedName = forced && names.find(n => n.toLowerCase() === String(forced).toLowerCase());
  const start = forcedName ? names.indexOf(forcedName) : mention ? names.indexOf(mention) : Math.abs(sc.activeIdx || 0) % names.length;
  const order = isMulti ? names.map((_, i) => names[(start + i) % names.length]) : [names[start]];
  if (shownUser) pushScenario(sc, 'Игрок', shownUser);

  const lines = [];
  const infos = [];
  let photo = null, sender = '', senderLabel = '';
  for (const name of order) {
    const card = await scenarioCardFor(name, st);
    // В память персонажа сцены не попадают: полный текст сценария, ходы рассказчика и чужие реплики.
    // Остаются только слова игрока, собственные реплики и краткая текущая ситуация (в extraNote).
    const msgs = promptHistoryLines((sc.dialogue || []).filter(l => {
      if (/^Сценарий:/i.test(l)) return false;
      const colon = l.indexOf(': ');
      const who = colon >= 0 ? l.slice(0, colon) : '';
      return !who || who === 'Игрок' || who.toLowerCase() === name.toLowerCase();
    }).slice(-10));
    // Живой контекст хода (последние реплики ВСЕХ + ход ведущего) — только чтобы персонаж
    // слышал, что только что сказали, и отвечал на это, а не на старые команды игрока.
    // В личную память персонажа (sc.dialogue/lore/charSummaries) это НЕ записывается.
    const liveContext = liveContextBlock([
      ...(sc.messages || []).filter(l => /^Сценарий:/i.test(l)).slice(-2),
      ...(sc.dialogue || []).slice(-10).filter(l => {
        const colon = l.indexOf(': ');
        const who = colon >= 0 ? l.slice(0, colon) : '';
        return who !== 'Игрок' && who.toLowerCase() !== name.toLowerCase();
      }).slice(-8),
    ]);
    const photoCtx = sceneContextForPhoto(st, { mode: 'scenario', history: sc.messages });
    const extraPartners = names.filter(n => n.toLowerCase() !== name.toLowerCase()).slice(0, 1);
    // Промт сценарного персонажа собирается ТАК ЖЕ, как в общем чате:
    // те же блоки, та же директива «персонаж пишет сам за себя», тот же liveContext.
    const cityContext = cityContextForGeneral(st);
    const cityBlock = cityContext ? `<CITY CONTEXT>\n${cityContext}\n</CITY CONTEXT>` : '';
    const brief = makeScenarioBrief(sc.userSetup || sc.text || '').slice(0, 480);
    const scenarioBlock = brief ? `<SCENARIO / кратко для перса>\n${brief}\n</SCENARIO>` : '';
    const inactive = scenarioInactiveOf(st, sc);
    const rosterBlock = `<PARTICIPANTS>\n🗣 ${active.join(', ')}${inactive.length ? '\n👀 ' + inactive.join(', ') : ''}\n</PARTICIPANTS>`;
    const aroundBlock = sc.summary ? `<ЧТО ПРОИСХОДИТ ВОКРУГ (обстановка, без реплик за персов)>\n${sc.summary.slice(0, 600)}\n</ЧТО ПРОИСХОДИТ ВОКРУГ>` : '';
    const contextBlocks = [cityBlock, scenarioBlock, rosterBlock, aroundBlock].filter(Boolean).join('\n');
    const build = (strict = false) => buildAiCharInstruction(card, {
      messages: msgs,
      task: needTag ? imageTagTask(card, shownUser || 'пришли селфи', { strict, context: photoCtx })
        : characterOwnVoiceTask(card.name, { cityContext, brief }),
      withImageNote: needTag,
      withInitialMessages: false, // в сценарии не подмешиваем личный старт карточки и её инструкции «сохранять в лор»
      liveContext,
      charStatPrompt: charSynopsis(st, card.name, { partner: 'Игрок', extraPartners }),
      extraNote: `Контекст времени и места: ${clock(st)} · ${sc.place || st.place}`,
      contextBlocks,
    });
    const startWith = `[[${card.name} (using the REMINDER)]]:`;
    const stopSequences = ['\n\n[[', '\n[['];
    let gen = await generateAi({ instruction: build(false), startWith, stopSequences, label: `Сценарий · ${card.name}` });
    let reply = cleanScenarioText(gen?.text, card.name);
    recalcAfterMessage(st, reply, { actors: [card.name] });
    let tag = extractImageTag(reply);
    if (!tag && needTag) {
      try {
        const retry = await generateAi({ instruction: build(true), startWith, stopSequences, label: `Сценарий · ${card.name} (маркер)` });
        const retryReply = cleanScenarioText(retry?.text, card.name);
        recalcAfterMessage(st, retryReply, { actors: [card.name] });
        tag = extractImageTag(retryReply);
        if (tag) { reply = retryReply; gen = { ...gen, info: retry?.info || gen?.info }; }
      } catch (e) { console.warn('Scenario tag retry failed:', e); }
    }
    if (tag) {
      const result = await generatePhoto({ prompt: tag.prompt, card, caption: tag.caption || undefined });
      reply = result.text;
      photo = result.photo;
      if (photo && tag.caption) { photo.caption = tag.caption; reply = tag.caption; }
    } else if (isMulti && needTag && !photo) {
      reply = reply || '...';
    }
    if (!reply && !photo) reply = 'прости, мысль рассыпалась…';
    pushScenario(sc, card.name, reply);
    lines.push(`${isMulti ? '👥 ' : ''}${card.name}: ${reply}`);
    if (gen?.info) infos.push(gen.info);
    if (!sender) { sender = card.name; senderLabel = card.name; }
    sc.sinceSummary = (sc.sinceSummary || 0) + 1;
  }
  const lastIdx = active.findIndex(n => n.toLowerCase() === order[order.length - 1].toLowerCase());
  sc.activeIdx = (Math.max(0, lastIdx) + 1) % active.length;
  const sum = await maybeScenarioSummary(st);
  if (sum?.text) lines.push(`🌫 Сводка: ${sum.text}`);
  maybeEncounter(st, { chance: 0.03, mode: 'scenario' });
  return {
    text: lines.join('\n\n'),
    sender: isMulti ? '' : sender,
    senderLabel: isMulti ? '' : senderLabel,
    info: infos.length ? {
      ...(infos[0] || {}),
      instruction: [...infos.map(i => i.instruction).filter(Boolean), ...(sum?.info?.instruction ? [sum.info.instruction] : [])].join('\n\n---\n\n'),
      label: isMulti ? `🎭 Все ответят · ${order.join(', ')}` : `Сценарий · ${sender}`,
    } : null,
    photo,
  };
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
  cfg.feed.push({ ...entry, id: crypto.randomUUID(), ts: Date.now() });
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
    const delBtn = document.createElement('button');
    delBtn.className = 'delMsgBtn';
    delBtn.textContent = '🗑';
    delBtn.title = 'Удалить это сообщение из ленты и истории';
    delBtn.onclick = () => deleteFeedItem(item.id);
    meta.append(delBtn);
    d.append(meta);
    const body = document.createElement('div');
    body.textContent = item.sender ? `${item.sender}: ${item.text}` : item.text;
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

function deleteFeedItem(id) {
  const idx = cfg.feed.findIndex(x => x.id === id);
  if (idx < 0) return;
  const item = cfg.feed[idx];
  if (item.tgMessageId || item.tgUserMessageId) {
    if (cfg.connected && cfg.workerUrl && cfg.bridgeToken) {
      apiFetch(cfg.workerUrl.replace(/\/$/, '') + '/api/delete', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + cfg.bridgeToken },
        body: JSON.stringify({ chatId: item.chatId || cfg.lastChatId, botMessageId: item.tgMessageId, userMessageId: item.tgUserMessageId }),
      }).catch(e => console.warn('Delete in Telegram failed:', e));
    }
  }
  cfg.feed.splice(idx, 1);
  // Убираем из памяти диалога, чтобы удалённая реплика не уходила модели.
  const text = cleanMemoryText(item.text || '');
  if (text) {
    const st = getWorld(item.chatId || cfg.lastChatId);
    for (const arr of [st.messages, st.generalMessages, st.scenario?.messages, ...Object.values(st.charMessages || {})]) {
      for (let i = (arr || []).length - 1; i >= 0; i--) {
        const line = String(arr[i] || '');
        const content = cleanMemoryText(line.includes(': ') ? line.slice(line.indexOf(': ') + 2) : line);
        if (content === text) arr.splice(i, 1);
      }
    }
  }
  save();
  renderFeed();
}

// Удаление из памяти диалога по сообщениям, удалённым в Telegram (задача kind:'forget').
function applyForget(job) {
  const st = getWorld(job.chatId);
  const ids = new Set((job.forget || []).map(f => f.messageId).filter(Boolean));
  if (ids.size) cfg.feed = cfg.feed.filter(e => !ids.has(e.tgMessageId) && !ids.has(e.tgUserMessageId));
  for (const f of job.forget || []) {
    const mode = f.mode || 'city';
    const hist = getHistory(st, mode === 'scenario' ? 'scenario' : mode, f.character || st.character || '');
    const u = cleanMemoryText(f.userText || '');
    const r = cleanMemoryText(f.replyText || '');
    for (let i = hist.length - 1; i >= 0; i--) {
      const line = String(hist[i] || '');
      const text = line.includes(': ') ? line.slice(line.indexOf(': ') + 2) : line;
      if ((u && text === u) || (r && text === r)) hist.splice(i, 1);
    }
  }
  save();
  renderFeed();
  renderState();
}

function renderState() {
  const st = getWorld(cfg.lastChatId);
  $('modeEl').textContent = st.mode === 'general'
    ? `👥 Общий чат: 🗣 ${generalActiveNames(st).join(', ')}${generalPassiveNames(st).length ? ' · 👀 ' + generalPassiveNames(st).join(', ') : ''}${st.sideChat ? ` · 🫂 мини: ${st.sideChat.participants.join(', ')}` : ''}`
    : st.mode === 'scenario' ? `🎬 Сценарий · ${(() => { const sc = scenarioState(st); return sc.stage === 'running' ? (sc.participants[sc.activeIdx % Math.max(1, sc.participants.length)] || sc.participants.join(', ')) : sc.stage; })()}`
    : st.mode === 'character' ? `💬 ${st.character || 'персонаж'}` : '🏙️ Город';
  $('sectionEl').textContent = SECTIONS[st.section]?.title || st.section;
  $('timeEl').textContent = clock(st);
  $('placeEl').textContent = st.place;
  $('dialogEl').textContent = st.dialog ? `${st.dialog.participants.join(', ')} @ ${st.dialog.place || st.place}` : 'не открыт';
  $('worldEl').textContent = `${world.locations.length} локаций · ${allPeople(st).length} жителей · ${world.events.length} событий`;
  $('loreEl').textContent = `${(st.lore || []).length + loadSavedLoreEntries().length} записей · лор читают все персонажи`;
  statsEnsure(st);
  initializeCast(st);
  $('pointsEl').textContent = pointsCompactLine(st);
  $('relationsEl').textContent = `${Object.values(st.generalRelations || {}).reduce((s, row) => s + Object.keys(row || {}).length, 0)} знакомых связей · статус/симпатия/краш по персу`;
  if ($('sideEl')) $('sideEl').textContent = st.sideChat ? `🫂 ${st.sideChat.participants.join(', ')} @ ${st.sideChat.place}${st.sideChat.title ? ` · ${st.sideChat.title}` : ''}` : 'не активен';
  const chips = $('sectionChipsEl');
  chips.replaceChildren();
  for (const [label, cmd] of [
    ['🏙️ Город', '/city'], ['💬 Кира', '/char Кира'], ['💬 София', '/char София'],
    ['👥 Общий чат', '/general'],
    ['🎬 Сценарий', '/scenario'],
    ['🆕 Новый диалог', '/new'], ['🔄 Обновить перса', '/refreshchar'], ['📚 Лор', '/lore'],
    ...(st.sideChat ? [['↩️ Выйти из мини-диалога', '/sideend']] : []),
  ]) {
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
  const list = buttons || (st.mode === 'general'
    ? deriveButtons({ section: 'char', mode: 'general', text: st.lastResponse || '', state: generalButtonState(st) })
    : st.mode === 'scenario'
      ? deriveButtons({
        section: 'scenario', mode: 'scenario', text: st.lastResponse || '',
        state: scenarioButtonState(st),
      })
    : st.mode === 'character'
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

// "/as Имя <текст>" — отправить реплику от имени персонажа в сценарии или общем чате.
// Подпись в Telegram и ленте — только имя персонажа, без «Общий чат» / «Сценарий».
function asGeneralTarget(st, arg) {
  const known = [...new Set([
    ...(st.generalParticipants || []),
    ...Object.keys(cfg.createdCards || {}),
    ...(backgroundCast.characters || []).map(c => c.name),
    ...(encounterCast.characters || []).map(c => c.name),
    'Кира', 'София',
  ])].filter(Boolean);
  const found = takeNameFromArg(arg, known);
  if (found.name && !st.generalParticipants.some(n => n.toLowerCase() === found.name.toLowerCase())) {
    st.generalParticipants.push(found.name);
    if (!st.generalActive.some(n => n.toLowerCase() === found.name.toLowerCase())) st.generalActive.push(found.name);
  }
  return found;
}
async function sendAsCharacterLine(job, { isTest = false, tag = 'Telegram' } = {}) {
  const st = getWorld(job.chatId);
  const userText = String(job.text || '').trim();
  const arg = commandArg(userText);
  const mode = job.mode || st.mode || 'general';
  const sc = scenarioState(st);
  let pool;
  if (mode === 'scenario') {
    sc.stage = 'running';
    if (!sc.participants.length) sc.participants = [...(st.generalParticipants || [])];
    pool = scenarioActiveOf(st, sc).length ? scenarioActiveOf(st, sc) : sc.participants;
  } else {
    generalNormalize(st);
    pool = (st.generalActive || []).length ? st.generalActive : st.generalParticipants;
  }
  const { name: known, rest } = mode === 'scenario'
    ? takeNameFromArg(arg, pool.length ? pool : sc.participants)
    : asGeneralTarget(st, arg);
  const body = cleanMemoryText(rest);
  let buttons;
  if (!known || !body) {
    st.lastResponse = `Укажите: /as ${(pool[0] || st.generalParticipants[0] || 'Кира')} <реплика от её имени>`;
    st.section = mode;
    buttons = deriveButtons({ section: mode, mode, text: st.lastResponse, state: mode === 'scenario' ? scenarioButtonState(st) : generalButtonState(st) });
    addFeed({ kind: 'sys', tag: '🎭 От имени', text: st.lastResponse, chatId: job.chatId });
    save();
    return;
  }
  if (mode === 'scenario') {
    pushScenario(sc, known, body);
    const active = scenarioActiveOf(st, sc);
    const idx = active.findIndex(n => n.toLowerCase() === known.toLowerCase());
    if (idx >= 0) sc.activeIdx = (idx + 1) % active.length;
  } else {
    pushGeneralLine(st, `${known}: ${body}`, charLocation(st, known));
    const active = st.generalActive.length ? st.generalActive : st.generalParticipants.slice(0, 1);
    if (!active.some(n => n.toLowerCase() === known.toLowerCase())) active.push(known);
    st.generalActive = active;
    const idx = active.findIndex(n => n.toLowerCase() === known.toLowerCase());
    if (idx >= 0) st.generalSpeakerIdx = (idx + 1) % active.length;
  }
  st.lastResponse = body;
  st.section = mode;
  const sender = known, senderLabel = known, replyTag = known;
  buttons = deriveButtons({ section: mode, mode, text: st.lastResponse, state: mode === 'scenario' ? scenarioButtonState(st) : generalButtonState(st) });
  save();
  addFeed({ kind: '', tag: replyTag, text: st.lastResponse, sender, section: st.section, buttons, chatId: job.chatId });
  if (!isTest && cfg.connected && cfg.workerUrl && cfg.bridgeToken && job.id) {
    const scNow = scenarioState(st);
    const payload = {
      jobId: job.id, text: st.lastResponse, section: st.section, buttons, sender, senderLabel,
      state: {
        place: st.place, hour: st.hour, day: st.day,
        generalParticipants: st.generalParticipants, generalActive: generalActiveNames(st),
        generalBlind: generalBlindNames(st), generalEventLog: (st.generalEventLog || []).slice(-12),
        scenario: { text: scNow.text, rules: scNow.rules || '', participants: scNow.participants, active: scenarioActiveOf(st, scNow), activeIdx: scNow.activeIdx, stage: scNow.stage, page: scNow.page || 0, place: scNow.place || st.place, summary: scNow.summary || '', beats: (scNow.beats || []).slice(-12), sinceSummary: scNow.sinceSummary || 0, speaker: scenarioSpeaker(scNow) },
      },
    };
    await apiFetch(cfg.workerUrl.replace(/\/$/, '') + '/api/result', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + cfg.bridgeToken },
      body: JSON.stringify(payload),
    });
  }
  renderState();
  renderKeyboardPreview(buttons);
}

async function processJob(job, { isTest = false, tag = 'Telegram' } = {}) {
  if (job.kind === 'forget') {
    applyForget(job);
    if (job.id && cfg.connected && cfg.workerUrl && cfg.bridgeToken) {
      apiFetch(cfg.workerUrl.replace(/\/$/, '') + '/api/ack', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + cfg.bridgeToken },
        body: JSON.stringify({ jobId: job.id }),
      }).catch(() => {});
    }
    return;
  }
  if (generating) {
    pendingJobs.push({ job, options: { isTest, tag } });
    return;
  }
  generating = true;
  const isImageJob = /18 image generator/i.test(job.character || '')
    || (job.mode !== 'character' && job.mode !== 'general' && job.mode !== 'scenario' && (job.kind === 'image' || IMAGE_COMMANDS.has(normalizeCommand(job.text))));
  $('loadingEl').querySelector('span:last-child').textContent = isImageJob ? 'Фото генерируется…' : 'Ответ генерируется…';
  $('loadingEl').classList.add('show');
  try {
    const st = getWorld(job.chatId);
    const userText = String(job.text || '').trim();
    const mode = job.mode || 'city';
    if ((mode === 'scenario' || mode === 'general') && AS_CHAR_CMDS.has(normalizeCommand(userText))) {
      return await sendAsCharacterLine(job, { isTest, tag });
    }
    st.mode = mode;
    if (job.character) st.character = job.character;
    if (mode === 'scenario' && job.scenario) {
      const sc = scenarioState(st);
      if (typeof job.scenario.text === 'string') sc.text = job.scenario.text;
      if (Array.isArray(job.scenario.participants)) sc.participants = [...job.scenario.participants];
      if (typeof job.scenario.activeIdx === 'number') sc.activeIdx = job.scenario.activeIdx;
      if (job.scenario.stage) sc.stage = job.scenario.stage;
    }
    const cmd = normalizeCommand(userText);
    const arg = commandArg(userText);
    const isStart = job.start === true || job.kind === 'greeting'
      || job.kind === 'reset' || cmd === '/new' || cmd === '/newchat' || cmd === '/reset';
    const scopeRaw = String(job.resetScope || arg || '').toLowerCase();
    const scope = scopeRaw === 'scenario' ? 'scenario'
      : scopeRaw === 'general' ? 'general'
      : scopeRaw === 'current' && mode === 'character' && job.kind !== 'greeting' && !job.start ? 'current' : 'all';
    if (isStart) {
      resetDialogueMemory(st, { scope, who: st.character || 'Кира', chatId: job.chatId });
    }
    if (!(job.kind === 'greeting' || job.start === true)) {
      addFeed({
        kind: 'user', tag: `${tag === 'Telegram' ? (mode === 'scenario' ? 'Сценарий' : mode === 'general' ? 'Общий чат' : mode === 'character' ? (job.character || 'Персонаж') : 'Telegram') : tag} · ${job.chatId}`,
        text: userText, chatId: job.chatId,
        tgMessageId: !isTest ? job.placeholderId : null,
        tgUserMessageId: !isTest ? job.userMessageId : null,
      });
    }

    let buttons, replyTag, sender = '', senderLabel = '', info = null, photo = null;
    const isImagePersona = /18 image generator/i.test(job.character || st.character || '');
    if (isStart && !(job.kind === 'lore' || cmd === '/lore')) {
      const who = st.character || 'Кира';
      if (mode === 'character' && !isImagePersona && (job.start || job.kind === 'greeting')) {
        const resp = await buildCharacterResponse(st, userText, { ...job, kind: 'greeting', start: true });
        st.character = resp.card.name;
        st.lastResponse = resp.text;
        st.section = 'char';
        info = resp.info;
        photo = resp.photo;
        replyTag = resp.card.name;
        buttons = deriveButtons({
          section: 'char', mode: 'character', text: st.lastResponse,
          extraButtons: (resp.card.quick || []).map(([label, cmd]) => ({ label, cmd })),
        });
      } else {
        st.lastResponse = scope === 'general'
          ? '🆕 Общий чат начат с чистого контекста. Личные диалоги персонажей не тронуты.'
          : scope === 'scenario'
            ? '🆕 Сценарий начат с чистого контекста. Текст сценария и участники сохранены.'
          : `🆕 Новый диалог с пустой памятью${mode === 'character' ? ` с ${who}` : ''}: старые сообщения, история, лор и сводки удалены.`;
        replyTag = 'Память';
        buttons = deriveButtons({
          section: mode === 'scenario' ? 'scenario' : mode === 'character' ? 'char' : 'main',
          mode, text: st.lastResponse,
          state: { stage: scenarioState(st).stage, participants: scenarioState(st).participants, candidates: scenarioCandidateChars(st) },
        });
      }
    } else if (job.kind === 'lore' || cmd === '/lore') {
      ensureGamesLore(st);
      const sub = arg.trim();
      if (/^(clear|сброс|очистить)$/i.test(sub)) {
        st.lore = [];
        try { localStorage.removeItem('perchance_lore_entries'); } catch (e) {}
        st.lastResponse = '📚 Лор чата очищен.';
      } else if (sub) {
        addLoreEntry(st, sub, st.character || 'Игрок');
        st.lastResponse = `📚 Запись добавлена в лор (всего ${st.lore.length}): ${sub.slice(0, 200)}`;
      } else {
        const lines = [
          ...(st.lore || []).map(e => `• ${e.text}`),
          ...loadSavedLoreEntries().map(e => `• ${e.text}`),
        ];
        st.lastResponse = lines.length ? `📚 Лор чата (${lines.length}):\n${lines.slice(-15).join('\n')}` : '📚 Лор пока пуст. Добавьте: /lore <текст> или /view для Киры.';
      }
      replyTag = 'Лор';
      buttons = deriveButtons({ section: mode === 'character' ? 'char' : 'main', mode, text: st.lastResponse });
    } else if (job.kind === 'charload' || cmd === '/refreshchar' || cmd === '/reloadchar' || cmd === '/loadchar' || (cmd === '/char' && /^https?:\/\//i.test(arg))) {
      const url = cmd === '/loadchar' ? arg : (cmd === '/char' ? arg : '');
      const target = job.character || st.character || 'Кира';
      try {
        const card = await refreshCharacter(target, url);
        if (url) { st.mode = 'character'; st.character = card.name; }
        else if (mode === 'character') st.character = card.name;
      st.lastResponse = `🔄 Карточка «${card.name}» подтянута динамически (${card.roleInstruction.length} симв. описания, ${card.reminderMessage.length} симв. ремайндера, ${card.initialMessages.length} initial, ${card.customCode.length} симв. кода).`;
      replyTag = card.name;
      } catch (e) {
        console.warn('Character refresh failed:', e);
        st.lastResponse = `🔄 Не удалось подтянуть карточку «${target}»: ${e.message || 'ошибка'}. Проверьте share-ссылку (нужен ?data=...gz).`;
        replyTag = 'Карточка';
      }
      buttons = deriveButtons({ section: 'char', mode: st.mode, text: st.lastResponse });
    } else if (['/games', '/игры', '/game', '/фетиши', '/fetish'].includes(cmd)) {
      st.lastResponse = selectGamesLore(st, arg);
      replyTag = '🎲 Игры и фетиши';
      buttons = deriveButtons({
        section: mode === 'scenario' ? 'scenario' : 'main', mode, text: st.lastResponse,
        state: mode === 'scenario' ? scenarioButtonState(st) : undefined,
      });
    } else if (job.kind === 'create' || ['/create', '/gencreate', '/создать', '/персонаж'].includes(cmd)) {
      const gen = await generateCreatedCharacter(st, arg);
      st.lastResponse = gen.text;
      replyTag = `🎭 ${gen.card.name}`;
      info = gen.info;
      st.section = 'char';
      buttons = deriveButtons({ section: 'char', mode: 'general', text: st.lastResponse, state: generalButtonState(st) });
    } else if (job.kind === 'photoprompt' || PHOTO_PROMPT_COMMANDS.has(cmd)) {
      const resp = await buildPhotoPrompt(st, userText, job);
      st.lastResponse = `📝 Промт для фото:\n${resp.prompt}`;
      replyTag = '📝 Промт фото';
      info = resp.info;
      st.section = 'char';
      buttons = [{ label: '🖼️ Сгенерировать фото', cmd: '/image' },
        ...deriveButtons({ section: 'char', mode, text: st.lastResponse })
          .filter(b => !/^\/image\b/i.test(b.cmd))].slice(0, 12);
    } else if (isImageJob || isImagePersona) {
      const contextCard = !isImagePersona && st.character ? await getCharacter(st.character) : null;
      const resp = await generateImagePersonaResponse(st, userText, job, contextCard);
      st.lastResponse = resp.text;
      st.character = contextCard ? contextCard.name : resp.card.name;
      st.section = 'char';
      info = resp.info;
      photo = resp.photo;
      replyTag = contextCard ? contextCard.name : '18 image generator 💋 🔥';
      buttons = deriveButtons({
        section: 'char', mode: 'character', text: st.lastResponse,
        extraButtons: [{ label: '🖼️ Ещё фото', cmd: '/image ' + (commandArg(userText) || 'селфи') }],
      });
    } else if (mode === 'scenario') {
      const sc = scenarioState(st);
      if (job.kind === 'scenario_generate' || cmd === '/scenario' && /^auto\b/i.test(arg.trim())) {
        const resp = await generateScenario(st, job);
        st.lastResponse = resp.text || 'Не удалось придумать сценарий — попробуйте ввести его вручную.';
        if (resp.text) {
          sc.text = resp.text;
          sc.rules = resp.rules || '';
          sc.stage = 'participants';
          sc.messages = [];
          sc.beats = [];
          sc.outline = [];
          sc.userSetup = '';
          st.lore = (st.lore || []).filter(e => e?.source !== 'Сценарий · задача');
          sc.summary = '';
          sc.sinceSummary = 0;
          sc.page = 0;
          sc.place = st.place;
          generalNormalize(st);
          st.lastResponse = `🎬 Шаг 1 · Видно всем:\n${scenarioShortLine(sc.text, 600)}`
            + (sc.rules ? `\n\n📜 Шаг 2 · Правила сценария:\n${scenarioShortLine(sc.rules, 600)}` : '')
            + '\n\n👥 Выберите участников кнопками или /scenadd <Имя>. Когда состав готов — «✅ Начать сценарий».';
        }
        info = resp.info;
        replyTag = '🎬 Генератор сценария';
      } else if (job.kind === 'scenario_rules') {
        const resp = await generateScenarioRules(st, sc.text || '');
        sc.rules = resp.rules || '';
        sc.stage = 'participants';
        st.lastResponse = `📜 Шаг 2 · Правила сценария:\n${scenarioShortLine(sc.rules, 800)}`
          + '\n\n👥 Выберите участников кнопками или /scenadd <Имя>. Когда состав готов — «✅ Начать сценарий».';
        info = resp.info;
        replyTag = '📜 Правила сценария';
      } else if (job.kind === 'scensummary' || ['/scensummary', '/scensum', '/сводка'].includes(cmd)) {
        const sum = await buildSceneSummary(st, 'scenario');
        st.lastResponse = sum ? `🌫 Что происходит вокруг\n${sum.text}` : 'Не удалось собрать сводку сцены.';
        st.section = 'scenario';
        info = sum?.info || null;
        replyTag = '🌫 Сводка сцены';
      } else if (job.kind === 'scenrun' || cmd === '/scenrun') {
        const resp = await buildScenarioNarrator(st);
        const sum = await maybeScenarioSummary(st);
        st.lastResponse = `🎬 Сценарий\n${resp.text}` + (sum?.text ? `\n\n🌫 Сводка: ${sum.text}` : '');
        st.section = 'scenario';
        info = sum?.info ? { ...(resp.info || {}), instruction: [resp.info?.instruction, sum.info.instruction].filter(Boolean).join('\n\n---\n\n'), label: '🎬 Сценарий + сводка' } : resp.info;
        sender = 'Сценарий';
        senderLabel = '🎬 Сценарий';
        replyTag = '🎬 Сценарий';
      } else if (job.kind === 'scennext' || ['/scennext', '/далее', '/next', '/следующий', '/шаг'].includes(cmd)) {
        const narr = await buildScenarioNarrator(st, { direction: commandArg(userText).trim() });
        const resp = await buildScenarioReplies(st, '/scennext (продолжить сцену)', { ...job, kind: 'scenreply' });
        st.lastResponse = `🎬 Сценарий\n${narr.text}` + (resp.text ? `\n\n${resp.text}` : '');
        st.section = 'scenario';
        info = {
          ...(narr.info || {}),
          instruction: [narr.info?.instruction, resp.info?.instruction].filter(Boolean).join('\n\n---\n\n'),
          label: `⏭ Далее · ${resp.sender || 'сцена'}`,
        };
        sender = resp.sender;
        senderLabel = resp.sender || '⏭ Далее';
        photo = resp.photo;
        replyTag = '⏭ Далее';
      } else if (job.kind === 'scenreply' || job.kind === 'scenmulti' || cmd === '/scenreply' || cmd === '/scenmulti') {
        const resp = await buildScenarioReplies(st, userText, job);
        st.lastResponse = resp.text;
        st.section = 'scenario';
        info = resp.info;
        photo = resp.photo;
        sender = resp.sender;
        senderLabel = resp.sender || '🎬 Сценарий';
        replyTag = resp.sender || '🎬 Сценарий';
      } else if (job.kind === 'reset' && job.resetScope === 'scenario') {
        st.lastResponse = '🎬 Сценарная память полностью очищена: сценарий, правила, участники, ходы, сводки, лор, события и личные памяти. Шаг 1: напишите, что видят все участники, или нажмите «🎲 Придумать сценарий».';
        st.section = 'scenario';
        replyTag = '🎬 Сброс сценария';
      } else {
        st.lastResponse = `🎬 Сценарий: ${scenarioShortLine(sc.text, 180) || 'не задан'}.`
          + (sc.rules ? `\n📜 Правила: ${scenarioShortLine(sc.rules, 140)}` : '')
          + `\n👥 Участники: ${sc.participants.join(', ') || 'не выбраны'}.`;
        st.section = 'scenario';
        replyTag = '🎬 Сценарий';
      }
      buttons = deriveButtons({
        section: 'scenario', mode: 'scenario', text: st.lastResponse,
        state: scenarioButtonState(st),
      });
    } else if (mode === 'general') {
      let resp = null;
      const EVENT_CMDS = new Set(['/genstep', '/gensim', '/genevent', '/gennext', '/событие', '/продвинуть', '/симуляция', '/story', '/сюжет', '/продолжить']);
      if (cmd === '/side' || cmd === '/mini' || cmd === '/sidechat' || cmd === '/мини' || cmd === '/минидиалог' || cmd === '/отдельныйдиалог') {
        st.lastResponse = startSideChat(st, arg);
        replyTag = '🫂 Мини-диалог';
      } else if (cmd === '/sidestatus') {
        st.lastResponse = sideChatText(st);
        replyTag = '🫂 Мини-диалог';
      } else if (cmd === '/sideend' || cmd === '/endside' || cmd === '/exitmini' || cmd === '/выйтиизмини') {
        st.lastResponse = await endSideChat(st);
        replyTag = '↩️ Выход из мини-диалога';
      } else if (cmd === '/sidejoin' && st.sideChat) {
        const name = resolveCharName(st, arg.trim());
        if (!name || !st.generalParticipants.some(p => p.toLowerCase() === name.toLowerCase())) {
          st.lastResponse = `«${arg.trim() || '—'}» не в составе общего чата. Участники: ${st.generalParticipants.join(', ')}`;
        } else if (!isNearby(st, name)) {
          st.lastResponse = `${name} сейчас не рядом (${charLocation(st, name)}) — сначала /move ${name} → ${st.place}.`;
        } else if (st.sideChat.participants.some(p => p.toLowerCase() === name.toLowerCase())) {
          st.lastResponse = `${name} уже в мини-диалоге.`;
        } else {
          st.sideChat.participants.push(name);
          ensureAcquaintance(st, 'Игрок', name);
          st.lastResponse = `🫂 ${name} присоединился к мини-диалогу (${st.sideChat.participants.join(', ')}).`;
        }
        replyTag = '🫂 Мини-диалог';
      } else if (cmd === '/sideleave' && st.sideChat) {
        const name = resolveCharName(st, arg.trim());
        st.sideChat.participants = st.sideChat.participants.filter(p => p.toLowerCase() !== name.toLowerCase());
        if (!st.sideChat.participants.length) {
          st.lastResponse = await endSideChat(st);
          replyTag = '↩️ Выход из мини-диалога';
        } else {
          st.lastResponse = `🫂 ${name} вышел из мини-диалога. Остались: ${st.sideChat.participants.join(', ')}.`;
          replyTag = '🫂 Мини-диалог';
        }
      } else if (st.sideChat && (cmd === '/sidesay' || (!GENERAL_CMDS.has(cmd) && !['/sms', '/смс', '/сообщение'].includes(cmd)))) {
        const forced = cmd === '/sidesay'
          ? (st.sideChat.participants.slice().sort((a, b) => b.length - a.length)
              .find(n => String(arg || '').toLowerCase().includes(n.toLowerCase())) || '')
          : '';
        const sideText = cmd === '/sidesay'
          ? String(arg || '').replace(forced, '').replace(/^[,:\s@]+/, '').trim()
          : userText;
        resp = await buildSideChatResponse(st, sideText || '(продолжи разговор)', { ...job, forceSpeaker: forced });
        if (resp?.system) {
          st.lastResponse = resp.text;
          replyTag = '🫂 Мини-диалог';
        } else if (resp) {
          st.character = resp.card.name;
          st.lastResponse = resp.text;
          replyTag = `🫂 Мини-диалог · ${resp.card.name}`;
          sender = resp.card.name;
          senderLabel = resp.card.name;
          info = resp.info;
          photo = resp.photo;
        }
      } else if (job.kind === 'genblindreply' || cmd === '/genblindreply') {
        const blindReact = await buildBlindScenarioReply(st, arg.trim());
        if (!blindReact) {
          st.lastResponse = '🙈 Нет участников со статусом «не видит игрока». Добавьте: /genblind Имя';
          replyTag = 'Общий чат · статус';
        } else {
          st.lastResponse = `🙈 ${blindReact.card.name} (видит только сценарий): ${blindReact.text}`;
          replyTag = `🙈 Сценарий · ${blindReact.card.name}`;
          info = blindReact.info;
          const cr = cleanMemoryText(blindReact.text);
          if (cr) pushGeneralLine(st, `${blindReact.card.name}: ${cr}`);
          sender = blindReact.card.name;
          senderLabel = blindReact.card.name;
        }
      } else if (['/genscenario', '/genscen', '/общийсценарий', '/задача'].includes(cmd) && /^auto\b/i.test(arg.trim())) {
        const idea = arg.trim().replace(/^auto\b/i, '').trim();
        const gen = await generateGeneralScenario(st, idea);
        st.generalScenario = gen.text;
        st.generalScenarioRules = gen.rules || '';
        st.generalScenarioBrief = gen.brief || makeScenarioBrief(gen.text);
        st.generalVisibility = gen.visibility || parseScenarioVisibility(gen.text);
        st.generalMessages = [];
        st.generalLocs = [];
        generalNormalize(st);
        st.lastResponse = `📜 Сценарий общего чата:\n${scenarioShortLine(gen.text, 800)}`
          + (st.generalScenarioRules ? `\n\n📜 Правила сценария:\n${scenarioShortLine(st.generalScenarioRules, 800)}` : '')
          + `\n\nОбщий чат готов: пишите первую реплику. ${generalRosterText(st)}`;
        replyTag = 'Общий чат · сценарий';
        info = gen.info;
      } else if (job.kind === 'genevent' || EVENT_CMDS.has(cmd) || (cmd === '/genscenario' && /^(next|step|продвинуть)\b/i.test(arg.trim()))) {
        const idea = String(arg || '').replace(/^(next|step|продвинуть|auto)\b/i, '').trim();
        const gen = await generateGeneralEvent(st, idea);
        const ev = gen.text || 'Сценарий сделал паузу — попробуйте /genstep ещё раз.';
        let reaction = null;
        if (gen.text) {
          if (!Array.isArray(st.generalEventLog)) st.generalEventLog = [];
          st.generalEventLog.push(ev);
          st.generalEventLog = st.generalEventLog.slice(-12);
          st.lastEvent = ev;
          generalNormalize(st);
          if (!Array.isArray(st.messages)) st.messages = [];
          st.messages.push('⚡ ' + ev);
          if (st.messages.length > 60) st.messages = st.messages.slice(-60);
          st.hour = (Number(st.hour) + 1) % 24;
          if (st.hour === 0) st.day = (Number(st.day) || 1) + 1;
          st.generalLastEventAt = Date.now();
          if (!encounterNames().some(n => ev.toLowerCase().includes(n))) maybeEncounter(st, { chance: 0.03 });
          const focus = gen.locations?.focus || st.generalEventChars?.[0] || '';
          if (focus) reaction = await buildEventReaction(st, ev, focus);
          if (reaction) {
            const active = generalNormalize(st).generalActive;
            const fi = active.findIndex(n => n.toLowerCase() === reaction.card.name.toLowerCase());
            if (fi >= 0) st.generalSpeakerIdx = (fi + 1) % active.length;
          }
          const genSum = await maybeGeneralSummary(st);
          if (genSum?.text) st.generalSummaryNote = `🌫 Что происходит вокруг\n${genSum.text}`;
        }
        st.lastResponse = `⚡ Событие по сценарию\n${ev}`
          + (reaction ? `\n\n${reaction.card.name}: ${reaction.text}` : '')
          + (!gen.text ? '' : reaction ? '' : '\n\nНапиши реплику участнику события, /gensay <Имя> — дать ему ход, /locs — кто где.');
        if (st.generalSummaryNote) {
          st.lastResponse += `\n\n${st.generalSummaryNote}`;
          delete st.generalSummaryNote;
        }
        replyTag = '⚡ Событие';
        info = reaction ? { ...(gen.info || {}), instruction: reaction.info?.instruction || gen.info?.instruction, label: `⚡ Событие + реакция · ${reaction.card.name}` } : gen.info;
        const blindReact = st.generalBlind?.length ? await buildBlindScenarioReply(st) : null;
        if (blindReact?.text) {
        st.lastResponse += `\n\n🙈 ${blindReact.card.name} (видит только сценарий): ${blindReact.text}`;
          const cr = cleanMemoryText(blindReact.text);
          if (cr) pushGeneralLine(st, `${blindReact.card.name}: ${cr}`);
        }
      } else if (['/gensay', '/genreply', '/ответитьза',  ].includes(cmd)) {
        const rest = String(arg || '').trim();
        const sorted = st.generalParticipants.slice().sort((a, b) => b.length - a.length);
        let who = sorted.find(n => new RegExp('^' + escapeRe(n) + '(?=$|[\\s,.:!?])', 'iu').test(rest)) || '';
        let body = who ? rest.slice(who.length).trim() : '';
        if (!who && rest) {
          const first = rest.split(/\s+/)[0];
          who = first;
          body = rest.slice(first.length).trim();
        }
        const real = st.generalParticipants.find(p => p.toLowerCase() === String(who).toLowerCase());
        if (!real) {
          st.lastResponse = `Укажи участника: /gensay ${st.generalParticipants[0] || 'Кира'} [реплика игрока].\nУчастники: ${st.generalParticipants.join(', ')}`;
        } else if (generalBlindNames(st).some(n => n.toLowerCase() === real.toLowerCase())) {
          st.lastResponse = `🙈 ${real} не видит игрока: /gensee ${real}`;
        } else if (!isNearby(st, real)) {
          st.lastResponse = `${real} сейчас не рядом (${charLocation(st, real)}), а ты в ${st.place}. Перемести: /move ${real} → ${st.place} или напиши /sms ${real} <текст>.`;
        } else {
          if (!st.generalActive.some(p => p.toLowerCase() === real.toLowerCase())) st.generalActive.push(real);
          generalNormalize(st);
          const idx = st.generalActive.findIndex(p => p.toLowerCase() === real.toLowerCase());
          if (idx >= 0) st.generalSpeakerIdx = idx;
          resp = await buildGeneralResponse(st, body || '(продолжи сцену)', {
            ...job, forceSpeaker: real, noPlayerLine: !body, kind: 'gensay',
          });
          st.lastResponse = resp.text;
          replyTag = `Общий чат · ${resp.card.name}`;
          sender = resp.card.name;
          senderLabel = resp.card.name;
          info = resp.info;
          photo = resp.photo;
        }
      } else if (['/lib', '/библиотека', '/peoplelib', '/персы'].includes(cmd)) {
        st.lastResponse = peopleLibListText(arg);
        replyTag = '📚 Библиотека персов';
      } else if (['/libadd', '/добавитьизбиблиотеки', '/libcreate'].includes(cmd)) {
        const entry = findLibEntry(arg);
        if (!entry) {
          st.lastResponse = `Персонаж «${arg.trim() || '—'}» не найден в библиотеке. Найдите по запросу: /lib <имя или роль>`;
        } else {
          const gen = await generateCreatedCharacter(st, peopleLibBio(entry));
          st.lastResponse = `📚 Из библиотеки: ${entry.name}\n\n${gen.text}`;
          info = gen.info;
          replyTag = `🎭 ${gen.card.name}`;
        }
      } else if (['/addchar', '/добавитьперса', '/importchar', '/персссылка'].includes(cmd)) {
        st.lastResponse = await addCharacterFromUrl(st, arg);
        replyTag = '🎭 Персонаж по ссылке';
      } else if (['/edit', '/charcard', '/редактировать', '/карточка'].includes(cmd)) {
        st.lastResponse = editCreatedCharacter(st, arg);
        replyTag = '🪪 Карточка';
      } else if (['/charmem', '/memchar', '/памятьперса', '/память'].includes(cmd)) {
        st.lastResponse = charmem(st, arg);
        replyTag = '🧠 Память перса';
      } else if (['/summarize', '/summarychar', '/саммари', '/суммари', '/вью'].includes(cmd)) {
        st.lastResponse = await summarizeCharacter(st, arg);
        replyTag = '📝 Суммария';
      } else if (['/alias', '/псевдоним', '/nick', '/nickname'].includes(cmd)) {
        const m = String(arg || '').trim().match(/^(.+?)\s*(?:→|->|=>|=|\s+на\s+)\s*(.+)$/i);
        const parts = !m ? String(arg || '').trim().split(/\s+/) : null;
        const from = m ? m[1].trim() : parts?.[0];
        const to = m ? m[2].trim() : parts?.slice(1).join(' ');
        const res = renameCharacterKey(st, from, to);
        st.lastResponse = res.text + (res.ok ? '\n\n' + generalRosterText(st) : '');
        replyTag = '🏷 Псевдоним';
      } else if (cmd === '/aliases') {
        st.lastResponse = aliasesText();
        replyTag = '🏷 Псевдонимы';
      } else if (GENERAL_CMDS.has(cmd)) {
        st.lastResponse = generalApplyCommand(st, cmd, arg);
        replyTag = 'Общий чат · участники';
      } else if (['/sms', '/смс', '/сообщение'].includes(cmd)) {
        const m = String(arg || '').trim().match(/^@?([^,\n:]+?)\s*(?:,|:|\s)\s*([\s\S]+)$/);
        if (!m) {
          st.lastResponse = 'Формат: /sms Имя <текст> — личное сообщение персонажу, который не в твоей локации.';
        } else {
          const resp = await buildSmsResponse(st, m[1].trim(), m[2].trim(), job);
          st.lastResponse = resp.text;
          info = resp.info;
        }
        replyTag = '📱 СМС';
      } else {
        const bgMention = (backgroundCast.characters || []).find(c =>
          new RegExp('(?:^|[\\s@])' + escapeRe(c.name) + '(?![\\p{L}\\d_])', 'iu').test(String(userText))
          && !st.generalParticipants.some(p => p.toLowerCase() === c.name.toLowerCase()));
        if (bgMention) {
          st.lastResponse = `🎭 ${bgMention.name} — фоновый персонаж: участвует в сцене и сюжете, но пока не говорит.\nЧтобы начать диалог, создайте персонажа: /create ${bgMention.name}`;
          replyTag = 'Общий чат · фон';
        } else {
          resp = await buildGeneralResponse(st, userText, job);
          st.character = resp.card.name;
          st.lastResponse = resp.text;
          replyTag = `Общий чат · ${resp.card.name}`;
          if (!resp.blindHint && !resp.notNearby) {
            sender = resp.card.name;
            senderLabel = resp.card.name;
          }
          info = resp.info;
          photo = resp.photo;
        }
      }
      st.section = 'char';
      buttons = deriveButtons({ section: 'char', mode: 'general', text: st.lastResponse, state: generalButtonState(st) });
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
    if (st.pendingEncounterNote) {
      st.lastResponse = (st.lastResponse ? st.lastResponse + '\n\n' : '') + st.pendingEncounterNote;
      delete st.pendingEncounterNote;
    }
    save();

    addFeed({ kind: '', tag: replyTag, text: st.lastResponse, sender, section: st.section, buttons, prompt: info, photo, chatId: job.chatId });
    const feedEntry = cfg.feed[cfg.feed.length - 1];

    if (!isTest && cfg.connected && cfg.workerUrl && cfg.bridgeToken && job.id) {
      const scNow = scenarioState(st);
      const payload = {
        jobId: job.id,
        text: st.lastResponse,
        section: st.section,
        buttons,
        state: {
          place: st.place, hour: st.hour, day: st.day,
          openPlaces: st.openPlaces, knownPeople: st.knownPeople, dialog: st.dialog,
          generalParticipants: st.generalParticipants, generalActive: generalActiveNames(st),
          generalBlind: generalBlindNames(st), generalEventLog: (st.generalEventLog || []).slice(-12),
          generalCreated: st.generalParticipants.filter(n => cfg.createdCards?.[n]),
          generalEventChars: (st.generalEventChars || []).filter(n => st.generalParticipants.some(p => p.toLowerCase() === String(n).toLowerCase())),
          generalAuto: !!st.generalAuto, generalAutoMinutes: st.generalAutoMinutes || 15,
          generalLastEventAt: st.generalLastEventAt || 0,
          scenario: {
            text: scNow.text, rules: scNow.rules || '', participants: scNow.participants, active: scenarioActiveOf(st, scNow),
            activeIdx: scNow.activeIdx, stage: scNow.stage, page: scNow.page || 0,
            place: scNow.place || st.place, summary: scNow.summary || '', beats: (scNow.beats || []).slice(-12),
            sinceSummary: scNow.sinceSummary || 0, speaker: scenarioSpeaker(scNow),
          },
          sideChat: st.sideChat ? {
            participants: st.sideChat.participants, place: st.sideChat.place,
            title: st.sideChat.title || '', count: (st.sideChat.messages || []).length,
          } : null,
        },
      };
      if (info?.instruction) {
        payload.prompt = info.instruction;
        payload.promptMeta = {
          label: info.label, tokens: info.tokens, model: info.model,
          startWith: info.startWith, stopSequences: info.stopSequences,
        };
      }
      if (sender) payload.sender = sender;
      if (senderLabel) payload.senderLabel = senderLabel;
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
      if (data.messageId) feedEntry.tgMessageId = data.messageId;
      save();
    }
    renderState();
    renderKeyboardPreview(buttons);
    if (typeof renderCharEditor === 'function') renderCharEditor();
    save();
  } finally {
    generating = false;
    $('loadingEl').classList.remove('show');
    if (pendingJobs.length) {
      const next = pendingJobs.shift();
      setTimeout(() => processJob(next.job, next.options), 0);
    }
  }
}

async function testScenarioMessage(text, cmd, arg, chatId) {
  const st = getWorld(chatId);
  const sc = scenarioState(st);
  st.mode = 'scenario'; st.section = 'scenario';
  const status = body => {
    st.lastResponse = body;
    save();
    addFeed({ kind: '', tag: '🎬 Сценарий', text: body, section: 'scenario', chatId });
    renderState();
    renderKeyboardPreview(deriveButtons({
      section: 'scenario', mode: 'scenario', text: body,
      state: scenarioButtonState(st),
    }));
  };
  const compact = extra => [
    `🎬 Видно всем: ${scenarioShortLine(sc.text, 140) || '(не задано)'}`,
    sc.rules ? `📜 Правила: ${scenarioShortLine(sc.rules, 140)}` : '',
    `👥 Участники (${sc.participants.length}): ${sc.participants.join(', ') || 'не выбраны'}`,
    extra || '',
  ].filter(Boolean).join('\n');
  const setRules = raw => {
    sc.rules = String(raw || '').replace(/^\s*(?:📜\s*)?правила(?:\s+(?:сценария|для\s+ведущего))?\s*:/i, '').trim().slice(0, 6000);
    sc.userSetup = setScenarioUserNotes(st, sc.text, sc.rules);
    sc.stage = 'participants';
  };
  const job = (kind, msg = text.trim(), extra = {}) => processJob({
    chatId, text: msg, mode: 'scenario', character: '', kind,
    scenario: {
      text: sc.text, rules: sc.rules || '', participants: sc.participants, active: scenarioActiveOf(st, sc),
      activeIdx: sc.activeIdx, stage: sc.stage, page: sc.page || 0,
      place: sc.place || st.place, summary: sc.summary || '', beats: (sc.beats || []).slice(-12),
      sinceSummary: sc.sinceSummary || 0, speaker: scenarioSpeaker(sc),
    },
    ...extra,
  }, { isTest: true, tag: 'Локальный тест' });
  if (cmd === '/gm' || cmd === '/ведущий') {
    const res = await applyLeadingSelection(st, arg);
    status(res.text);
    return;
  }
  if (cmd === '/scenreset' || cmd === '/new' || cmd === '/newchat' || cmd === '/reset') {
    clearScenarioMemory(st);
    cfg.feed = cfg.feed.filter(e => String(e.chatId || cfg.lastChatId) !== chatId);
    status('🎬 Сценарная память полностью очищена: сценарий, правила, участники, ходы, сводки, лор, события и личные памяти. Шаг 1: напишите, что видят все участники, или нажмите «🎲 Придумать сценарий».');
    return;
  }
  if (['/games', '/игры', '/game', '/фетиши', '/fetish'].includes(cmd)) {
    status(selectGamesLore(st, arg));
    return;
  }
  if (cmd === '/scenario' || cmd === '/сценарий' || cmd === '/scene') {
    if (/^participants\b|участник/i.test(arg)) {
      status(compact('Выберите кнопками или /scenadd <Имя>. Когда состав готов — «✅ Начать сценарий». /scenrules — правила.'));
      return;
    }
    if (/^(auto|придумай|сгенерируй)\b/i.test(arg)) {
      sc.stage = 'scenario';
      await job('scenario_generate', '/scenario auto');
      return;
    }
    if (arg.trim()) {
      const two = parseScenarioTwoStep(arg);
      sc.text = two.visible.slice(0, 3000);
      sc.rules = two.rules.slice(0, 6000);
      sc.userSetup = setScenarioUserNotes(st, sc.text, sc.rules);
      sc.outline = [];
      sc.stage = sc.rules ? 'participants' : 'rules';
      sc.activeIdx = 0;
      if (sc.rules) {
        status(compact('Выберите участников кнопками или /scenadd <Имя>. Когда состав готов — «✅ Начать сценарий».'));
      } else {
        status(`🎬 Шаг 1 принят: ${scenarioShortLine(sc.text, 200)}\n📜 Шаг 2 — напишите правила для сценария (кто ведёт, когда задание выполнено, темп, фетиши), или нажмите «📜 Придумать правила» / «➡️ Без правил».`);
      }
      return;
    }
    sc.stage = 'scenario';
    status('🎬 Сценарный режим, два шага.\n1. Что видят все участники (завязка сцены).\n2. Правила для ведущего (как проводить сценарий).\nНапишите шаг 1 или нажмите «🎲 Придумать сценарий».');
    return;
  }
  if (cmd === '/scenrules' || (!cmd && sc.stage === 'rules')) {
    const raw = cmd === '/scenrules' ? arg.trim() : text.trim();
    if (/^(clear|сброс|убрать|нет|skip|без\s+правил|далее|к\s+участникам)$/i.test(raw)) {
      sc.rules = ''; sc.stage = 'participants';
      status(compact('Выберите участников кнопками или /scenadd <Имя>. Когда состав готов — «✅ Начать сценарий».'));
      return;
    }
    if (/^(auto|придумай|сгенерируй)\b/i.test(raw)) {
      await job('scenario_rules', '/scenrules auto');
      return;
    }
    if (!raw) {
      status((sc.rules ? `📜 Правила сценария:\n${sc.rules}\n\n` : '📜 Правила пока не заданы.\n')
        + 'Изменить: /scenrules <текст> | /scenrules auto | /scenrules clear.\n' + compact());
      return;
    }
    setRules(raw);
    status(compact('Выберите участников кнопками или /scenadd <Имя>. Когда состав готов — «✅ Начать сценарий».'));
    return;
  }
  if (cmd === '/scenpage' || ['/scennextpage', '/scenprevpage', '/ещё', '/назад'].includes(cmd)) {
    const total = Math.max(1, Math.ceil(scenarioCandidateChars(st).length / 5));
    const delta = /prev|назад/i.test(cmd) ? -1 : (/^\d+$/.test(arg.trim()) ? Number(arg.trim()) - 1 - (sc.page || 0) : 1);
    sc.page = Math.max(0, Math.min(total - 1, (sc.page || 0) + delta));
    status(`👥 Список персонажей, стр. ${(sc.page || 0) + 1}/${total}. Выберите кнопкой или напишите /scenadd <любое имя>.`);
    return;
  }
  if (AS_CHAR_CMDS.has(cmd)) {
    if (sc.stage !== 'running' || !sc.participants.length) { status('🎬 Сначала задайте сценарий и участников (/scenario).'); return; }
    const { name: known, rest } = takeNameFromArg(arg, sc.participants);
    const body = rest;
    if (!known || !body) {
      status(`Укажите: /as ${sc.participants[0] || 'Кира'} <реплика от её имени>\nУчастники: ${sc.participants.join(', ') || 'не выбраны'}`);
      return;
    }
    pushScenario(sc, known, body);
    const a = scenarioActiveOf(st, sc);
    const idx = a.findIndex(n => n.toLowerCase() === known.toLowerCase());
    if (idx >= 0) sc.activeIdx = (idx + 1) % a.length;
    status(`🎭 От имени «${known}» записано:\n${known}: ${body}\n\nСледующий ответ: ${scenarioSpeaker(sc) || '—'}`);
    return;
  }
  if (['/scenwho', '/scenspeaker', '/scenturn', '/следующийперс', '/scennextwho'].includes(cmd)) {
    if (sc.stage !== 'running' || !sc.participants.length) { status('🎬 Сначала задайте сценарий и участников (/scenario).'); return; }
    const active = scenarioActiveOf(st, sc);
    const { name } = takeNameFromArg(arg, active);
    const real = name || (arg.trim() && active.find(p => p.toLowerCase() === arg.trim().toLowerCase()));
    if (!real) {
      status(`Укажите активного участника: /scenwho ${active[0] || 'Кира'}\nАктивный чат: ${active.join(', ') || 'никого'}\nСледующий ответ: ${scenarioSpeaker(sc, active) || '—'}`);
      return;
    }
    let a = active;
    if (!a.some(n => n.toLowerCase() === real.toLowerCase())) {
      a = [...a, real];
      sc.active = a;
    }
    sc.activeIdx = a.findIndex(n => n.toLowerCase() === real.toLowerCase());
    status(`🎯 Следующим в сценарии ответит: ${real}\nАктивный чат: 🗣 ${a.join(', ')}\nКнопка «⏭ Далее» / /scennext теперь даст ход ${real}.`);
    return;
  }
  if (cmd === '/scenadd' || (!cmd && sc.stage === 'participants')) {
    const raw = cmd === '/scenadd' ? arg : text;
    const known = scenarioCandidateChars(st);
    const names = raw.trim().toLowerCase() === 'all' ? known.slice(0, 4) : parseScenarioNames(raw, known).names;
    if (!names.length) {
      status('❌ Похоже на текст сценария или правил, а не на имена. Укажите имена через запятую (до 8, каждое до 3 слов) или выберите кнопками.\n' + compact());
      return;
    }
    for (const name of names) {
      const i = sc.participants.findIndex(x => x.toLowerCase() === name.toLowerCase());
      if (i >= 0) sc.participants.splice(i, 1);
      else if (sc.participants.length < 12) sc.participants.push(name);
    }
    status(compact('Выберите кнопками или /scenadd <Имя>. Когда состав готов — «✅ Начать сценарий».'));
    return;
  }
  if (cmd === '/scenstart') {
    if (!sc.text || !sc.participants.length) {
      status('Сначала задайте сценарий и выберите хотя бы одного участника.');
      return;
    }
    sc.stage = 'running'; sc.activeIdx = 0; sc.messages = [];
    sc.beats = []; sc.summary = ''; sc.summaries = []; sc.sinceSummary = 0; sc.place = st.place;
    sc.active = [...sc.participants];
    const activeNow = scenarioActiveOf(st, sc);
    status(`🎬 Сценарий готов. Участники: ${sc.participants.join(', ')}\n🗣 Активный чат: ${activeNow.join(', ')}\n👀 Не в активном чате: ${scenarioInactiveOf(st, sc).join(', ') || 'никого'}\nНажмите «⏭ Далее»: сцена сделает один ход, затем ответит следующий участник.`);
    return;
  }
  if (cmd === '/scenstatus' || ['/scenactive', '/scenpassive', '/scenchat', '/состав'].includes(cmd)) {
    if (sc.stage !== 'running') { status(compact()); return; }
    const activeNow = scenarioActiveOf(st, sc);
    if (cmd === '/scenpassive' || cmd === '/scenactive') {
      const wanted = cmd === '/scenactive';
      const names = arg.split(/[,;]\s*/).map(x => x.replace(/^@/, '').trim()).filter(Boolean);
      for (const n of names) {
        const real = sc.participants.find(p => p.toLowerCase() === n.toLowerCase());
        if (!real) continue;
        const cur = activeNow.some(a => a.toLowerCase() === real.toLowerCase());
        if (cur !== wanted) {
          const next = wanted ? [...activeNow, real] : activeNow.filter(a => a.toLowerCase() !== real.toLowerCase());
          if (next.length) sc.active = next;
        }
      }
      if (sc.active?.length) sc.activeIdx = sc.activeIdx % sc.active.length;
    } else if (arg.trim()) {
      const real = sc.participants.find(p => p.toLowerCase() === arg.trim().toLowerCase());
      if (real) {
        const isActive = activeNow.some(a => a.toLowerCase() === real.toLowerCase());
        const next = isActive ? activeNow.filter(a => a.toLowerCase() !== real.toLowerCase()) : [...activeNow, real];
        if (next.length) sc.active = next;
      }
    }
    const a = scenarioActiveOf(st, sc);
    status(`📌 Активный чат: 🗣 ${a.join(', ') || 'никого'}\n👀 Не в активном чате: ${scenarioInactiveOf(st, sc).join(', ') || 'никого'}\nСледующий ответ: ${scenarioSpeaker(sc, a) || '—'}\nПереключить: /scenstatus Имя или /scenactive Имя1, Имя2 / /scenpassive Имя`);
    return;
  }
  if (!cmd && sc.stage === 'scenario') {
    const two = parseScenarioTwoStep(text);
    sc.text = two.visible.slice(0, 3000);
    sc.rules = two.rules.slice(0, 6000);
    sc.stage = sc.rules ? 'participants' : 'rules';
    if (sc.rules) status(compact('Выберите участников, затем «✅ Начать сценарий».'));
    else status(`🎬 Шаг 1 принят: ${scenarioShortLine(sc.text, 200)}\n📜 Шаг 2 — напишите правила для сценария или нажмите «📜 Придумать правила» / «➡️ Без правил».`);
    return;
  }
  if (sc.stage !== 'running' || !sc.participants.length) {
    status('🎬 Сначала задайте сценарий и участников (/scenario).');
    return;
  }
  if (['/scennext', '/далее', '/next', '/следующий', '/шаг'].includes(cmd)) {
    const active = scenarioActiveOf(st, sc);
    const { name, rest } = takeNameFromArg(arg, active);
    if (name) {
      sc.activeIdx = active.findIndex(n => n.toLowerCase() === name.toLowerCase());
      await job('scennext', `/scennext ${rest}`.trim(), { forceSpeaker: name });
    } else await job('scennext');
    return;
  }
  if (['/scensummary', '/scensum', '/сводка'].includes(cmd)) { await job('scensummary'); return; }
  if (cmd === '/scenrun') { await job('scenrun', '/scenrun'); return; }
  if (cmd === '/scenmulti') { await job('scenmulti', '/scenmulti'); return; }
  if (cmd === '/scenreply') {
    const active = scenarioActiveOf(st, sc);
    const { name } = takeNameFromArg(arg, active);
    if (name) {
      sc.activeIdx = active.findIndex(n => n.toLowerCase() === name.toLowerCase());
      await job('scenreply', `(ответ от имени ${name})`, { forceSpeaker: name });
    } else await job('scenreply', '(ответ от имени текущего персонажа)');
    return;
  }
  await job('scenreply');
}

async function testMessage(text) {
  if (!text?.trim()) return;
  const sel = $('testModeSelect')?.value || 'city';
  const [mode, character] = sel.split(':');
  const chatId = mode === 'scenario' ? 'local:scenario' : mode === 'general' ? 'local:general' : mode === 'character' ? `local:${character}` : 'local';
  const cmd = normalizeCommand(text);
  const arg = commandArg(text);
  if (cmd === '/catalog') {
    const q = String(arg || '').trim();
    if (window.__bridgeUI?.openCatalog) window.__bridgeUI.openCatalog(q);
    addFeed({ kind: 'sys', tag: 'Каталог', text: q ? `🌐 Открыт каталог персонажей с запросом «${q}».` : '🌐 Открыт каталог персонажей (GitHub / Chub / Perchance).' });
    return;
  }
  if (cmd === '/gm' || cmd === '/ведущий') {
    const st = getWorld(chatId);
    const res = await applyLeadingSelection(st, arg);
    save();
    addFeed({ kind: '', tag: '🎭 Ведущий', text: res.text, chatId });
    return;
  }
  if (mode === 'scenario') return testScenarioMessage(text, cmd, arg, chatId);
  if (AS_CHAR_CMDS.has(cmd)) {
    const st = getWorld(chatId);
    generalNormalize(st);
    const { name, rest } = asGeneralTarget(st, arg);
    const body = name ? rest : '';
    if (!name || !body) {
      addFeed({ kind: 'sys', tag: '🎭 От имени', text: `Укажите: /as ${st.generalParticipants[0] || 'Кира'} <реплика от её имени>`, chatId });
      return;
    }
    pushGeneralLine(st, `${name}: ${cleanMemoryText(body)}`);
    const a = st.generalActive.length ? st.generalActive : st.generalParticipants.slice(0, 1);
    if (!a.some(n => n.toLowerCase() === name.toLowerCase())) a.push(name);
    st.generalActive = a;
    st.generalSpeakerIdx = (a.findIndex(n => n.toLowerCase() === name.toLowerCase()) + 1) % a.length;
    save();
    addFeed({ kind: '', tag: `🎭 От имени · ${name}`, text: `${name}: ${cleanMemoryText(body)}`, chatId });
    renderState();
    return;
  }
  const GENERAL_AI_CMDS = /^\/(genstep|gensim|genevent|gennext|событие|продвинуть|симуляция|genblindreply|create|gencreate|создать|персонаж|gensay|genreply|ответитьза|заперса|отимени|edit|charcard|редактировать|карточка|charmem|memchar|памятьперса|память|summarize|summarychar|саммари|суммари|вью|alias|псевдоним|nick|nickname|aliases|lib|библиотека|peoplelib|персы|libadd|добавитьизбиблиотеки|libcreate|addchar|добавитьперса|importchar|персссылка|games|игры|game|фетиши|fetish)\b/i;
  if (GENERAL_CMDS.has(cmd) && !GENERAL_AI_CMDS.test(text.trim())
    && !(['/genscenario', '/genscen', '/общийсценарий', '/задача'].includes(cmd) && /^auto\b/i.test(arg.trim()))) {
    const st = getWorld(chatId);
    st.lastResponse = generalApplyCommand(st, cmd, arg);
    save();
    const buttons = deriveButtons({ section: 'char', mode: 'general', text: st.lastResponse, state: generalButtonState(st) });
    addFeed({ kind: '', tag: 'Общий чат', text: st.lastResponse, section: 'char', buttons, chatId });
    renderKeyboardPreview(buttons);
    renderState();
    return;
  }
  const isImg = /18 image generator/i.test(character || '') || IMAGE_COMMANDS.has(cmd) || PHOTO_PROMPT_COMMANDS.has(cmd);
  const isReset = /^\/(new|newchat|reset)\b/i.test(text.trim());
  if (isReset && mode === 'general') {
    await processJob({
      chatId, text: text.trim(), mode: 'general', character: '', kind: 'reset', resetScope: 'general',
    }, { isTest: true, tag: 'Локальный тест' });
    return;
  }
  await processJob({
    chatId, text: text.trim(), mode, character,
    kind: PHOTO_PROMPT_COMMANDS.has(cmd) ? 'photoprompt' : isImg ? 'image' : (isReset && mode === 'character') ? 'greeting' : 'message',
    start: isReset && mode === 'character',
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

const UI_CHAR_FIELDS = ['Имя', 'Возраст', 'Роль', 'Типаж', 'Внешность', 'Био', 'Характер', 'Фетиши',
  'Стиль речи', 'Стиль общения', 'Примеры речи', 'Цели', 'Сценарии', 'Отношения',
  'Промт изображения', 'Ремайндер', 'Локация'];
function uiNode(tag, cls = '', text = '') {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text) el.textContent = text;
  return el;
}
function uiCardValues(card, st) {
  const out = {};
  const desc = String(card?.description || card?.roleInstruction || '');
  for (const f of UI_CHAR_FIELDS) {
    if (f === 'Имя') out[f] = card?.name || '';
    else if (f === 'Ремайндер') out[f] = String(card?.reminderMessage || '');
    else if (f === 'Промт изображения') out[f] = String(card?.imagePrompt || ensureCardImagePrompt(card) || '');
    else if (f === 'Локация') out[f] = charLocationOf(st, card?.name);
    else out[f] = desc.match(new RegExp('^' + escapeRe(f) + ':\\s*([^\\n]*)', 'im'))?.[1]?.trim() || '';
  }
  return out;
}
function renderBgList() {
  const box = $('bgListEl');
  if (!box) return;
  const q = String($('bgSearchInput')?.value || '').trim().toLowerCase();
  box.innerHTML = '';
  for (const c of (backgroundCast.characters || [])) {
    const locs = Array.isArray(c.locations) ? c.locations
      : (c.locations && typeof c.locations === 'object' ? Object.values(c.locations) : []);
    const hay = [c.name, c.role, c.age, c.location, ...locs].filter(Boolean).join(' ').toLowerCase();
    if (q && !hay.includes(q)) continue;
    const row = uiNode('span', 'bgItem');
    row.appendChild(uiNode('span', '', `${c.name}${c.age ? ' · ' + c.age : ''}${c.role ? ' — ' + String(c.role).slice(0, 42) : ''}`));
    const btn = uiNode('button', 'ghost', '➕ Создать');
    btn.onclick = () => {
      $('testModeSelect').value = 'general';
      testMessage('/create ' + c.name);
    };
    row.appendChild(btn);
    box.appendChild(row);
  }
}
function renderLibList() {
  const box = $('libListEl');
  if (!box) return;
  const q = String($('libSearchInput')?.value || '').trim().toLowerCase().replace(/ё/g, 'е');
  const all = peopleLibEntries || [];
  const matches = q
    ? all.filter(e => (e.name + ' ' + Object.values(e.fields || {}).join(' ')).toLowerCase().replace(/ё/g, 'е').includes(q))
    : all;
  if ($('libCountEl')) $('libCountEl').textContent = `Найдено ${matches.length} из ${all.length}`;
  box.innerHTML = '';
  for (const e of matches.slice(0, 80)) {
    const row = uiNode('span', 'bgItem');
    row.appendChild(uiNode('span', '', `${e.name}${e.fields?.['Роль'] ? ' — ' + String(e.fields['Роль']).slice(0, 52) : ''}`));
    const btn = uiNode('button', 'ghost', '➕ В чат');
    btn.title = 'Создать персонажа из библиотеки и добавить в общий чат';
    btn.onclick = () => addFromLib(e.name);
    row.appendChild(btn);
    box.appendChild(row);
  }
}
function addFromLib(name) {
  const entry = findLibEntry(name);
  if (!entry) return `Персонаж «${name}» не найден в библиотеке.`;
  $('testModeSelect').value = 'general';
  testMessage('/libadd ' + entry.name);
  return entry.name;
}
function renderCharEditor() {
  const sel = $('charSelectEl');
  if (!sel) return;
  const names = Object.keys(cfg.createdCards || {}).sort((a, b) => a.localeCompare(b, 'ru'));
  const cur = sel.value && names.includes(sel.value) ? sel.value : names[0] || '';
  sel.innerHTML = '';
  for (const n of names) { const o = uiNode('option', '', n); o.value = n; sel.appendChild(o); }
  sel.value = cur;
  const box = $('charFieldsEl');
  box.innerHTML = '';
  const card = cfg.createdCards?.[cur];
  const st = getWorld('local:general');
  const vals = card ? uiCardValues(card, st) : {};
  for (const f of UI_CHAR_FIELDS) {
    const wide = ['Био', 'Примеры речи', 'Промт изображения', 'Ремайндер'].includes(f);
    const wrap = uiNode('div', wide ? 'wide' : '');
    const label = uiNode('label', '', f);
    const ta = uiNode('textarea');
    ta.dataset.field = f;
    ta.value = vals[f] || '';
    label.htmlFor = '';
    wrap.appendChild(label);
    wrap.appendChild(ta);
    box.appendChild(wrap);
  }
  $('charMemEl').value = (st.charSummaries?.[cur] || []).join('\n');
}
function saveCharEditorFields() {
  const cur = $('charSelectEl')?.value || '';
  const card = cfg.createdCards?.[cur];
  if (!card) return 'Сначала создайте персонажа (/create, /libadd или кнопкой «➕ Создать»).';
  const st = getWorld('local:general');
  const notes = [];
  let renamed = '';
  for (const ta of ($('charFieldsEl')?.querySelectorAll('textarea[data-field]') || [])) {
    const field = ta.dataset.field;
    const oldVal = uiCardValues(card, st)[field] || '';
    const val = ta.value.trim();
    if (val === oldVal) continue;
    if (field === 'Локация') {
      const loc = setCharLocation(st, card.name, val);
      notes.push(loc ? `локация → ${loc}` : `локация «${val}» не распознана`);
      continue;
    }
    const res = applyCardField(st, card, field, val);
    notes.push(res);
    if (field === 'Имя' && /^имя → /.test(res)) renamed = val;
  }
  save();
  renderCharEditor();
  renderState();
  const finalName = renamed || cur;
  return notes.length ? `✅ «${finalName}»: ${notes.join('; ')}` : 'Изменений нет.';
}
// --- Локальный редактор параметров персонажей ---
function paramCharNames(st) {
  const out = [];
  const push = n => {
    const s = String(n || '').trim();
    if (s && !/^(Игрок|Player|Егор)$/i.test(s) && !out.some(x => x.toLowerCase() === s.toLowerCase())) out.push(s);
  };
  for (const n of [
    ...(st?.generalActive || []), ...(st?.generalParticipants || []),
    ...(st?.sideChat?.participants || []), ...(st?.scenario?.participants || []),
    ...Object.keys(cfg.createdCards || {}), ...Object.keys(st?.charStats || {}),
    ...Object.keys(st?.generalRelations || {}), 'Кира', 'София',
    ...(backgroundCast.characters || []).map(c => c.name),
    ...(encounterCast.characters || []).map(c => c.name),
  ]) push(n);
  return out;
}
function preferDisplayName(st, raw) {
  const s = String(raw || '').trim().replace(/^@/, '');
  if (!s) return '';
  const names = paramCharNames(st);
  const exact = names.find(n => n.toLowerCase() === s.toLowerCase());
  if (exact) return exact;
  const partial = s.length >= 4 ? names.find(n => n.toLowerCase().includes(s.toLowerCase())) : null;
  return partial || s;
}
function renderParamRelations(st, name) {
  const box = $('paramRelListEl');
  if (!box) return;
  box.innerHTML = '';
  const row = st.generalRelations?.[name] || {};
  const entries = Object.entries(row).sort((a, b) => a[0].localeCompare(b[0], 'ru'));
  if (!entries.length) {
    box.appendChild(uiNode('div', 'hint', 'Знакомых пока нет — добавьте имя ниже.'));
    return;
  }
  for (const [other, rec] of entries) {
    const line = uiNode('div', 'relRow');
    line.appendChild(uiNode('span', 'relName', other));
    const field = (title, key, val, min, max) => {
      const lab = uiNode('label', '', title);
      lab.style.cssText = 'margin:0;display:inline-flex;align-items:center;gap:4px;';
      const inp = uiNode('input');
      inp.type = 'number'; inp.min = min; inp.max = max; inp.step = '1';
      inp.value = val; inp.dataset.rel = other; inp.dataset.key = key;
      lab.appendChild(inp);
      return lab;
    };
    line.append(
      field('Симп.', 'sympathy', rec.sympathy ?? 0, 0, 100),
      field('Статус', 'status', rec.status ?? 1, 0, 7),
      field('Краш', 'crush', rec.crush ?? 5, 1, 10),
    );
    box.appendChild(line);
  }
}
function renderParamEditor() {
  const sel = $('paramCharSelect');
  if (!sel) return;
  const st = getWorld('local:general');
  pointsEngine.statsEnsure(st);
  const names = paramCharNames(st);
  const editorChar = $('charSelectEl')?.value;
  const cur = sel.value && names.includes(sel.value) ? sel.value
    : (editorChar && names.includes(editorChar) ? editorChar : names[0] || '');
  sel.innerHTML = '';
  for (const n of names) { const o = uiNode('option', '', n); o.value = n; sel.appendChild(o); }
  sel.value = cur;
  const box = $('paramFieldsEl');
  box.innerHTML = '';
  if (!cur) { renderParamRelations(st, ''); return; }
  const stats = pointsEngine.initCharStats(st, cur);
  for (const [key, label] of [...STAT_FIELDS, ['points', '🏆 Очки', 999]]) {
    const [lo, hi] = PARAM_RANGES[key] || [0, 10];
    const wrap = uiNode('div', 'paramField');
    const lab = uiNode('label', '', label);
    lab.htmlFor = '';
    const inp = uiNode('input');
    inp.type = 'number'; inp.min = lo; inp.max = hi; inp.step = '1';
    inp.dataset.stat = key;
    inp.value = key === 'points' ? pointsEngine.getPoints(st, cur) : (stats?.[key] ?? lo);
    wrap.append(lab, inp);
    box.appendChild(wrap);
  }
  renderParamRelations(st, cur);
}
function saveParamEditor() {
  const name = $('paramCharSelect')?.value || '';
  const st = getWorld('local:general');
  if (!name) return 'Выберите персонажа.';
  pointsEngine.statsEnsure(st);
  const stats = pointsEngine.initCharStats(st, name);
  const notes = [];
  for (const inp of $('paramFieldsEl')?.querySelectorAll('input[data-stat]') || []) {
    const key = inp.dataset.stat;
    const [lo, hi] = PARAM_RANGES[key] || [0, 10];
    const n = Number(inp.value);
    if (!Number.isFinite(n)) continue;
    const v = clampParam(n, lo, hi);
    inp.value = v;
    if (key === 'points') {
      if (pointsEngine.getPoints(st, name) !== v) { st.generalPoints[name.toLowerCase()] = v; notes.push(`очки=${v}`); }
    } else if (stats[key] !== v) { stats[key] = v; notes.push(`${key}=${v}`); }
  }
  for (const inp of $('paramRelListEl')?.querySelectorAll('input[data-rel]') || []) {
    const other = inp.dataset.rel, key = inp.dataset.key;
    const n = Number(inp.value);
    if (!Number.isFinite(n)) continue;
    const [lo, hi] = PARAM_RANGES[key] || [0, 100];
    const v = clampParam(n, lo, hi);
    inp.value = v;
    const p = pointsEngine.getPair(st, name, other);
    if (p && p[key] !== v) {
      if (key === 'crush') pointsEngine.setCrush(st, name, other, v);
      else pointsEngine.setPair(st, name, other, { [key]: v });
      notes.push(`${other}: ${key}=${v}`);
    }
  }
  save();
  renderParamEditor();
  renderState();
  return notes.length ? `✅ «${name}»: ${notes.join('; ')}` : 'Изменений нет.';
}
function addParamRelation() {
  const name = $('paramCharSelect')?.value || '';
  const input = $('paramRelAddInput');
  const otherRaw = String(input?.value || '').trim().replace(/^@/, '');
  if (!name || !otherRaw) return 'Выберите персонажа и введите имя знакомого.';
  const st = getWorld('local:general');
  const other = preferDisplayName(st, otherRaw);
  if (other.toLowerCase() === name.toLowerCase()) return 'Персонаж не может быть знакомым сам с собой.';
  pointsEngine.ensureAcquaintance(st, name, other, { status: 1, sympathy: 0, crush: 5 });
  save();
  if (input) input.value = '';
  renderParamEditor();
  renderState();
  return `➕ «${name}» ↔ «${other}»: знакомство добавлено (симпатия 0, статус 1, краш 5).`;
}
// Импорт персонажа из каталога (GitHub / Chub / встроенные Perchance):
// полная карточка → созданный персонаж моста + участник общего чата + статы/локация.
async function importCatalogCard(raw, sourceUrl = '') {
  const card = normalizeCard(raw);
  if (!card.name || card.name === 'Персонаж') return null;
  const st = getWorld('local:general');
  const orig = card.name;
  const key = uniqueCharKey(st, orig);
  card.name = key;
  card.originalName = orig;
  card.shareUrl = sourceUrl || card.shareUrl || '';
  if (key !== orig && !cfg.charAliases[orig.toLowerCase()]) cfg.charAliases[orig.toLowerCase()] = key;
  if (/^https?:\/\//i.test(sourceUrl)) cfg.charUrls[key] = sourceUrl;
  st.mode = 'general';
  createFromBackground(st, key);
  saveCreatedCard(card);
  charLocation(st, key, st.place);
  initCharStats(st, key);
  ensureAcquaintance(st, 'Игрок', key);
  generalNormalize(st);
  save();
  addFeed({ kind: 'sys', tag: 'Каталог', text: `🌐 Добавлен персонаж «${key}»${key !== orig ? ` (псевдоним для «${orig}»)` : ''}: ${card.roleInstruction.length} симв. описания, ${card.reminderMessage.length} симв. ремайндера. Локация: ${charLocation(st, key)}. Доступен в общем чате и кнопкой «💬 ${key}»; /char ${key} — личный чат, /edit ${key} — редактировать.` });
  renderState();
  renderCharEditor();
  renderBgList();
  renderParamEditor();
  return key;
}
window.__bridgeUI = {
  renderCharEditor, renderBgList, renderLibList, saveCharEditorFields, addFromLib,
  renderParamEditor, saveParamEditor, addParamRelation, applyParamCommand,
  scenarioCandidateChars, scenarioButtonState, scenarioActiveOf, buildSceneSummary, buildScenarioNarrator,
  gamesLoreLoaded: () => gamesLore, gamesLoreBrief, gamesLoreSelection, gamesListText,
  getLocalWorld: () => getWorld('local:general'),
  getCharacter, loadExactCard, getScenarioLeadingCard, importCatalogCard,
  addFeed: (text) => addFeed({ kind: 'sys', tag: 'Каталог', text }),
};

async function init() {
  const openCat = (q = '') => {
    if (window.GhCatalog) window.GhCatalog.open(q);
    else addFeed({ kind: 'sys', tag: 'Каталог', text: '⚠️ Каталог ещё загружается — обновите страницу.' });
  };
  window.__bridgeUI.openCatalog = openCat;
  for (const id of ['openCatalogBtn', 'libCatalogBtn']) if ($(id)) $(id).onclick = () => openCat();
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
  const scenarioCmd = cmd => {
    const sel = $('testModeSelect');
    if (sel) sel.value = 'scenario';
    testMessage(cmd);
  };
  if ($('scenAddCharBtn')) {
    const addScenarioChar = () => {
      const v = $('scenCharInput').value.trim();
      if (!v) return;
      $('scenCharInput').value = '';
      scenarioCmd('/scenadd ' + v);
    };
    $('scenAddCharBtn').onclick = addScenarioChar;
    $('scenCharInput').addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); addScenarioChar(); }
    });
  }
  if ($('scenNextBtn')) $('scenNextBtn').onclick = () => scenarioCmd('/scennext');
  if ($('scenStatusBtn')) $('scenStatusBtn').onclick = () => scenarioCmd('/scenstatus');
  if ($('scenSummaryBtn')) $('scenSummaryBtn').onclick = () => scenarioCmd('/scensummary');
  if ($('gmRoleplayerBtn')) $('gmRoleplayerBtn').onclick = () => scenarioCmd('/gm Roleplayer');
  if ($('gmVedushchiyBtn')) $('gmVedushchiyBtn').onclick = () => scenarioCmd('/gm Ведущий');
  if ($('gmClearBtn')) $('gmClearBtn').onclick = () => scenarioCmd('/gm clear');
  $('newDialogBtn').onclick = () => testMessage('/new');
  $('refreshCharBtn').onclick = () => testMessage('/refreshchar');
  $('loreBtn').onclick = () => testMessage('/lore');
  $('pointsBtn').onclick = () => testMessage('/points');
  $('loadCharBtn').onclick = () => {
    const url = $('charUrlInput').value.trim();
    if (!url) return;
    $('charUrlInput').value = '';
    testMessage('/loadchar ' + url);
  };
  for (const [name, inputId, btnId] of [
    ['Кира', 'kiraUrlInput', 'kiraRefreshBtn'],
    ['София', 'sofiaUrlInput', 'sofiaRefreshBtn'],
    ['18 image generator 💋 🔥', 'genUrlInput', 'genRefreshBtn'],
  ]) {
    const input = $(inputId);
    input.value = cfg.charUrls[name] || cfg.dynamicCards[name]?.shareUrl || '';
    $(btnId).onclick = async () => {
      const btn = $(btnId);
      btn.disabled = true;
      try { await updateCharacterFromField(name, input.value.trim()); }
      catch (e) { addFeed({ kind: 'sys', tag: 'Карточка', text: `⚠️ Не удалось обновить «${name}»: ${e.message || e}` }); }
      finally { btn.disabled = false; }
    };
  }
  $('charSelectEl').onchange = () => {
    renderCharEditor();
    if ($('paramCharSelect') && !$('paramCharSelect').value) renderParamEditor();
    else if ($('charSelectEl')?.value) { $('paramCharSelect').value = $('charSelectEl').value; renderParamEditor(); }
  };
  $('bgSearchInput').oninput = renderBgList;
  $('libSearchInput').oninput = renderLibList;
  $('charReloadBtn').onclick = renderCharEditor;
  $('charSaveBtn').onclick = () => { addFeed({ kind: 'sys', tag: 'Карточка', text: saveCharEditorFields() }); };
  $('paramCharSelect').onchange = renderParamEditor;
  $('paramReloadBtn').onclick = renderParamEditor;
  $('paramSaveBtn').onclick = () => { addFeed({ kind: 'sys', tag: 'Параметры', text: saveParamEditor() }); };
  $('paramRelAddBtn').onclick = () => { addFeed({ kind: 'sys', tag: 'Параметры', text: addParamRelation() }); };
  $('paramRelAddInput').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); $('paramRelAddBtn').click(); }
  });
  $('charPromptBtn').onclick = () => {
    const cur = $('charSelectEl')?.value;
    const card = cfg.createdCards?.[cur];
    if (!card) return;
    card.imagePrompt = ensureCardImagePrompt(card);
    card.imagePromptPrefix = card.imagePrompt.replace(/\.$/, '') + '. ';
    saveCreatedCard(card);
    renderCharEditor();
    addFeed({ kind: 'sys', tag: 'Карточка', text: `🖼️ Изо-промт «${card.name}»: ${card.imagePrompt}` });
  };
  $('charMemSaveBtn').onclick = () => {
    const cur = $('charSelectEl')?.value;
    if (!cur) return;
    const st = getWorld('local:general');
    if (!Array.isArray(st.charSummaries)) st.charSummaries = {};
    const lines = String($('charMemEl').value || '').split('\n').map(s => s.replace(/^•\s*/, '').trim()).filter(Boolean).slice(-8);
    st.charSummaries[cur] = lines;
    save();
    addFeed({ kind: 'sys', tag: 'Память', text: `🧠 Память «${cur}» сохранена (записей: ${lines.length}).` });
  };
  $('charMemClearBtn').onclick = () => {
    const cur = $('charSelectEl')?.value;
    if (!cur) return;
    addFeed({ kind: 'sys', tag: 'Память', text: charmem(getWorld('local:general'), cur + ' | clear') });
    renderCharEditor();
  };
  $('charSummarizeBtn').onclick = async () => {
    const cur = $('charSelectEl')?.value;
    if (!cur) return;
    try { addFeed({ kind: 'sys', tag: 'Суммария', text: await summarizeCharacter(getWorld('local:general'), cur) }); }
    catch (e) { addFeed({ kind: 'sys', tag: 'Суммария', text: '⚠️ ' + (e.message || e) }); }
    renderCharEditor();
  };
  $('bgCreateAllBtn').onclick = async () => {
    const btn = $('bgCreateAllBtn');
    btn.disabled = true;
    $('testModeSelect').value = 'general';
    for (const c of (backgroundCast.characters || [])) await testMessage('/create ' + c.name);
    btn.disabled = false;
    renderCharEditor();
  };

  try {
    world = await (await fetch('src/world/world.json')).json();
  } catch (e) {
    console.error('world.json load failed', e);
    setStatus('err', 'не загрузился мир');
  }
  try {
    backgroundCast = await (await fetch('src/world/background-cast.json')).json();
  } catch (e) {
    console.warn('background-cast.json load failed', e);
  }
  try {
    encounterCast = await (await fetch('src/world/encounter-cast.json')).json();
  } catch (e) {
    console.warn('encounter-cast.json load failed', e);
  }
  try {
    pointsSystem = await (await fetch('src/world/points-system.json')).json();
  } catch (e) {
    console.warn('points-system.json load failed', e);
  }
  try {
    relationsSeed = await (await fetch('src/world/relations.json')).json();
  } catch (e) {
    console.warn('relations.json load failed', e);
  }
  try {
    charLocationsDefault = await (await fetch('src/world/character-locations.json')).json();
  } catch (e) {
    console.warn('character-locations.json load failed', e);
  }
  try {
    styleBook = await (await fetch('src/world/style-book.json')).json();
  } catch (e) {
    console.warn('style-book.json load failed', e);
  }
  try {
    peopleLibEntries = parsePeopleLib(await (await fetch('src/world/people-lib.txt')).text());
  } catch (e) {
    console.warn('people-lib.txt load failed', e);
  }
  try {
    gamesLore = await (await fetch('src/world/games-lore.json')).json();
  } catch (e) {
    console.warn('games-lore.json load failed', e);
  }
  try {
    behaviorPrompt = await (await fetch('src/world/behavior-prompt.md')).text();
  } catch (e) {
    console.warn('behavior-prompt.md load failed', e);
  }
  try {
    behaviorGuide = await (await fetch('src/world/behavior-guide.md')).text();
    parameterPhrases = parseParameterPhrases(behaviorGuide);
  } catch (e) {
    console.warn('behavior-guide.md load failed', e);
  }
  for (const st of Object.values(cfg.worlds || {})) initializeCast(st);
  // Разовая миграция: если сценарий уже задан, а персонажи из него остались в старых локациях — досинхронизируем.
  for (const st of Object.values(cfg.worlds || {})) {
    if (st.generalScenario && !st._scenarioLocsSynced) {
      syncEventScene(st, st.generalScenario);
      st._scenarioLocsSynced = true;
    }
  }
  lore.locations = world.locations.map(l => `- ${l.name}: ${String(l.info || '').replace(/\s+/g, ' ').slice(0, 70)}`).join('\n');
  lore.people = world.people.slice(0, 45).map(p => `- ${p.name} — ${p.role || 'житель'}${p.trait ? '; ' + p.trait : ''}`).join('\n')
    + `\n(в библиотеке ${world.people.length} жителей; полный список — /people, карточка — /info <имя>)`;
  lore.events = world.events.map((e, i) => `${i + 1}. ${e}`).join('\n');

  // Очищаем накопленные команды из памяти прежних версий моста.
  for (const st of Object.values(cfg.worlds)) {
    st.messages = cleanHistory(st.messages || []);
    st.generalMessages = cleanGeneralHistory(st.generalMessages || []);
    st.generalLocs = []; // после чистки выравниваем локации заново, чтобы фильтр не отбрасывал чужие/свои реплики по старым индексам
    if (st.scenario) st.scenario.messages = cleanScenarioHistory(st.scenario.messages || []);
    if (st.charMessages) for (const key of Object.keys(st.charMessages)) st.charMessages[key] = cleanHistory(st.charMessages[key] || []);
  }
  save();

  renderFeed();
  renderState();
  renderBgList();
  renderLibList();
  renderCharEditor();
  renderParamEditor();
  if (cfg.connected && cfg.workerUrl && cfg.bridgeToken) startPolling();
  else setStatus('', 'не подключено');
}

init();
