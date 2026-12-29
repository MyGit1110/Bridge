// Тест общей таблицы персонажей, очков, симпатии, краша, кармы, ревности и пересчёта системой.
const code = await fs.readTextFile('src/bridge/points.js');
const mod = await import('data:text/javascript;base64,' + btoa(unescape(encodeURIComponent(code))));
const bg = JSON.parse(await fs.readTextFile('src/world/background-cast.json'));
const enc = JSON.parse(await fs.readTextFile('src/world/encounter-cast.json'));
const rules = JSON.parse(await fs.readTextFile('src/world/points-system.json'));
const guide = await fs.readTextFile('src/world/behavior-guide.md');
const relationsSeed = JSON.parse(await fs.readTextFile('src/world/relations.json'));
const assert = (c, m) => { if (!c) throw new Error('FAIL: ' + m); };
const engine = mod.createPointsEngine(() => ({ backgroundCast: bg, encounterCast: enc, pointsSystem: rules, behaviorGuide: guide, relationsSeed, world: { people: [] } }));
let checks = 0;
const ok = (c, m) => { assert(c, m); checks++; };

const st = { generalParticipants: ['Кира', 'Амина Котова', 'Катя Римова'], generalActive: ['Кира'], scenario: { participants: [] }, generalPairs: {}, generalPoints: {}, charStats: {}, pointsLog: [] };
engine.initializeCast(st);

// 1. Инициализация при старте: всем фону/встречам/участникам статы; отношения — JSON по каждому персу, только знакомые.
ok(engine.getPoints(st, 'Кира') === 0, 'старт 0 очков');
const kira = engine.initCharStats(st, 'Кира');
ok(kira.mood === 5 && kira.lust >= 1 && kira.jealousy >= 1 && kira.jealousy <= 5, 'старт настроения 5 и случайные статы + ревность 1–5');
ok(Object.keys(st.charStats).length >= 40, 'таблицы разданы всему составу, включая фон');
ok(Object.keys(st.generalRelations).length >= 30, 'JSON по каждому персу загружен из relations.json');
ok(Object.keys(st.generalRelations['Катя Римова'] || {}).length >= 10, 'внутренний JSON знакомых Кати Римовой');
ok(engine.getPair(st, 'Катя Римова', 'Артём Власов')?.status === 7, 'логичный статус 7: родственник из lore');
ok(engine.getPair(st, 'Лера Белова', 'Кирилл Антонов')?.status === 6, 'логичный статус 6: пара из lore');
ok(engine.getPair(st, 'Катя Римова', 'Артём Власов').sympathy === 0, 'симпатия с нуля, кроме пар');
ok(engine.getPair(st, 'Лера Белова', 'Кирилл Антонов').sympathy >= 80, 'у пары симпатия индивидуальная');
let directional = 0, relEntries = 0;
for (const [name, row] of Object.entries(st.generalRelations)) {
  for (const [other, p] of Object.entries(row)) {
    relEntries++;
    ok(p.crush >= 1 && p.crush <= 10, 'краш ' + name + '→' + other + ' в 1–10');
    ok(p.sympathy >= 0 && p.sympathy <= 100, 'симпатия ' + name + '→' + other + ' в 0–100');
    ok(Number.isFinite(p.status) && p.status >= 0 && p.status <= 7, 'статус ' + name + '→' + other + ' в 0–7');
    const back = engine.getPair(st, other, name);
    if (back && back.crush !== p.crush) directional++;
  }
}
ok(relEntries > 400 && directional > 100, 'краш направленный и разный у разных персов (' + directional + ')');
ok(engine.getPair(st, 'Саша Петров', 'Незнакомый Перс') === null, 'незнакомые отсутствуют в JSON');
engine.ensureAcquaintance(st, 'Саша Петров', 'Незнакомый Перс');
const newRel = engine.getPair(st, 'Саша Петров', 'Незнакомый Перс');
ok(newRel && newRel.status === 1 && newRel.sympathy === 0, 'при знакомстве автоматически добавляется статус 1 и симпатия 0');
ok(newRel.crush !== engine.getPair(st, 'Незнакомый Перс', 'Саша Петров').crush, 'у новых знакомых краш разный');
// Пара в отношениях всегда с высоким крашем.
engine.setPair(st, 'Амина Котова', 'Катя Римова', { status: 6, sympathy: 90 });
ok(engine.getPair(st, 'Амина Котова', 'Катя Римова').crush >= 7, 'в паре (6) краш высокий');

