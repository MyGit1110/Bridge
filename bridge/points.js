// Общая система характеристик, очков, доминации, симпатии и статусов для всех персонажей сцены.
// Правила начисления НЕ попадают в промты: всё пересчитывается системой после каждого хода.
export const POINTS_STATUS = [
  'незнакомы', 'знакомы', 'друзья', 'искра',
  'секс без чувств', 'фетиш бро', 'отношения', 'родственник',
];
export const STAT_FIELDS = [
  ['mood', '❤ Настроение', 20],
  ['lust', '🔥 Похоть', 10],
  ['openness', '🗣 Раскрепощённость', 10],
  ['karma', '⚖ Карма', 10],
  ['indifference', '🥱 Похуй', 10],
  ['desire', '💓 Желание', 10],
  ['jealousy', '💢 Ревность', 5],
  ['initiative', '🎯 Инициатива', 5],
];
const STAT_USAGE = [
  'ТАБЛИЦА ПЕРСОНАЖЕЙ — только для поведения. Не произносить вслух и не упоминать баллы, очки, таблицы и начисления в репликах: всё пересчитывается системой после каждого хода.',
  'Как использовать: ❤ настроение задаёт тон; 💓 желание ≥7 разрешает флирт и инициативу секса, ниже — только обычное общение; 🔥 похоть + 🗣 раскрепощённость задают откровенность (высокая+высокая — свободно говорит о сексе, фетишах и вечеринках, не только с игроком; высокая+низкая — грязные мысли не вслух); 🥱 похуй=1 держит дистанцию при низкой симпатии, 10 + высокая похоть — готов к сближению сразу.',
  '💘 Краш (1–10) в таблице отношений: 1 — отвращение как к партнёру, высокая похоть, раскрепощённость и желание НЕ ведут к флирту или сексу, симпатия растёт медленно; 10 — симпатия растёт быстро, сближение даже при низкой раскрепощённости и похоти; высокий краш повышает вероятность табу-секса. В паре (статус 6) краш всегда высокий.',
  '⚖ Карма задаёт границы табу: при карме 5 с родственником или измена партнёру возможны только при симпатии 100; при карме 1 — наоборот, без порога симпатии (нужен высокий краш).',
  '💢 Ревность (1–5): 5 ссорится, если партнёр говорит с кем-то наедине; 3 бросит при измене; 1 не против свободных отношений.',
  '🎯 Инициатива (1–5): 1 пассивный, ведёт себя осторожно, отвечает на действия других; 5 доминирующий, задаёт темп, приказывает и ведёт диалог.',
  '🏆 очки 100 = полная доминация над сюжетом: никто не сопротивляется, кроме другого персонажа с 100, и статус «общедоступная игрушка на поводке». С родственником (7) или партнёром (6) близость/флирт только при симпатии ≥85. Всё относится ко всем участникам, включая фоновых персонажей.',
].join('\n');
export const DEFAULT_POINTS_SYSTEM = {
  dominanceThreshold: 100,
  sympathyGate: 85,
  crushMin: 1,
  crushMax: 10,
  pairedCrushMin: 7,
  tabooKarma5Sympathy: 100,
  statuses: [
    '0 — незнакомы', '1 — знакомы', '2 — друзья', '3 — искра',
    '4 — секс без чувств', '5 — фетиш бро', '6 — отношения (партнёр)', '7 — родственник',
  ],
  usage: STAT_USAGE,
  simulationDirective: 'Симулятор продвигает историю для ВСЕХ персонажей, включая фоновый состав, а не только для игрока: минимум двое разных NPC получают действие или последствие в каждом ходе, общаются, флиртуют и меняют отношения друг с другом.',
};

const escRe = s => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const keyOf = name => String(name || '').trim().toLowerCase();
const pairKeyOf = (a, b) => {
  const x = keyOf(a), y = keyOf(b);
  return !x || !y || x === y ? '' : (x < y ? x + '|' + y : y + '|' + x);
};
const rnd10 = () => 1 + Math.floor(Math.random() * 10);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const round1 = n => Math.round(Number(n) * 10) / 10;
const hasWord = (text, re) => re.test(String(text || ''));
const nameNear = (text, name, re, dist = 70) => {
  const s = String(text || '');
  const idx = s.toLowerCase().indexOf(keyOf(name));
  if (idx < 0) return false;
  const win = s.slice(Math.max(0, idx - dist), idx + String(name).length + dist);
  return re.test(win);
};