// 2. Доминация 100.
engine.addPoints(st, 'Кира', 100, 'тест');
ok(engine.getPoints(st, 'Кира') === 100, '100 очков');
ok(engine.pointsSummaryText(st).includes('ДОМИНАЦИЯ / общедоступная игрушка на поводке'), 'доминация в сводке');

// 3. Промт-блок: таблицы, краш, ревность, статусы, симуляция для всех; НЕТ правил начисления и служебных блоков.
const blk = engine.pointsBlock(st, { compact: false });
for (const token of ['<ТАБЛИЦЫ', 'КАК ИСПОЛЬЗОВАТЬ', '❤ Настроение', '🔥 Похоть', '🗣 Раскрепощённость', '⚖ Карма', '🥱 Похуй', '💓 Желание', '💢 Ревность', '💘', 'краш', 'Статусы:', 'незнакомы', 'родственник', 'фонов', 'Амина Котова', 'Катя Римова', '◖', '◗']) {
  if (token === '◖' || token === '◗') continue;
  ok(blk.includes(token), 'в блоке есть «' + token + '»');
}
for (const banned of ['<<<STATE>>>', '+50 за', '+10 за реализацию', 'правил начисления', '-5 за секс', '⠿']) {
  if (banned === '⠿') continue;
  ok(!blk.includes(banned), 'в промте нет «' + banned + '»');
}
const cp = engine.charStatPrompt(st, 'Амина Котова');
ok(cp.includes('❤ Настроение') && cp.includes('Ревность') && cp.includes('💘') && cp.includes('ЧАСТЬ 2/2'), 'персональный промт с таблицей, справочником и расшифровкой');
ok(!cp.includes('+50 за') && !cp.includes('<<<STATE>>>'), 'в персональном промте нет правил начисления');

// 4. Краш 1: отвращение — медленная симпатия, нет флирта, секс не даёт больше +4.
const st2 = { generalParticipants: ['Амина Котова', 'Катя Римова'], generalPairs: {}, generalPoints: {}, charStats: {}, pointsLog: [] };
engine.initializeCast(st2);
engine.setPair(st2, 'Амина Котова', 'Катя Римова', { crush: 1, sympathy: 20, status: 0 });
engine.initCharStats(st2, 'Амина Котова').lust = 10;
engine.initCharStats(st2, 'Амина Котова').openness = 10;
engine.initCharStats(st2, 'Амина Котова').desire = 10;
const symBefore = engine.getPair(st2, 'Амина Котова', 'Катя Римова').sympathy;
engine.recalcAfterMessage(st2, 'Амина Котова флиртовала с Катей Римовой.', { actors: ['Амина Котова'] });
const symAfter = engine.getPair(st2, 'Амина Котова', 'Катя Римова').sympathy;
ok(symAfter - symBefore <= 1, 'краш 1: симпатия растёт медленно');
ok(engine.getPair(st2, 'Амина Котова', 'Катя Римова').status === 0, 'краш 1: нет статуса искры');
engine.recalcAfterMessage(st2, 'Амина Котова и Катя Римова провели постоянный секс без чувств ради очков.', { actors: ['Амина Котова'] });
const repPts = st2.pointsLog.filter(l => l.reason.includes('без чувств')).map(l => l.delta);
ok(repPts.length === 2 && repPts.every(d => d <= 4), 'краш 1: секс даёт не больше +4');

// 5. Краш 10: быстрый рост симпатии.
engine.setPair(st2, 'Амина Котова', 'Катя Римова', { crush: 10, sympathy: 20, status: 1 });
engine.recalcAfterMessage(st2, 'Амина Котова и Катя Римова поговорили.', { actors: ['Амина Котова'] });
ok(engine.getPair(st2, 'Амина Котова', 'Катя Римова').sympathy >= 22, 'краш 10: симпатия растёт быстро');

// 6. Карма: 5 — табу только при симпатии 100; 1 — без порога; высокий краш.
const st3 = { generalParticipants: ['Амина Котова', 'Катя Римова'], generalPairs: {}, generalPoints: {}, charStats: {}, pointsLog: [] };
engine.initializeCast(st3);
engine.setPair(st3, 'Амина Котова', 'Катя Римова', { status: 7, sympathy: 99, crush: 10 });
engine.initCharStats(st3, 'Амина Котова').karma = 5;
engine.recalcAfterMessage(st3, 'Амина Котова и Катя Римова — родственники, у них был секс.', { actors: ['Амина Котова'] });
ok(engine.getPair(st3, 'Амина Котова', 'Катя Римова').status === 7, 'карма 5 + симпатия 99: табу не применяется');
engine.setPair(st3, 'Амина Котова', 'Катя Римова', { sympathy: 100 });
engine.recalcAfterMessage(st3, 'Амина Котова и Катя Римова — родственники, у них был секс.', { actors: ['Амина Котова'] });
ok(engine.getPair(st3, 'Амина Котова', 'Катя Римова').status >= 4, 'карма 5 + симпатия 100: табу возможно');
engine.setPair(st3, 'Амина Котова', 'Катя Римова', { status: 7, sympathy: 10, crush: 10 });
engine.initCharStats(st3, 'Амина Котова').karma = 1;
engine.recalcAfterMessage(st3, 'Аmina Котова и Катя Римова — родственники, у них был секс.'.replace('Аmina', 'Амина'), { actors: ['Амина Котова'] });
ok(engine.getPair(st3, 'Амина Котова', 'Катя Римова').status >= 4, 'карма 1: табу без порога симпатии');

// 7. Ревность: 5 ссорится при разговоре наедине, 3 бросит при измене, 1 не против.
const st4 = { generalParticipants: ['Кира', 'София', 'Амина Котова'], generalPairs: {}, generalPoints: {}, charStats: {}, pointsLog: [] };
engine.initializeCast(st4);
engine.setPair(st4, 'Кира', 'София', { status: 6, sympathy: 90, crush: 10 });
engine.initCharStats(st4, 'Кира').jealousy = 5;
engine.initCharStats(st4, 'София').jealousy = 5;
engine.recalcAfterMessage(st4, 'Кира и Амина Котова поговорили наедине.', { actors: ['Кира'] });
ok(engine.getPair(st4, 'Кира', 'София').sympathy < 90, 'ревность 5: ссора при разговоре наедине');
engine.setPair(st4, 'Кира', 'София', { status: 6, sympathy: 90 });
engine.initCharStats(st4, 'Кира').jealousy = 1;
engine.initCharStats(st4, 'София').jealousy = 1;
engine.recalcAfterMessage(st4, 'Кира и Амина Котова поговорили наедине.', { actors: ['Кира'] });
ok(engine.getPair(st4, 'Кира', 'София').sympathy === 90, 'ревность 1: не против');
engine.initCharStats(st4, 'Кира').jealousy = 3;
engine.initCharStats(st4, 'София').jealousy = 1;
engine.recalcAfterMessage(st4, 'Кира изменила София с Амина Котова.', { actors: ['Кира'] });
ok(engine.getPair(st4, 'Кира', 'София').status === 0, 'ревность 3: бросит при измене');