export function createPointsEngine(getCtx) {
  const ctx = () => getCtx() || {};
  const rules = () => ({ ...DEFAULT_POINTS_SYSTEM, ...(ctx().rules || {}) });
  const dominance = () => Number(rules().dominanceThreshold) || 100;
  const gate = () => Number(rules().sympathyGate) || 85;

  function statsEnsure(st) {
    if (!st || typeof st !== 'object') return;
    if (!st.generalPoints || typeof st.generalPoints !== 'object' || Array.isArray(st.generalPoints)) st.generalPoints = {};
    if (!st.generalPairs || typeof st.generalPairs !== 'object' || Array.isArray(st.generalPairs)) st.generalPairs = {};
    if (!Array.isArray(st.pointsLog)) st.pointsLog = [];
    if (!st.charStats || typeof st.charStats !== 'object' || Array.isArray(st.charStats)) st.charStats = {};
    if (typeof st.statsTick !== 'number') st.statsTick = 0;
  }
  function resetPoints(st) {
    if (!st) return;
    st.generalPoints = {};
    st.generalPairs = {};
    st.pointsLog = [];
    st.charStats = {};
    st.statsTick = 0;
  }
  function getPoints(st, name) {
    statsEnsure(st);
    return Number(st.generalPoints[keyOf(name)] ?? 0) || 0;
  }
  function addPoints(st, name, delta, reason = '') {
    statsEnsure(st);
    const k = keyOf(name);
    const d = Number(delta);
    if (!k || !Number.isFinite(d) || !d) return null;
    const before = getPoints(st, k);
    const step = Math.max(-100, Math.min(100, Math.round(d)));
    const after = clamp(before + step, -100, 999);
    if (after === before) return null;
    st.generalPoints[k] = after;
    st.pointsLog.push({ name: String(name).trim(), delta: after - before, reason: String(reason || '').slice(0, 100), ts: Date.now() });
    st.pointsLog = st.pointsLog.slice(-30);
    if (st.charStats[k]) st.charStats[k].lastActiveTick = st.statsTick;
    return { name: String(name).trim(), before, after, delta: after - before, reason };
  }
  function initCharStats(st, name) {
    statsEnsure(st);
    const k = keyOf(name);
    if (!k) return null;
    let preset = null;
    for (const list of [ctx().backgroundCast?.characters, ctx().encounterCast?.characters]) {
      const found = (list || []).find(c => keyOf(c?.name) === k);
      if (found?.stats) { preset = found.stats; break; }
    }
    if (!st.charStats[k]) {
      st.charStats[k] = {
        mood: 5,
        lust: Number(preset?.lust ?? rnd10()),
        openness: Number(preset?.openness ?? rnd10()),
        karma: Number(preset?.karma ?? rnd10()),
        indifference: Number(preset?.indifference ?? rnd10()),
        desire: Number(preset?.desire ?? rnd10()),
        jealousy: Number(preset?.jealousy ?? (1 + Math.floor(Math.random() * 5))),
        initiative: Number(preset?.initiative ?? (1 + Math.floor(Math.random() * 5))),
        lastActiveTick: st.statsTick,
      };
    }
    const s = st.charStats[k];
    s.mood = clamp(Number(s.mood ?? 5), 0, 20);
    s.lust = clamp(Number(s.lust ?? 5), 1, 10);
    s.openness = clamp(Number(s.openness ?? 5), 0, 10);
    s.karma = clamp(Number(s.karma ?? 5), 1, 10);
    s.indifference = clamp(Number(s.indifference ?? 5), 1, 10);
    s.desire = clamp(Number(s.desire ?? 5), 0, 10);
    s.jealousy = clamp(Math.round(Number(s.jealousy ?? (1 + Math.floor(Math.random() * 5)))), 1, 5);
    s.initiative = clamp(Math.round(Number(s.initiative ?? (1 + Math.floor(Math.random() * 5)))), 1, 5);
    if (preset && !s.presetApplied) {
      for (const field of ['lust', 'openness', 'karma', 'indifference', 'jealousy', 'initiative']) {
        if (Number.isFinite(Number(preset[field]))) s[field] = clamp(Number(preset[field]), 1, STAT_FIELDS.find(([k]) => k === field)?.[2] || 10);
      }
      s.presetApplied = true;
    }
    if (typeof s.lastActiveTick !== 'number') s.lastActiveTick = st.statsTick;
    return s;
  }
  function canonicalNames(st) {
    const out = [];
    const push = n => {
      const s = String(n || '').trim();
      if (s && !out.some(x => keyOf(x) === keyOf(s))) out.push(s);
    };
    for (const n of [
      ...(st?.generalParticipants || []),
      ...(st?.generalActive || []),
      ...(st?.scenario?.participants || []),
      ...Object.keys(st?.generalPoints || {}),
      ...Object.keys(st?.generalPairs || {}).flatMap(k => String(k).split('|')),
      ...Object.keys(st?.charStats || {}),
      ...(ctx().encounterCast?.characters || []).map(c => c.name),
      ...(ctx().backgroundCast?.characters || []).map(c => c.name),
      ...(ctx().world?.people || []).map(p => typeof p === 'string' ? p : p?.name),
      ...(st?.customPeople || []).map(p => p?.name),
      'Кира', 'София', 'Игрок',
    ]) push(n);
    return out;
  }
  function resolveName(st, raw) {
    const s = String(raw || '').trim().replace(/^[@«"\[(]+|[»"\])]+$/g, '').replace(/:$/, '').trim();
    if (!s) return '';
    const all = canonicalNames(st).sort((a, b) => b.length - a.length);
    const exact = all.find(n => keyOf(n) === keyOf(s));
    if (exact) return exact;
    const contains = all.find(n => keyOf(s).includes(keyOf(n)) && keyOf(n).length >= 3);
    if (contains) return contains;
    const reverse = all.find(n => keyOf(n).includes(keyOf(s)) && keyOf(s).length >= 4);
    return reverse || s;
  }
  function seedPairFromBackground(a, b) {
    const list = ctx().backgroundCast?.characters || [];
    const ea = list.find(c => keyOf(c.name) === keyOf(a));
    const eb = list.find(c => keyOf(c.name) === keyOf(b));
    if (!ea || !eb) return null;
    const rel = [ea.relationships, eb.relationships].filter(Boolean).join(' ; ').toLowerCase();
    const na = keyOf(ea.name), nb = keyOf(eb.name);
    if (!rel.includes(na) && !rel.includes(nb)) return null;
    if (/(родствен|мать|мама|отец|папа|сын|дочь|сестра|брат|бабуш|дедуш|двоюрод|тётя|дядя|племян|родн)/.test(rel)) {
      return { status: 7, sympathy: 70 + Math.floor(Math.random() * 16), crush: rnd10() };
    }
    if (/(партн[её]р|муж|жена|любовник|любовниц|вместе|сожител|невест|жених|встреча[её]т)/.test(rel)) {
      return { status: 6, sympathy: 80 + Math.floor(Math.random() * 16), crush: 7 + Math.floor(Math.random() * 4) };
    }
    return { status: 1, sympathy: 25 + Math.floor(Math.random() * 20), crush: rnd10() };
  }
  const pairedCrush = () => (Number(rules().pairedCrushMin) || 7) + Math.floor(Math.random() * (11 - (Number(rules().pairedCrushMin) || 7)));
  function pairCrushEnsure(p, status) {
    if (status === 6 && (!(Number(p.crush) >= (Number(rules().pairedCrushMin) || 7)))) p.crush = pairedCrush();
    else p.crush = clamp(Math.round(Number(p.crush ?? rnd10())), Number(rules().crushMin) || 1, Number(rules().crushMax) || 10);
    return p;
  }
  function getPair(st, a, b) {
    statsEnsure(st);
    const key = pairKeyOf(a, b);
    if (!key) return null;
    if (!st.generalPairs[key]) {
      const [x, y] = key.split('|');
      st.generalPairs[key] = seedPairFromBackground(x, y) || { status: 0, sympathy: 10 + Math.floor(Math.random() * 20), crush: rnd10() };
    }
    return pairCrushEnsure(st.generalPairs[key]);
  }
  function setPair(st, a, b, { status, sympathy, crush } = {}) {
    const p = getPair(st, a, b);
    if (!p) return null;
    if (Number.isFinite(Number(status))) p.status = clamp(Math.round(Number(status)), 0, 7);
    if (Number.isFinite(Number(sympathy))) p.sympathy = clamp(Math.round(Number(sympathy)), 0, 100);
    if (Number.isFinite(Number(crush))) p.crush = clamp(Math.round(Number(crush)), Number(rules().crushMin) || 1, Number(rules().crushMax) || 10);
    return pairCrushEnsure(p, p.status);
  }
  function bumpPair(st, a, b, { ds = 0, minStatus = 0, maxStatus = 7, setStatus = null } = {}) {
    const p = getPair(st, a, b);
    if (!p) return null;
    if (ds) {
      const factor = Number(p.crush) === 1 ? 0.25 : Number(p.crush) === 10 ? 2 : 1;
      const scaled = ds > 0 ? round1(ds * factor) : ds;
      p.sympathy = clamp(Math.round((p.sympathy || 0) + scaled), 0, 100);
    }
    if (setStatus !== null) p.status = clamp(Math.round(Number(setStatus)), 0, 7);
    else if (minStatus > p.status && maxStatus >= p.status) p.status = clamp(minStatus, 0, 7);
    return pairCrushEnsure(p, p.status);
  }
  function pointsRoster(st, limit = 12) {
    const out = [];
    const push = n => {
      const s = String(n || '').trim();
      if (s && !/^(Игрок|Player|Егор)$/i.test(s) && !out.some(x => keyOf(x) === keyOf(s)) && out.length < limit) out.push(s);
    };
    for (const n of [
      ...(st?.generalActive || []),
      ...(st?.generalParticipants || []),
      ...(st?.scenario?.participants || []),
    ]) push(n);
    const rated = Object.entries(st?.generalPoints || {}).filter(([, v]) => Number(v) || 0)
      .sort((a, b) => Math.abs(Number(b[1])) - Math.abs(Number(a[1]))).map(([k]) => k);
    const pairNames = Object.keys(st?.generalPairs || {}).flatMap(k => String(k).split('|'));
    for (const n of [...rated, ...pairNames]) push(n);
    for (const n of (ctx().encounterCast?.characters || []).slice(0, 4).map(c => c.name)) push(n);
    for (const n of (ctx().backgroundCast?.characters || []).slice(0, 6).map(c => c.name)) push(n);
    return out;
  }
  // Справочник поведения добавляется в промт двумя блоками (начало и конец),
  // чтобы при обрезке контекста не терялись ни базы, ни модификаторы.
  function behaviorParts() {
    const full = String(ctx().behaviorGuide || '').trim();
    if (!full) {
      const compact = String(ctx().behaviorPrompt || '').trim();
      return compact ? { head: compact, tail: '' } : { head: '', tail: '' };
    }
    const cut = full.search(/^##\s*🔥\s*2️⃣/m);
    if (cut > 0) return { head: full.slice(0, cut).trim(), tail: full.slice(cut).trim() };
    const mid = Math.floor(full.length / 2);
    return { head: full.slice(0, mid).trim(), tail: full.slice(mid).trim() };
  }
  function behaviorHeadBlock() {
    const { head } = behaviorParts();
    return head ? `<ГРЯЗНЫЙ СПРАВОЧНИК ПОВЕДЕНИЯ · ЧАСТЬ 1/2>\n${head}\n</ГРЯЗНЫЙ СПРАВОЧНИК>` : '';
  }
  function behaviorTailBlock() {
    const { tail } = behaviorParts();
    return tail ? `<ГРЯЗНЫЙ СПРАВОЧНИК ПОВЕДЕНИЯ · ЧАСТЬ 2/2>\n${tail}\n</ГРЯЗНЫЙ СПРАВОЧНИК>` : '';
  }
  // Вызывается в начале игры, при добавлении персонажа и при создании фонового состава.
  function initializeCast(st, extraNames = []) {
    if (!st) return 0;
    statsEnsure(st);
    let count = 0;
    const all = [
      ...extraNames,
      ...(st.generalParticipants || []),
      ...(st.generalActive || []),
      ...(st.scenario?.participants || []),
      ...(ctx().backgroundCast?.characters || []).map(c => c.name),
      ...(ctx().encounterCast?.characters || []).map(c => c.name),
      ...Object.keys(st.charStats || {}),
    ];
    for (const n of all) {
      if (!n || /^(Игрок|Player)$/i.test(String(n))) continue;
      if (!st.charStats[keyOf(n)]) count++;
      initCharStats(st, n);
      if (!st.generalPoints[keyOf(n)]) st.generalPoints[keyOf(n)] = 0;
    }
    // Раздаём уровень симпатии всем парам фонового состава (и известным персонажам).
    const cast = canonicalNames(st).slice(0, 60);
    for (let i = 0; i < cast.length; i++) {
      for (let j = i + 1; j < cast.length; j++) getPair(st, cast[i], cast[j]);
    }
    return count;
  }
  function statSheetText(st, name) {
    statsEnsure(st);
    const s = initCharStats(st, name);
    if (!s) return '';
    const pts = getPoints(st, name);
    const lines = STAT_FIELDS.map(([key, label, max]) => {
      const v = key === 'openness' || key === 'desire' ? round1(s[key]) : Math.round(s[key]);
      return `${label}: ${v}/${max}`;
    });
    lines.push(`🏆 Очки: ${pts}/${dominance()}` + (pts >= dominance() ? ' 👑 ДОМИНАЦИЯ · общедоступная игрушка на поводке' : ''));
    return `${name}\n` + lines.join('\n');
  }
  function matrixText(st, names) {
    if (!names.length) return '';
    const head = '|       | ' + names.map(n => n.slice(0, 14)).join(' | ') + ' |';
    const sep = '|' + Array(names.length + 1).fill('---').join('|') + '|';
    const rows = names.map(a => '| ' + a.slice(0, 14).padEnd(12) + ' | ' + names.map(b => {
      if (keyOf(a) === keyOf(b)) return '—';
      const p = getPair(st, a, b);
      return p ? `${p.sympathy}/${p.status}/💘${p.crush}` : '10/0/💘5';
    }).join(' | ') + ' |');
    return [head, sep, ...rows].join('\n');
  }
  function pointsLine(st, names) {
    return names.map(n => {
      const pts = getPoints(st, n);
      return `${n}: ${pts}${pts >= dominance() ? ' 👑 ДОМИНАЦИЯ · на поводке' : ''}`;
    }).join('; ');
  }
  function pointsBlock(st, { compact = false } = {}) {
    statsEnsure(st);
    initializeCast(st);
    const r = rules();
    const behavior = !compact ? [behaviorHeadBlock(), behaviorTailBlock()].filter(Boolean).join('\n') : '';
    const names = pointsRoster(st, compact ? 8 : 14);
    return [
      '<ТАБЛИЦЫ ПЕРСОНАЖЕЙ / общая система>',
      '<КАК ИСПОЛЬЗОВАТЬ>',
      r.usage || STAT_USAGE,
      '</КАК ИСПОЛЬЗОВАТЬ>',
      behavior,
      `Очки: ${pointsLine(st, names)}`,
      compact ? '' : (r.simulationDirective || DEFAULT_POINTS_SYSTEM.simulationDirective),
      '<ТАБЛИЦЫ>',
      ...names.map(n => statSheetText(st, n)),
      '</ТАБЛИЦЫ>',
      '<СИМПАТИЯ И СТАТУСЫ (каждый с каждым)>',
      matrixText(st, names),
      `Статусы: ${(r.statuses || DEFAULT_POINTS_SYSTEM.statuses).join('; ')}. Ячейка «симпатия/статус/краш», симпатия 0–100, краш 1–10. Родственник (7) или партнёр (6): близость и флирт только при симпатии ≥${gate()}.`,
      '</СИМПАТИЯ И СТАТУСЫ>',
      '</ТАБЛИЦЫ ПЕРСОНАЖЕЙ>',
    ].filter(Boolean).join('\n');
  }
  // Краткая расшифровка + таблица конкретного персонажа перед отправкой его промта.
  function charStatPrompt(st, name, { withSheet = true } = {}) {
    statsEnsure(st);
    initCharStats(st, name);
    const r = rules();
    const behavior = behaviorTailBlock() || (ctx().behaviorPrompt
      ? `<ГРЯЗНЫЙ СПРАВОЧНИК ПОВЕДЕНИЯ>\n${ctx().behaviorPrompt}\n</ГРЯЗНЫЙ СПРАВОЧНИК>` : '');
    const others = pointsRoster(st, 10).filter(n => keyOf(n) !== keyOf(name)).slice(0, 7);
    const rels = others.map(n => {
      const p = getPair(st, name, n);
      return `${n}: ${p ? p.sympathy + '/' + p.status + '/💘' + p.crush : '10/0/💘5'}`;
    }).join('; ');
    return [
      `<ПЕРСОНАЖ: ${name} / краткая расшифровка>`,
      behavior || (r.usage || STAT_USAGE),
      withSheet ? statSheetText(st, name) : '',
      rels ? `Симпатия/статус/краш: ${rels}` : '',
      `Статусы: ${(r.statuses || DEFAULT_POINTS_SYSTEM.statuses).join('; ')}; с 7 и 6 близость только при ≥${gate()}.`,
      `</ПЕРСОНАЖ>`,
    ].filter(Boolean).join('\n');
  }
  function pointsCompactLine(st) {
    statsEnsure(st);
    const names = pointsRoster(st, 8);
    const top = [...names].sort((a, b) => getPoints(st, b) - getPoints(st, a)).slice(0, 4)
      .map(n => `${n} ${getPoints(st, n)}${getPoints(st, n) >= dominance() ? '👑' : ''}`).join(' · ');
    const pairs = Object.keys(st.generalPairs || {}).length;
    return top ? `${top} · пар: ${pairs}` : 'все 0 · пар: 0';
  }
  function rulesText() {
    const r = ctx().rules || {};
    return [r.title, ...(Array.isArray(r.rules) ? r.rules : [])].filter(Boolean).join('\n');
  }
  function pointsSummaryText(st) {
    statsEnsure(st);
    initializeCast(st);
    const names = pointsRoster(st, 30).sort((a, b) => getPoints(st, b) - getPoints(st, a));
    const rows = names.map(n => {
      const p = getPoints(st, n);
      const s = initCharStats(st, n);
      return `• ${n}: 🏆 ${p}${p >= dominance() ? ' 👑 ДОМИНАЦИЯ / общедоступная игрушка на поводке' : ''} · ❤${Math.round(s.mood)}/20 🔥${s.lust} 🗣${round1(s.openness)} ⚖${s.karma} 🥱${s.indifference} 💓${round1(s.desire)} 💢${s.jealousy}/5`;
    });
    const log = (st.pointsLog || []).slice(-5).reverse()
      .map(l => `  ${l.name} ${l.delta > 0 ? '+' : ''}${l.delta}${l.reason ? ' (' + l.reason + ')' : ''}`);
    return ['🏆 Очки и таблица персонажей:', ...rows,
      log.length ? 'Последние изменения:\n' + log.join('\n') : '',
      rulesText()].filter(Boolean).join('\n');
  }
  function relationsText(st, filterName = '') {
    statsEnsure(st);
    initializeCast(st);
    const allNames = pointsRoster(st, 30);
    const names = filterName
      ? allNames.filter(n => keyOf(n).includes(keyOf(filterName)) || Object.keys(st.generalPairs || {}).some(k => {
        const [a, b] = k.split('|');
        return (keyOf(a) === keyOf(filterName) && keyOf(n) === keyOf(b)) || (keyOf(b) === keyOf(filterName) && keyOf(n) === keyOf(a));
      }))
      : allNames.slice(0, 14);
    const legend = `Статусы: ${(rules().statuses || DEFAULT_POINTS_SYSTEM.statuses).join('; ')}. Ячейка: симпатия/статус/💘краш (1–10). Близость с родственником (7) или партнёром (6) только при симпатии ≥${gate()}. Краш 1 — отвращение, симпатия растёт медленно; 10 — быстро; в паре (6) краш всегда высокий.`;
    const special = Object.entries(st.generalPairs || {}).map(([k, p]) => {
      const [a, b] = k.split('|');
      if (filterName && keyOf(a) !== keyOf(filterName) && keyOf(b) !== keyOf(filterName)) return '';
      if (p.status < 3 && p.sympathy < 50) return '';
      return `• ${resolveName(st, a)} ↔ ${resolveName(st, b)}: ${p.sympathy}/100 · ${POINTS_STATUS[p.status] || p.status} · 💘краш ${p.crush}/10`;
    }).filter(Boolean);
    return ['💞 Таблица симпатии и статусов:', matrixText(st, names), legend,
      special.length ? 'Заметные связи:\n' + special.join('\n') : ''].filter(Boolean).join('\n');
  }
  function statsSummaryText(st, name = '') {
    statsEnsure(st);
    initializeCast(st);
    const names = name ? [resolveName(st, name)] : pointsRoster(st, 30);
    return ['📊 Таблица персонажей:', ...names.map(n => statSheetText(st, n))].filter(Boolean).join('\n\n');
  }

  // Единый системный пересчёт после каждого сообщения/события. Промты не содержат правил начисления.
  function recalcAfterMessage(st, rawText, { actors = [], scene = false } = {}) {
    statsEnsure(st);
    initializeCast(st);
    const sText = String(rawText || '');
    if (!sText.trim()) return { changes: [], pairs: [] };
    const beforeLog = st.pointsLog?.length || 0;
    const beforePairs = JSON.stringify(st.generalPairs);
    if (scene) st.statsTick = (st.statsTick || 0) + 1;
    const roster = canonicalNames(st).sort((a, b) => b.length - a.length);
    const mentioned = roster.filter(n => {
      if (/^(Игрок|Player|Егор)$/i.test(n)) return false;
      return new RegExp('(?:^|[\\s@,;:«"(])' + escRe(n) + '(?![\\p{L}\\d_])', 'iu').test(sText);
    }).slice(0, 10);
    const actorKeys = new Set(actors.map(keyOf));
    const give = (name, delta, reason) => addPoints(st, resolveName(st, name), delta, reason);
    const stat = (name, field, d) => {
      const n = resolveName(st, name);
      if (!n || /^(Игрок|Player)$/i.test(n)) return;
      const stRow = initCharStats(st, n);
      if (!stRow) return;
      stRow[field] = clamp(round1(Number(stRow[field] || 0) + Number(d)),
        field === 'mood' ? 0 : field === 'openness' || field === 'desire' ? 0 : 1,
        STAT_FIELDS.find(([k]) => k === field)?.[2] || 10);
      if (d > 0) stRow.lastActiveTick = st.statsTick;
    };
    const sexEvent = /(секс[-\s]?ивент|секс ивент|вечеринк|орги)/i.test(sText);
    const sexTalk = /(секс|фетиш|похот|интим|эротик|соблазн|флирт|спальн)/i.test(sText);
    const groupSex = /(больше чем с одним|с несколькими|с двумя|группов|орги|втроём|вчетвером)/i.test(sText);
    const force = /(без согласия|принуд|насиль|взял[и]? силой|силой забрал)/i.test(sText);
    const realized = /(реализовал|сбыл(ась|ось)?|исполнил|достиг|цель|фетиш|типаж)/i.test(sText);
    const proposal = /(предложил[а]?)/i.test(sText) && /(согласил|пошли|отправил|реализован|сыграл|принял)/i.test(sText);
    const newRel = /(стали парой|начали встречаться|вступили в отношения|стали любовник|объявили о связ)/i.test(sText);
    const noFeelings = /(без чувств|без симпатии|ради очков|постоянный секс)/i.test(sText);
    const idle = /(без инициативы|ничего не сделал|только наблюдал|молча наблюда|пассивен|пассивн|бездейств)/i.test(sText);
    const privateTalk = /(наедине|один на один|одна на одном|тет[еа]-а-тет|уединил|уединен|шептал|шепну|закрытой дверью)/i.test(sText);
    const cheating = /(измен[аиел]|переспал с другим|переспал с третьим|уш[её]л к другому|ушл[аи] к другому)/i.test(sText);
    const tabooSex = /(родствен|инцест|табу|измен[аиел]|чужим партн[её]ром)/i.test(sText) && /(секс|переспал|интим|близост|флирт|поцеловал)/i.test(sText);
    const getStat = (name, field) => initCharStats(st, resolveName(st, name))?.[field];
    const isRepulsed = (a, b) => Number(getPair(st, a, b)?.crush) === 1;
    const repulsed = new Set();
    for (let i = 0; i < mentioned.length; i++) {
      for (let j = i + 1; j < mentioned.length; j++) {
        if (isRepulsed(mentioned[i], mentioned[j])) {
          repulsed.add(keyOf(mentioned[i]));
          repulsed.add(keyOf(mentioned[j]));
        }
      }
    }
    const sexCap = (name, base) => (repulsed.has(keyOf(name)) && base > 0 ? Math.min(4, base) : base);
    const tabooGate = karma => {
      const k = clamp(Math.round(Number(karma) || 5), 1, 10);
      if (k <= 1) return 0;
      if (k < 5) return (k - 1) * 25;
      return Number(rules().tabooKarma5Sympathy) || 100;
    };
    const hasPartner = n => Object.entries(st.generalPairs || {}).some(([k, p]) =>
      Number(p.status) === 6 && k.split('|').some(x => keyOf(x) === keyOf(n)));
    const tabooAllowed = (a, b) => {
      const p = getPair(st, a, b);
      if (!p || Number(p.crush) === 1 || Number(p.crush) < 4) return false;
      const carrier = hasPartner(a) ? a : hasPartner(b) ? b : a;
      if ((p.sympathy || 0) < tabooGate(getStat(carrier, 'karma'))) return false;
      return Number(p.crush) >= 7 || Math.random() < (Number(p.crush) - 1) / 10;
    };

    // 1. Настроение и очки за участие / инициативу / реализацию / бездействие.
    for (const n of mentioned) {
      const active = actorKeys.has(keyOf(n)) || nameNear(sText, n, /(сказал|ответил|произн|улыбн|сделал|предложил|позвал|подошёл|подошла|вошёл|вошла|вступил|заговорил)/i, 90);
      stat(n, 'mood', 1);
      if (nameNear(sText, n, /(инициир|инициатив|перв(ым|ой)|затеял|затеяла|повёл|повела|позвал|предложил)/i)) {
        stat(n, 'mood', 2);
      }
      if (nameNear(sText, n, /(реализовал|сбыл|исполнил|достиг|цель|фетиш|типаж)/i, 80)) {
        stat(n, 'mood', 10);
        stat(n, 'openness', 3);
        give(n, 10, 'реализация цели / фетиша / типажа');
      }
      if (sexTalk && !repulsed.has(keyOf(n))) {
        stat(n, 'openness', 0.3);
        stat(n, 'desire', 2);
      }
      if (nameNear(sText, n, /(рассказал[а]?.*фетиш|делил[а]?сь.*фетиш|повед[а]л[а]? о фетиш)/i, 100)) {
        stat(n, 'openness', 1);
      }
      if (nameNear(sText, n, /(при интиме|присутств|участвов|был[а]? рядом)/i, 90) && /(интим|секс)/i.test(sText)) {
        stat(n, 'openness', 1);
      }
      if (groupSex && /(участв|был|была|присоед|секс)/i.test(sText)) stat(n, 'openness', 3);
      if (!repulsed.has(keyOf(n)) && nameNear(sText, n, /(флирт|заигрыв|соблазн|поцеловал|притянул)/i, 90)) stat(n, 'desire', 2);
      if (noFeelings && /(секс|интим|переспал)/i.test(sText)) give(n, sexCap(n, 20), 'постоянный секс без чувств ради очков');
      if (idle && nameNear(sText, n, /(наблюдал|молчал|ничего не сделал|без инициативы|пассив)/i, 80)) give(n, -10, 'без инициативы');
    }
    // 2. Ивенты, отношения, соблазнение, принуждение, предложения.
    if (sexEvent) {
      const org = mentioned.find(n => nameNear(sText, n, /(пров[её]л|организовал|затеял|вела? ивент|устроил)/i, 70));
      if (org) give(org, sexCap(org, 20), 'проведение секс-ивента');
      for (const n of mentioned) if (/(ивент|участв|пришл|присоед|присутств)/i.test(sText)) give(n, sexCap(n, 10), 'посещение секс-ивента');
    }
    if (newRel && mentioned.length >= 2) {
      const [a, b] = mentioned;
      give(a, 50, 'отношения не с игроком');
      give(b, 50, 'отношения не с игроком');
      setPair(st, a, b, { status: 6, sympathy: Math.max(gate(), getPair(st, a, b)?.sympathy || 0) });
    }
    if (/(соблазнил|совратил|склонил|завоевал)/i.test(sText)) {
      const actor = mentioned.find(n => nameNear(sText, n, /(соблазнил|совратил|склонил|завоевал)/i, 60));
      if (actor) give(actor, 10, /(родствен|партн[её]р|запрет|недоступ|магич|ведьм|фейри|суккуб|дух)/i.test(sText) ? 'соблазнение недоступного / магического существа' : 'соблазнение');
    }
    if (proposal) {
      const actor = mentioned.find(n => nameNear(sText, n, /предложил/i, 60));
      if (actor) give(actor, /(игр|сближен|поигра)/i.test(sText) ? 10 : 5, 'реализованное предложение');
    }
    if (force) {
      const victim = mentioned.find(n => nameNear(sText, n, /(без согласия|принуд|насиль|силой)/i, 80));
      if (victim) stat(victim, 'mood', -5);
      const actor = mentioned.find(n => nameNear(sText, n, /(принудил|силой|насиль)/i, 60));
      if (actor) give(actor, sexCap(actor, 10), 'взяли силой');
    }
    // 3. Симпатия и статусы пар по ходу текста.
    for (let i = 0; i < mentioned.length; i++) {
      for (let j = i + 1; j < mentioned.length; j++) {
        const a = mentioned[i], b = mentioned[j];
        const win = sText.slice(Math.max(0, sText.indexOf(a) - 60), sText.indexOf(b) + String(b).length + 60);
        const repel = isRepulsed(a, b);
        const taboo = tabooSex && (getPair(st, a, b)?.status === 7 || hasPartner(a) || hasPartner(b));
        if (newRel) bumpPair(st, a, b, { ds: 10, setStatus: 6 });
        else if (repel && /(флирт|искр|соблазн|поцеловал|секс|интим|переспал)/i.test(win)) bumpPair(st, a, b, { ds: -2 });
        else if (noFeelings && /(секс|интим|переспал)/i.test(win)) bumpPair(st, a, b, { ds: 2, minStatus: 4 });
        else if (taboo && /(флирт|искр|соблазн|поцеловал|секс|интим|переспал)/i.test(win)) {
          if (tabooAllowed(a, b)) bumpPair(st, a, b, { ds: 3, minStatus: 3 });
          else bumpPair(st, a, b, { ds: -3 });
        }
        else if (/(флирт|искр|соблазн|поцеловал)/i.test(win)) bumpPair(st, a, b, { ds: 3, minStatus: 3 });
        else if (/(подруг|друг|поссорил|обидел|конфликт)/i.test(win)) {
          if (/(поссорил|обидел|конфликт)/i.test(win)) bumpPair(st, a, b, { ds: -5 });
          else bumpPair(st, a, b, { ds: 2, minStatus: 2 });
        } else bumpPair(st, a, b, { ds: 1, minStatus: 1 });
      }
    }
    // 3b. Ревность в парах (статус 6): 5 ссорится при разговоре наедине, 3+ рвёт при измене, 1 accepting.
    for (const [k, p] of Object.entries(st.generalPairs || {})) {
      if (Number(p.status) !== 6) continue;
      const [x, y] = k.split('|').map(z => resolveName(st, z));
      const j = Number(getStat(x, 'jealousy') ?? 3);
      const j2 = Number(getStat(y, 'jealousy') ?? 3);
      if (cheating && mentioned.some(m => keyOf(m) !== keyOf(x) && keyOf(m) !== keyOf(y))) {
        for (const [self, other, selfJ] of [[x, y, j], [y, x, j2]]) {
          if (selfJ >= 3 && (actorKeys.has(keyOf(self)) || nameNear(sText, self, /(узнал|застал|обнаружил|видел|видела)/i, 120))) {
            setPair(st, self, other, { status: 0, sympathy: Math.max(0, (getPair(st, self, other)?.sympathy || 0) - 20) });
            stat(self, 'mood', -5);
          } else if (selfJ === 2) bumpPair(st, self, other, { ds: -5 });
        }
      } else if (privateTalk && mentioned.some(m => keyOf(m) !== keyOf(x) && keyOf(m) !== keyOf(y))) {
        for (const [self, other, selfJ] of [[x, y, j], [y, x, j2]]) {
          if (selfJ >= 5) {
            stat(self, 'mood', -3);
            bumpPair(st, self, other, { ds: -8 });
          } else if (selfJ === 4) {
            stat(self, 'mood', -2);
            bumpPair(st, self, other, { ds: -4 });
          }
        }
      }
    }
    // 4. Затухание желания после сцены и штраф за долгое бездействие.
    if (scene) {
      for (const n of pointsRoster(st, 40)) {
        const row = initCharStats(st, n);
        if (!row) continue;
        row.desire = clamp(round1(Number(row.desire) - (10 - row.lust)), 0, 10);
        if (actorKeys.has(keyOf(n)) || mentioned.some(m => keyOf(m) === keyOf(n))) {
          row.lastActiveTick = st.statsTick;
        } else if ((st.statsTick - (row.lastActiveTick || 0)) >= 3) {
          row.mood = clamp(Number(row.mood) - 5, 0, 20);
          row.lastActiveTick = st.statsTick;
        }
      }
    }
    const changes = (st.pointsLog || []).slice(beforeLog);
    const pairsChanged = JSON.stringify(st.generalPairs) !== beforePairs;
    return { changes, pairsChanged };
  }

  return {
    statsEnsure, resetPoints, getPoints, addPoints,
    getPair, setPair, bumpPair, resolveName, canonicalNames, pointsRoster, initializeCast,
    initCharStats, statSheetText, statsSummaryText,
    behaviorParts, behaviorHeadBlock, behaviorTailBlock,
    pointsBlock, charStatPrompt, pointsCompactLine, pointsSummaryText, relationsText, rulesText,
    recalcAfterMessage,
  };
}