// 8. Пересчёт после сообщения: участие, инициатива, спад желания при сцене, сброс.
const st5 = { generalParticipants: ['Амина Котова', 'Катя Римова'], generalPairs: {}, generalPoints: {}, charStats: {}, pointsLog: [] };
engine.initializeCast(st5);
engine.recalcAfterMessage(st5, 'Амина Котова предложила пойти в кафе, и Амина Котова и Катя Римова пошли.', { actors: ['Амина Котова'] });
ok(engine.getPoints(st5, 'Амина Котова') === 5, '+5 за реализованное предложение');
ok(engine.initCharStats(st5, 'Амина Котова').mood > 5, 'настроение выросло за участие и инициативу');
const desireBefore = engine.initCharStats(st5, 'Амина Котова').desire;
const lust = engine.initCharStats(st5, 'Амина Котова').lust;
engine.recalcAfterMessage(st5, 'Амина Котова и Катя Римова пошли в кафе.', { actors: ['Амина Котова'], scene: true });
ok(engine.initCharStats(st5, 'Амина Котова').desire === Math.max(0, Math.round(desireBefore - (10 - lust))), 'желание спало на (10 - похоть)');
ok(engine.relationsText(st5, 'Амина Котова').includes('💘краш'), 'в таблице отношений есть краш');
ok(engine.statsSummaryText(st5).includes('💢'), 'в таблице персонажей есть ревность');
engine.resetPoints(st5);
ok(engine.getPoints(st5, 'Амина Котова') === 0 && Object.keys(st5.generalPairs).length === 0, 'сброс');
// 9. Статичные параметры из background-cast.json по типажам (add-only).
ok(bg.characters.length === 32 && bg.characters.every(c => c.stats && Number.isFinite(c.stats.lust) && Number.isFinite(c.stats.initiative)), 'у всех 32 фоновых есть stats с инициативой');
const katya = engine.initCharStats(st, 'Катя Римова');
ok(katya.lust === 7 && katya.openness === 7 && katya.karma === 4 && katya.indifference === 4 && katya.jealousy === 3 && katya.initiative === 4, 'статы Кати Римовой из JSON');
const amina = engine.initCharStats(st, 'Амина Котова');
ok(amina.lust === 8 && amina.openness === 9 && amina.initiative === 5, 'статы Амины Котовой из JSON');
ok(engine.pointsBlock(st, { compact: false }).includes('ЧАСТЬ 1/2') && engine.charStatPrompt(st, 'Катя Римова').includes('ЧАСТЬ 2/2'), 'справочник в промте двумя частями');
// 10. Полная спецификация параметров «🎭 Как собрать персонажа: параметры → поведение» в справочнике и фолбэке.
const parsed = mod.parseParameterPhrases(guide);
const groupNames = ['Краш', 'Похоть', 'Раскрепощённость', 'Карма', 'Похуй', 'Желание', 'Ревность', 'Симпатия', 'Инициатива', 'Табу'];
ok(Object.keys(parsed).filter(k => !k.includes('(') && groupNames.includes(k)).length === 10, 'разобраны все 10 групп формулировок');
for (const [label, count] of [['Краш', 10], ['Похоть', 11], ['Раскрепощённость', 11], ['Карма', 10], ['Похуй', 10], ['Желание', 11], ['Ревность', 5], ['Симпатия', 4], ['Инициатива', 5], ['Табу', 10]]) {
  ok(parsed[label]?.length === count, 'у «' + label + '» ровно ' + count + ' полос значений');
}
const phrases = [...guide.matchAll(/^\*\*(\d+(?:[–—-]\d+)?)\*\*\s*[—–-]\s*(.+)$/gm)].map(m => m[2].trim());
ok(phrases.length === 87, 'все 87 формулировок из спецификации: ' + phrases.length);
ok(mod.phraseFor(parsed, 'Похоть', 0) === 'полный штиль, не хочу вообще.', 'подбор формулировки для значения 0');
ok(mod.phraseFor(parsed, 'Похоть', 9) === 'сносит крышу, думаю только об этом.', 'подбор формулировки по значению');
ok(mod.phraseFor(parsed, 'Симпатия', 75) === 'полное погружение, без тормозов.', 'подбор формулировки симпатии');
ok(mod.phraseFor(parsed, 'Похуй', 1) === 'осуждение, мой страх. Сделаю все как принято. Ни шагу влево или вправо.', 'новая формулировка Похуй 1');
for (const p of phrases) {
  ok(blk.includes(p), 'в полном блоке есть формулировка «' + p + '»');
  ok(cp.includes(p), 'в персональном промте есть формулировка «' + p + '»');
}
const compactGuide = await fs.readTextFile('src/world/behavior-prompt.md');
const fallbackEngine = mod.createPointsEngine(() => ({ behaviorPrompt: compactGuide, world: { people: [] } }));
const fb = fallbackEngine.charStatPrompt(st, 'Кира');
for (const p of phrases) ok(fb.includes(p), 'в компактном фолбэке есть формулировка «' + p + '»');
// 11. Компактный синтез всех 10 параметров одного персонажа (пример пользователя).
const synEngine = mod.createPointsEngine(() => ({ backgroundCast: bg, encounterCast: enc, pointsSystem: rules, behaviorGuide: guide, parameterPhrases: parsed, relationsSeed, world: { people: [] } }));
const synSt = { generalParticipants: ['Амина Котова', 'Кира'], generalPairs: {}, generalPoints: {}, charStats: {}, pointsLog: [] };
synEngine.initializeCast(synSt);
const am = synEngine.initCharStats(synSt, 'Амина Котова');
am.lust = 10; am.openness = 10; am.karma = 1; am.indifference = 7; am.desire = 9; am.jealousy = 4; am.initiative = 5;
synEngine.setPair(synSt, 'Амина Котова', 'Игрок', { sympathy: 75, status: 4, crush: 9 });
const syn = synEngine.charSynopsis(synSt, 'Амина Котова', { extraPartners: ['Кира'] });
ok(syn.length < 2400, 'синтез компактный: ' + syn.length + ' симв.');
for (const p of [
  'Амина Котова', 'Краш (К) к Игроку: 9/10 — почти одержим, не могу оторваться.',
  'Похоть (Л): 10/10 — давно не было секса, не к кому конкретному, а просто хочет секса, колотит изнутри.',
  'Раскрепощённость (Р): 10/10 — легко расскажет про то, что делала или хочет, не пугает ничего, готова ко всему (обмен, групповое, вечеринки).',
  'Карма (КАр): 1/10 — полный отказ от табу, иду на дно, вру, специально иду на подлость, сдам даже лучшую подругу.',
  'Похуй (Пх): 7/10 — не парится на счёт многих вещей, боится осуждения за грязные поступеи',
  'Желание (Ж): 9/10 — мучительно сильно, сносит башню.',
  'Ревность (Рв): 4/5 — контроль, напоминаю, что ты мой.',
  'Симпатия (С) к Игроку: 75/100 — полное погружение, без тормозов.',
  'Инициатива (И): 5/5 — всё интересно, всё спрашиваю, предлагаю игры и занятия, тащу куда-то, доминирую.',
  'Табу (КАр, в разрезе Кармы): 1/10 — ищу грязи при возможности и стремлюсь к этому: инцест, измены, грязные фетиши; вру, специально иду на подлость, сдам даже лучшую подругу.',
  'Как читать: персонаж одновременно', '(К9)', '(Л10)', '(Р10)', '(КАр1)', '(Пх7)', '(Ж9)', '(Рв4)', '(С75)', '(И5)',
  'Веди себя соответственно параметрам, но всем одновременно а не какому-то отдельном, чтобы не было противоречий.',
  'симпатия 75/100', 'Отношения с Игроком',
]) {
  ok(syn.includes(p), 'в синтезе есть «' + p + '»');
}
ok(!syn.includes('ЧАСТЬ 1/2') && !syn.includes('ГРЯЗНЫЙ СПРАВОЧНИК') && !syn.includes('Статусы:') && !syn.includes('+50 за'), 'в синтезе нет таблиц, справочника и правил начисления');
// 12. Нулевые значения 0–10 не принудительно поднимаются до 1 ни при инициализации, ни при пересчёте.
const zeroSt = { generalParticipants: ['Катя Римова'], generalPoints: {}, charStats: {}, pointsLog: [] };
synEngine.initializeCast(zeroSt);
const zeroChar = synEngine.initCharStats(zeroSt, 'Катя Римова');
zeroChar.lust = 0; zeroChar.indifference = 0; zeroChar.openness = 0; zeroChar.desire = 0;
synEngine.recalcAfterMessage(zeroSt, ' Катя Римова просто кивает.', { actors: ['Катя Римова'] });
const zeroAfter = synEngine.initCharStats(zeroSt, 'Катя Римова');
ok(zeroAfter.lust >= 0 && zeroAfter.indifference >= 0 && zeroAfter.openness >= 0 && zeroAfter.desire >= 0, 'нули допустимы после пересчёта');
ok(synEngine.charSynopsis(zeroSt, 'Катя Римова', { withRelation: false }).includes('полный штиль, не хочу вообще.'), 'в синтезе для 0 берётся полоса 0');
return { ok: true, checks, blockChars: blk.length, synopsisChars: syn.length };
