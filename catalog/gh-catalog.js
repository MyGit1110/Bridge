  window.GhCatalog = (function() {
    // Каталог персов из GitHub/Chub/Perchance (перенесён из базового генератора 8q91f25mcn).
    // Импорт подключён к карточному движку моста через window.__bridgeUI.importCatalogCard.
    const db = { misc: { get: async (key) => { try { const v = localStorage.getItem("ghcat:" + key); return v ? { value: JSON.parse(v) } : undefined; } catch (e) { return undefined; } }, put: async ({ key, value }) => { try { localStorage.setItem("ghcat:" + key, JSON.stringify(value)); } catch (e) {} } } };
    const apiFetch = (url, opts) => ((window.root && root.superFetch) || fetch)(url, opts);
    const REPO_API = "https://api.github.com/repos/nosfertm/perchance-character-database";
    const RAW_BASE = "https://raw.githubusercontent.com/nosfertm/perchance-character-database/main/ai-character-chat/characters/nsfw/";
    const NSFW_PATH = "ai-character-chat/characters/nsfw";
    const INDEX_KEY = "ghcat:index:v1";
    const CORPUS_KEY = "ghcat:corpus:v1";
    const GH_STOP = new Set(["the","a","an","and","or","of","to","by","и","в","на","с","по","для","персонаж","персонажа","поиск","найти","найди","хочу","нужен","нужна","дайте","покажи"]);
    const RU_SYN = {
      "служанка":["maid","servant"],"горничная":["maid","servant"],"робот":["robot","android"],"андроид":["android","robot"],
      "эльф":["elf"],"эльфийка":["elf"],"вампир":["vampire"],"вампирша":["vampire"],"ведьма":["witch"],"колдунья":["witch","sorceress","mage"],
      "учительница":["teacher"],"медсестра":["nurse"],"подруга":["friend","girlfriend"],"девушка":["girl","woman","female"],
      "парень":["boy","man","male","guy"],"демон":["demon","succubus","incubus"],"демоница":["succubus","demon"],"ангел":["angel"],
      "принцесса":["princess"],"королева":["queen"],"рыцарь":["knight"],"пират":["pirate"],"кошка":["cat","catgirl","neko"],
      "кошкодевочка":["catgirl","neko","cat"],"собака":["dog"],"волк":["wolf"],"лиса":["fox","kitsune"],"дракон":["dragon"],
      "монахиня":["nun"],"хакер":["hacker"],"кукла":["doll"],"призрак":["ghost"],"зомби":["zombie"],"оборотень":["werewolf"],
      "русалка":["mermaid"],"фея":["fairy"],"гоблин":["goblin"],"орк":["orc"],"стример":["streamer","vtuber"],
      "инопланетянин":["alien"],"пришелец":["alien"],"маг":["mage","wizard"],"волшебница":["witch","mage","fairy"],
      "няня":["nanny","maid"],"секретарша":["secretary"],"босс":["boss"],"начальница":["boss"],"жена":["wife"],
      "муж":["husband"],"сестра":["sister"],"брат":["brother"],"дочь":["daughter"],"мать":["mother","mom"],
      "бабушка":["grandma","grandmother"],"полицейская":["police","cop","officer"],"детектив":["detective"],
      "солдат":["soldier"],"военный":["soldier","military"],"пилот":["pilot"],"художница":["artist","painter"],
      "певица":["singer"],"актриса":["actress"],"модель":["model"],"танцовщица":["dancer"],"суккуб":["succubus"],
      "инкуб":["incubus"],"гном":["gnome","dwarf"],"дварф":["dwarf"],"тролль":["troll"],"кентавр":["centaur"],
      "гарпия":["harpy"],"сирена":["siren","mermaid"],"космонавт":["astronaut"],"студентка":["student"],
      "одноклассница":["schoolgirl","student","classmate"],"школьница":["schoolgirl","student"],
      "проститутка":["escort","hooker","prostitute"],"стриптизёрша":["stripper","dancer"],"стриптизерша":["stripper","dancer"],
      "гейша":["geisha"],"горничная2":["maid"],"прислуга":["maid","servant"],"хозяйка":["mistress","owner"],
      "госпожа":["mistress"],"рабыня":["slave","servant"],"питомец":["pet"],"котик":["cat","neko"],"киса":["cat","neko"],
      "няш":["cute"],"милая":["cute"],"дерзкая":["sassy","brat"],"братва":["gang"],"бандит":["gangster","criminal"],
      "вор":["thief"],"убийца":["assassin","killer"],"охотник":["hunter"],"герой":["hero"],"злодей":["villain"],
      "супергерой":["superhero"],"ведьмак":["witcher"],"рыцарка":["knight"],"воительница":["warrior","fighter"],
      "принц":["prince"],"король":["king"],"лорд":["lord"],"графиня":["countess"],"баронесса":["baroness"],
      "ведьма2":["witch"],"вампир2":["vampire"],"оборотень2":["werewolf"],"зомби2":["zombie"],"мумия":["mummy"],
      "скелет":["skeleton"],"голем":["golem"],"феникс":["phoenix"],"единорог":["unicorn"],"пегас":["pegasus"],
      "гид":["guide"],"экскурсовод":["guide"],"врач":["doctor"],"доктор":["doctor"],"хирург":["surgeon"],
      "ветеринар":["vet"],"повар":["chef","cook"],"официантка":["waitress"],"бармен":["bartender"],"барменша":["bartender"],
      "кассир":["cashier"],"продавец":["salesman","shopkeeper"],"библиотекарь":["librarian"],"писатель":["writer"],
      "поэт":["poet"],"музыкант":["musician"],"диджей":["dj"],"геймер":["gamer"],"ютубер":["youtuber","vtuber"],
      "инфлюенсер":["influencer"],"блогер":["blogger"],"блогерша":["blogger"],"косплеер":["cosplayer"],
      "горничная3":["maid"],"девочка":["girl"],"мальчик":["boy"],"чудик":["weirdo"],"странный":["strange","weird"],
      "сексуальная":["sexy"]," соблазнительная":["seductive"],"красивая":["beautiful"],"нежная":["gentle","soft"],
      "строгая":["strict"],"грубая":["rough"],"ласковая":["affectionate"],"застенчивая":["shy"],"скромная":["shy","modest"]
    };
    const RU_ENDINGS = ["ого","его","ому","ему","ыми","ими","ей","ой","ам","ям","ах","ях","ов","ев","ии","ию","ью","ия","ая","яя","ое","ее","ые","ие","ый","ий","ом","ем","а","я","у","ю","е","и","о","ь","ть","ти"];
    let foldersCache = null;      // [{folder,name,author,gz,dexieGz,avatar,nameText}]
    let corpusCache = null;       // {folder: {d,cats,img}}
    let corpusBuilding = null;
    const manifestCache = new Map();
    let lastResults = [];
    let shownCount = 24;

    function ghNorm(s) {
      return " " + String(s || "").toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-я0-9]+/g, " ").replace(/\s+/g, " ").trim() + " ";
    }
    function ghTokens(s) {
      const camel = String(s || "").replace(/([a-zа-я])([A-ZА-Я])/g, "$1 $2");
      return ghNorm(camel).split(/\s+/).filter(t => t.length >= 2 && !GH_STOP.has(t));
    }
    function stemRu(t) {
      if (!/[а-я]/.test(t)) return t;
      for (const e of RU_ENDINGS) { if (t.length - e.length >= 3 && t.endsWith(e)) return t.slice(0, t.length - e.length); }
      return t;
    }
    function lev(a, b) {
      if (Math.abs(a.length - b.length) > 2) return 99;
      const m = a.length, n = b.length; let prev = []; for (let j = 0; j <= n; j++) prev[j] = j;
      for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j-1] + 1, prev[j-1] + (a[i-1] === b[j-1] ? 0 : 1)); prev = cur; }
      return prev[n];
    }
    function tokenMatch(q, fieldTokens) {
      const qs = stemRu(q);
      for (const t of fieldTokens) {
        if (t === q || stemRu(t) === qs) return 1;
        if (q.length >= 3 && t.length >= 3 && (t.startsWith(q) || q.startsWith(t))) return 0.7;
        if (qs.length >= 4 && t.length >= 4 && (t.startsWith(qs) || qs.startsWith(t))) return 0.6;
      }
      if (q.length >= 5) for (const t of fieldTokens) { if (t.length >= 5 && lev(q, t) <= 1) return 0.5; }
      return 0;
    }
    function queryTokens(raw) {
      const base = ghTokens(raw);
      const out = [];
      for (const t of base) {
        out.push({ t, w: 1 });
        const syn = RU_SYN[t] || RU_SYN[stemRu(t)];
        if (syn) for (const s of syn) out.push({ t: s, w: 0.55 });
      }
      return out;
    }
    function scoreFolder(f, qts, phrase) {
      let score = 0;
      const nameT = f.nameTokens, authT = f.authorTokens;
      const corp = corpusCache && corpusCache[f.folder];
      const corpT = corp ? (corp._tokens || null) : null;
      const catT = corp ? (corp._catTokens || null) : null;
      for (const { t, w } of qts) {
        score += 10 * w * tokenMatch(t, nameT);
        if (authT) score += 4 * w * tokenMatch(t, authT);
        if (catT) score += 6 * w * tokenMatch(t, catT);
        if (corpT) score += 2 * w * tokenMatch(t, corpT);
      }
      if (phrase && phrase.length > 3) {
        if (f.nameNorm.includes(phrase)) score += 15;
        else if (corp && corp._norm && corp._norm.includes(phrase)) score += 5;
      }
      return score;
    }

    async function ghFetchJson(url) { const fn=(window.root&&root.superFetch)||fetch; const hdr={headers:{"Accept":"application/vnd.github+json"}}; try { const r=await fn(url,hdr); if(r.ok)return await r.json(); throw new Error("HTTP "+r.status);} catch(e){ if(fn!==fetch){const r=await fetch(url,hdr); if(r.ok)return await r.json();} throw e; } }
    async function ghFetchBlob(url) { const fn=(window.root&&root.superFetch)||fetch; try { const r=await fn(url); if(r.ok)return await r.blob(); throw new Error("HTTP "+r.status);} catch(e){ if(fn!==fetch){const r=await fetch(url); if(r.ok)return await r.blob();} throw e; } }
    function makeLoadingModal(text) { const overlay=document.createElement("div"); overlay.style.cssText="position:fixed;inset:0;z-index:100000000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.6);"; const box=document.createElement("div"); box.style.cssText="background:#10131a;color:#e8eaf0;border:1px solid #3a466e;border-radius:10px;padding:14px 18px;font:14px system-ui;"; box.textContent=text||"⏳ Загружаю…"; overlay.appendChild(box); document.body.appendChild(overlay); return { delete: () => overlay.remove() }; }
    function catalogAlert(msg) { console.warn("GhCatalog:", msg); if(statusEl) statusEl.textContent="⚠️ "+String(msg||"Ошибка"); else if(window.__bridgeUI&&window.__bridgeUI.addFeed) window.__bridgeUI.addFeed("⚠️ "+String(msg||"Ошибка")); }
    async function importCatalogCard(character, source) {
      if (!window.__bridgeUI || !window.__bridgeUI.importCatalogCard) throw new Error("Мост ещё не загрузился — обновите страницу");
      const key = await window.__bridgeUI.importCatalogCard(character, source || "");
      if (key) closePanel();
      return key;
    }

        function parseTreePaths(paths) {
      const byFolder = new Map();
      for (const p of paths) {
        let rel = p;
        if (rel.startsWith(NSFW_PATH + "/")) rel = rel.slice(NSFW_PATH.length + 1);
        const slash = rel.indexOf("/");
        if (slash < 0) continue;
        const folder = rel.slice(0, slash), file = rel.slice(slash + 1);
        if (file.includes("/")) continue;
        const entry = byFolder.get(folder) || { folder, gz: null, dexieGz: null, avatar: false, manifest: false };
        if (/^[0-9a-f]{32}\.gz$/i.test(file)) entry.gz = file;
        else if (/^character_.*\.gz$/i.test(file)) entry.dexieGz = file;
        else if (file === "avatar.webp") entry.avatar = true;
        else if (file === "manifest.json") entry.manifest = true;
        byFolder.set(folder, entry);
      }
      const out = [];
      for (const e of byFolder.values()) {
        if (!e.gz && !e.dexieGz) continue;
        const m = e.folder.match(/^(.*?)\s+by\s+(.+)$/);
        e.name = m ? m[1].replace(/_/g, " ").trim() : e.folder.replace(/_/g, " ").trim();
        e.author = m ? m[2].trim() : "";
        e.nameTokens = ghTokens(e.name);
        e.authorTokens = ghTokens(e.author);
        e.nameNorm = ghNorm(e.name);
        out.push(e);
      }
      out.sort((a, b) => a.name.localeCompare(b.name));
      return out;
    }

    async function loadIndex(force) {
      if (foldersCache && !force) return foldersCache;
      if (!force) {
        try {
          const hit = await db.misc.get(INDEX_KEY);
          if (hit && hit.value && Date.now() - hit.value.ts < 24 * 3600 * 1000 && Array.isArray(hit.value.folders) && hit.value.folders.length) {
            foldersCache = hit.value.folders;
            return foldersCache;
          }
        } catch (e) {}
      }
      // subtree sha of ai-character-chat/characters/nsfw, then one recursive tree request
      const siblings = await ghFetchJson(REPO_API + "/contents/ai-character-chat/characters");
      const nsfwItem = (siblings || []).find(x => x && x.name === "nsfw" && x.type === "dir");
      let paths = null;
      if (nsfwItem && nsfwItem.sha) {
        try {
          const tree = await ghFetchJson(REPO_API + "/git/trees/" + nsfwItem.sha + "?recursive=1");
          if (tree && Array.isArray(tree.tree)) paths = tree.tree.map(t => NSFW_PATH + "/" + t.path);
        } catch (e) { console.warn("GhCatalog tree failed, falling back:", e); }
      }
      if (!paths) {
        const listing = await ghFetchJson(REPO_API + "/contents/" + NSFW_PATH);
        const folders = (listing || []).filter(x => x && x.type === "dir");
        paths = [];
        await Promise.all(folders.map(async (d) => {
          try {
            const files = await ghFetchJson(REPO_API + "/contents/" + NSFW_PATH + "/" + encodeURIComponent(d.name));
            for (const f of (files || [])) paths.push(NSFW_PATH + "/" + d.name + "/" + f.name);
          } catch (e) {}
        }));
      }
      foldersCache = parseTreePaths(paths);
      try { await db.misc.put({ key: INDEX_KEY, value: { ts: Date.now(), folders: foldersCache } }); } catch (e) {}
      return foldersCache;
    }

    async function fetchManifest(folder) {
      if (manifestCache.has(folder)) return manifestCache.get(folder);
      let man = null;
      try { man = await ghFetchJson(RAW_BASE + encodeURIComponent(folder) + "/manifest.json"); } catch (e) {}
      manifestCache.set(folder, man);
      if (man && corpusCache !== null) {
        const cats = [];
        try { for (const v of Object.values(man.categories || {})) { if (Array.isArray(v)) cats.push(...v); else if (v) cats.push(v); } } catch (e) {}
        corpusCache[folder] = { d: String(man.description || "").slice(0, 700), cats: cats.slice(0, 24), img: man.imageUrl || "" };
        tokenizeCorpusEntry(corpusCache[folder]);
        saveCorpusSoon();
      }
      return man;
    }
    function tokenizeCorpusEntry(c) {
      c._catTokens = ghTokens((c.cats || []).join(" "));
      c._tokens = ghTokens(c.d || "");
      c._norm = ghNorm(c.d || "");
      return c;
    }
    let corpusSaveTimer = null;
    function saveCorpusSoon() {
      if (corpusSaveTimer) return;
      corpusSaveTimer = setTimeout(async () => {
        corpusSaveTimer = null;
        try {
          const clean = {};
          for (const k of Object.keys(corpusCache || {})) { const c = corpusCache[k]; clean[k] = { d: c.d, cats: c.cats, img: c.img }; }
          await db.misc.put({ key: CORPUS_KEY, value: { ts: Date.now(), corpus: clean } });
        } catch (e) {}
      }, 4000);
    }
    async function ensureCorpus(onProgress) {
      if (corpusCache) { if (onProgress) onProgress(Object.keys(corpusCache).length, (foldersCache || []).length, true); return corpusCache; }
      corpusCache = {};
      try {
        const hit = await db.misc.get(CORPUS_KEY);
        if (hit && hit.value && hit.value.corpus) {
          corpusCache = hit.value.corpus;
          for (const k of Object.keys(corpusCache)) tokenizeCorpusEntry(corpusCache[k]);
        }
      } catch (e) {}
      if (corpusBuilding) return corpusBuilding;
      corpusBuilding = (async () => {
        const all = foldersCache || [];
        const missing = all.filter(f => f.manifest && !corpusCache[f.folder] && !manifestCache.has(f.folder));
        let done = all.length - missing.length;
        if (onProgress) onProgress(done, all.length, false);
        let idx = 0;
        const workers = Array.from({ length: 12 }, async () => {
          while (idx < missing.length) {
            const f = missing[idx++];
            await fetchManifest(f.folder);
            done++;
            if (done % 25 === 0 || done === all.length) { if (onProgress) onProgress(done, all.length, false); saveCorpusSoon(); }
          }
        });
        await Promise.all(workers);
        if (onProgress) onProgress(all.length, all.length, true);
        saveCorpusSoon();
        return corpusCache;
      })();
      return corpusBuilding;
    }

    function findCharacterInDexie(data) {
      let found = null;
      (function walk(o, depth) {
        if (found || !o || typeof o !== "object" || depth > 8) return;
        if (o && o.name && o.roleInstruction && (o.avatar !== undefined || o.reminderMessage !== undefined)) { found = o; return; }
        if (Array.isArray(o)) { for (const x of o) { walk(x, depth + 1); if (found) return; } }
        else for (const k of Object.keys(o)) { walk(o[k], depth + 1); if (found) return; }
      })(data, 0);
      return found;
    }

    async function importFolder(entry, btn) {
      const origHtml = btn ? btn.innerHTML : "";
      if (btn) { btn.disabled = true; btn.innerHTML = "⏳"; }
      const loadingModal = makeLoadingModal("⏳ Переношу персонажа в чат…");
      try {
        if (!window.DecompressionStream) throw new Error("Нужен современный браузер (Chrome/Edge/Firefox) для распаковки .gz");
        const file = entry.gz || entry.dexieGz;
        if (!file) throw new Error("В папке персонажа нет .gz файла");
        const blob = await ghFetchBlob(RAW_BASE + encodeURIComponent(entry.folder) + "/" + encodeURIComponent(file));
        const ds = new DecompressionStream("gzip");
        const text = await new Response(blob.stream().pipeThrough(ds)).blob().then(b => b.text());
        const data = JSON.parse(text);
        let character = (data && data.addCharacter) || findCharacterInDexie(data);
        if (!character || !character.name) throw new Error("В файле нет данных персонажа");
        character = JSON.parse(JSON.stringify(character));
        delete character.$types;
        character.id = null; // prompt result must carry id:null so Dexie generates + returns the new id (see starter flow)
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
        if (character.uuid && !uuidRegex.test(character.uuid)) delete character.uuid;
        // avatar fallback: repo's own avatar.webp when the character file has no usable avatar URL
        if (entry.avatar && (!character.avatar || !character.avatar.url || String(character.avatar.url).startsWith("data:image/svg"))) {
          character.avatar = { url: RAW_BASE + encodeURIComponent(entry.folder) + "/avatar.webp", size: 1, shape: "square" };
        }
                const res = await importCatalogCard(character, RAW_BASE + encodeURIComponent(entry.folder) + "/" + encodeURIComponent(file));
        return res ? "ok" : "err";
      } catch (e) {
        console.error("GhCatalog import failed:", e);
        catalogAlert("Не удалось перенести персонажа: " + (e && e.message || e));
        return "err";
      } finally {
        if (loadingModal) loadingModal.delete();
        if (btn) { btn.disabled = false; btn.innerHTML = origHtml; }
      }
    }

    // ---- Chub (chub.ai): поиск на ro.chub.ai/search, полная карточка через /api/characters/<fullPath>?full=true ----
    // Выбранная карточка собирается в chara_card_v2 и передаётся импортёру моста.
    const CHUB_BASES = ["https://ro.chub.ai", "https://gateway.chub.ai"];
    let sourceMode = "github";
    let chubNodes = [], chubTotal = 0, chubPage = 0, chubSeq = 0, chubAutoPages = 0;
    let chubTimer = null;
    let noteEl = null, tabGhBtn = null, tabChubBtn = null;
    let chubFilterRow = null, chubSortSel = null, chubMinRateSel = null, chubFreshSel = null, chubTopicsInput = null;
    let chubLinkRow = null, chubLinkInput = null;
    let chubNsfw = true, chubNsfl = true, chubNsfwOnly = false, chubNameLike = false;
    // Perchance built-in characters (urlNamedCharacters from main.pjs): public .gz share files on user.uploads.dev
    const NAMED_DEFAULTS = [
      ["psychologist", "Психолог", "615fdef95fa7e75cbbaf943dc44d72be.gz"],
      ["ai-adventure", "AI Adventure", "b33c6ff0c14f92e8095ca90765848485.gz"],
      ["coding-assistant", "Coding Assistant", "570b3c67b8ed9ed8f83ef652be549b1c.gz"],
      ["story-writer", "Story Writer", "76b20593b117ab083d746352df4df296.gz"],
      ["world-war-simulator", "World War Simulator", "e1cf5213432a7eb9e310ec269fe38672.gz"],
      ["therapist", "Therapist", "5cdaa39f9aabc7424c3b2e1b780a1e29.gz"],
    ];
    let defaultEntries = null, defaultLoading = false;
    let tabDefBtn = null;

    function chubQueryText(raw) {
      const toks = ghTokens(raw);
      const out = [];
      for (const t of toks) {
        const syn = RU_SYN[t] || RU_SYN[stemRu(t)];
        if (syn) { out.push(syn[0]); if (syn[1]) out.push(syn[1]); }
        else out.push(t);
      }
      return out.join(" ") || String(raw || "").trim();
    }
    async function chubFetchJson(url) {
      try {
        const r = await fetch(url, { headers: { "Accept": "application/json" } });
        if (!r.ok) throw new Error("HTTP " + r.status);
        return await r.json();
      } catch (e) {
        if (window.root && root.superFetch) { const r = await root.superFetch(url); return await r.json(); }
        throw e;
      }
    }
    async function loadDefaultEntries() {
      if (defaultEntries || defaultLoading) return defaultEntries;
      defaultLoading = true;
      const out = [];
      await Promise.all(NAMED_DEFAULTS.map(async ([key, label, file]) => {
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const blob = await ghFetchBlob("https://user.uploads.dev/file/" + file);
            const ds = new DecompressionStream("gzip");
            const text = await new Response(blob.stream().pipeThrough(ds)).blob().then(b => b.text());
            const data = JSON.parse(text);
            const character = data && (data.addCharacter || findCharacterInDexie(data));
            if (character && character.name) { out.push({ key, label, file, character }); break; }
          } catch (e) {
            console.warn("GhCatalog default load failed for " + key + " (attempt " + attempt + "):", e);
            if (attempt === 0) await new Promise(r => setTimeout(r, 800));
          }
        }
      }));
      defaultEntries = out;
      defaultLoading = false;
      return defaultEntries;
    }
    function renderDefaultCards() {
      if (!resultsEl || sourceMode !== "default") return;
      resultsEl.innerHTML = "";
      if (!defaultEntries) {
        resultsEl.appendChild(el("div", "opacity:0.7; padding:1rem; text-align:center;", "⏳ Загружаю встроенных персонажей Perchance…"));
        return;
      }
      const q = inputEl ? ghNorm(inputEl.value).trim() : "";
      const list = defaultEntries.filter(en => {
        if (!q) return true;
        const c = en.character;
        const hay = ghNorm(en.label + " " + (c.name || "") + " " + (c.tagline || "") + " " + (c.metaDescription || "") + " " + (c.roleInstruction || "").slice(0, 600));
        return q.split(/\s+/).every(tok => hay.includes(tok));
      });
      if (!list.length) {
        resultsEl.appendChild(el("div", "opacity:0.7; padding:1rem; text-align:center;", "Ничего не нашлось среди встроенных персонажей."));
        return;
      }
      for (const en of list) {
        const c = en.character;
        const card = el("div", "display:flex; gap:0.6rem; padding:0.55rem; border:1px solid var(--border-color); border-radius:10px; background:var(--button-bg); align-items:flex-start;");
        const img = el("img", "width:64px; height:64px; object-fit:cover; border-radius:8px; flex:none; background:#8882;");
        img.loading = "lazy"; img.alt = "";
        img.src = (c.avatar && c.avatar.url) || c.metaImage || "";
        img.onerror = () => { img.style.visibility = "hidden"; };
        card.appendChild(img);
        const body = el("div", "flex-grow:1; min-width:0;");
        const title = el("div", "font-weight:bold; font-size:100%;", c.name || en.label);
        title.appendChild(el("span", "opacity:0.6; font-weight:normal; font-size:80%;", "  · perchance.org/?char=" + en.key));
        body.appendChild(title);
        const descText = (c.tagline || c.metaDescription || (c.roleInstruction || "").replace(/\s+/g, " ").trim()).slice(0, 320);
        body.appendChild(el("div", "opacity:0.85; font-size:85%; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden; margin-top:0.15rem;", descText || "…"));
        card.appendChild(body);
        const btn = el("button", "flex:none; background:#008c00; color:#fff; border-radius:8px; padding:0.45rem 0.6rem;", "➕ в чат");
        btn.onclick = () => importDefaultChar(en, btn);
        card.appendChild(btn);
        resultsEl.appendChild(card);
      }
      if (statusEl) {
        const missing = NAMED_DEFAULTS.filter(d => !defaultEntries.some(en => en.key === d[0])).map(d => d[1]);
        statusEl.textContent = `Встроенных персонажей Perchance: ${defaultEntries.length} (Chloe уже есть в вашем списке по умолчанию)` + (missing.length ? ` · не загрузились: ${missing.join(", ")} — нажмите ↻ список` : "");
      }
    }
    async function importDefaultChar(en, btn) {
      const origHtml = btn ? btn.innerHTML : "";
      if (btn) { btn.disabled = true; btn.innerHTML = "⏳"; }
      const loadingModal = makeLoadingModal("⏳ Переношу персонажа в чат…");
      try {
        const character = JSON.parse(JSON.stringify(en.character));
        delete character.$types;
        character.id = null; // (same as starter-character flow: prompt result must carry id:null so Dexie generates + returns the new id)
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
        if (character.uuid && !uuidRegex.test(character.uuid)) delete character.uuid;
        delete character.folderPath;
                const res = await importCatalogCard(character, "https://user.uploads.dev/file/" + en.file);
        return res ? "ok" : "err";
      } catch (e) {
        console.error("GhCatalog importDefaultChar failed:", e);
        catalogAlert("Не удалось перенести персонажа: " + (e && e.message || e));
        return "err";
      } finally {
        if (loadingModal) loadingModal.delete();
        if (btn) { btn.disabled = false; btn.innerHTML = origHtml; }
      }
    }

    function parseChubFullPath(raw) {
      raw = String(raw || "").trim();
      if (!raw) return null;
      try {
        if (/^https?:\/\//i.test(raw)) {
          const u = new URL(raw);
          const parts = u.pathname.split("/").filter(Boolean);
          const i = parts.indexOf("characters");
          if (i >= 0 && parts[i + 1] && parts[i + 2]) return decodeURIComponent(parts[i + 1]) + "/" + decodeURIComponent(parts[i + 2]);
          return null;
        }
      } catch (e) {}
      const m = raw.match(/^([\w.\-]+)\/([\w.\-]+)$/);
      if (m) return m[1] + "/" + m[2];
      return null;
    }
    async function importChubByLink(btn) {
      const fp = parseChubFullPath(chubLinkInput ? chubLinkInput.value : "");
      if (!fp) {
        catalogAlert("Не понял ссылку. Нужна ссылка вида https://chub.ai/characters/<автор>/<персонаж> или просто <автор>/<персонаж>.");
        return;
      }
      await importChub({ fullPath: fp, name: fp.split("/")[1] || fp }, btn);
    }
    function renderChubCards() {
      if (!resultsEl) return;
      resultsEl.innerHTML = "";
      const shown = chubNodes;
      if (!chubNodes.length) {
        resultsEl.appendChild(el("div", "opacity:0.7; padding:1rem; text-align:center;", "На Chub ничего не нашлось. Попробуйте другие слова (лучше по-английски: maid, elf, vampire…)."));
        return;
      }
      for (const node of shown) {
        const fp = node.fullPath || node.full_path || "";
        const author = fp.split("/")[0] || "";
        const card = el("div", "display:flex; gap:0.6rem; padding:0.55rem; border:1px solid var(--border-color); border-radius:10px; background:var(--button-bg); align-items:flex-start;");
        const img = el("img", "width:64px; height:64px; object-fit:cover; border-radius:8px; flex:none; background:#8882;");
        img.loading = "lazy"; img.alt = "";
        img.src = node.avatar_url || node.max_res_url || "";
        img.onerror = () => { img.style.visibility = "hidden"; };
        card.appendChild(img);
        const body = el("div", "flex-grow:1; min-width:0;");
        const title = el("div", "font-weight:bold; font-size:100%;", node.name || fp);
        if (author) title.appendChild(el("span", "opacity:0.6; font-weight:normal; font-size:80%;", "  · by " + author));
        if (fp) {
          const a = el("a", "font-size:75%; margin-left:0.4rem;", "↗ chub.ai");
          a.href = "https://chub.ai/characters/" + fp;
          a.target = "_blank"; a.rel = "noopener";
          title.appendChild(a);
        }
        body.appendChild(title);
        const metaParts = [];
        if (node.n_favorites) metaParts.push("❤️ " + node.n_favorites);
        if (node.ratingCount > 0) metaParts.push("★ " + node.rating + " (" + node.ratingCount + ")");
        else if (node.starCount) metaParts.push("⬇ " + node.starCount);
        if (node.createdAt) metaParts.push("🆕 " + String(node.createdAt).slice(0, 10));
        if (node.nChats) metaParts.push("💬 " + node.nChats);
        if (metaParts.length) body.appendChild(el("div", "opacity:0.7; font-size:75%; margin-top:0.1rem;", metaParts.join("  ·  ")));
        const descText = [node.tagline, node.description].filter(Boolean).join("\n").trim();
        body.appendChild(el("div", "opacity:0.85; font-size:85%; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden; margin-top:0.15rem;", descText || "…"));
        const chipVals = [];
        if (Array.isArray(node.topics)) chipVals.push(...node.topics.slice(0, 5));
        if (chipVals.length) {
          const chips = el("div", "display:flex; flex-wrap:wrap; gap:0.25rem; margin-top:0.3rem;");
          for (const c of chipVals) chips.appendChild(el("span", "font-size:70%; padding:0.05rem 0.4rem; border:1px solid var(--border-color); border-radius:999px; opacity:0.8;", String(c)));
          body.appendChild(chips);
        }
        card.appendChild(body);
        const btn = el("button", "flex:none; background:#008c00; color:#fff; border-radius:8px; padding:0.45rem 0.6rem;", "➕ в чат");
        btn.onclick = () => importChub(node, btn);
        card.appendChild(btn);
        resultsEl.appendChild(card);
      }
      const foot = el("div", "text-align:center; opacity:0.75; font-size:85%; padding:0.4rem;", `Показано ${shown.length} · всего на Chub: ${chubTotal}`);
      if (chubNodes.length < chubTotal) {
        const more = el("button", "margin-left:0.5rem;", "показать ещё");
        more.onclick = () => chubSearchPage(chubPage + 1, true);
        foot.appendChild(more);
      }
      resultsEl.appendChild(foot);
    }
    async function chubSearchPage(page, append) {
      const mySeq = ++chubSeq;
      const q = chubQueryText(inputEl ? inputEl.value : "");
      if (statusEl) statusEl.textContent = page === 1 ? "⏳ Ищу на Chub…" : "⏳ Загружаю ещё…";
      const sortVal = chubSortSel ? chubSortSel.value : "n_favorites";
      const nameLike = !!chubNameLike;
      const topicsVal = chubTopicsInput ? chubTopicsInput.value.trim() : "";
      const freshDays = chubFreshSel ? +chubFreshSel.value : 0;
      const minAiRating = chubMinRateSel ? +chubMinRateSel.value : 0;
      let path = "/search?search=" + encodeURIComponent(nameLike ? "" : q)
        + "&page=" + page + "&count=false&first=40"
        + "&nsfw=" + (chubNsfw ? "true" : "false") + "&nsfl=" + (chubNsfl ? "true" : "false");
      if (chubNsfwOnly) path += "&nsfw_only=true";
      if (nameLike && q) path += "&name_like=" + encodeURIComponent(q);
      if (topicsVal) path += "&topics=" + encodeURIComponent(topicsVal);
      if (freshDays > 0) path += "&max_days_ago=" + freshDays;
      if (minAiRating > 0) path += "&min_ai_rating=" + minAiRating;
      if (sortVal) path += "&sort=" + encodeURIComponent(sortVal);
      let j = null, lastErr = null;
      for (const base of CHUB_BASES) {
        try { j = await chubFetchJson(base + path); break; } catch (e) { lastErr = e; }
      }
      if (mySeq !== chubSeq || sourceMode !== "chub") return;
      if (!j) {
        if (statusEl) statusEl.textContent = "❌ Не получилось выполнить поиск на Chub: " + (lastErr && lastErr.message || lastErr);
        return;
      }
      const nodes = (j.data && j.data.nodes) || j.nodes || [];
      chubTotal = (j.data && j.data.count) || nodes.length;
      chubPage = page;
      chubNodes = append ? chubNodes.concat(nodes) : nodes;
      if (statusEl) statusEl.textContent = `Найдено на Chub: ${chubTotal} (запрос: «${q}»)`;
      renderChubCards();
    }
    function chubDoSearch() {
      if (chubTimer) clearTimeout(chubTimer);
      chubTimer = setTimeout(() => { chubTimer = null; chubSearchPage(1, false); }, 450);
    }
    async function importChub(node, btn) {
      const origHtml = btn ? btn.innerHTML : "";
      if (btn) { btn.disabled = true; btn.innerHTML = "⏳"; }
      const fp = node.fullPath || node.full_path || "";
      let lm = null;
      try {
        lm = makeLoadingModal("⏳ Переношу персонажа с Chub…");
        let def = null, fullNode = node;
        for (const base of CHUB_BASES) {
          try {
            const j = await chubFetchJson(base + "/api/characters/" + fp + "?full=true&nocache=" + Math.random());
            if (j && j.node && j.node.definition && j.node.definition.name) { def = j.node.definition; fullNode = j.node; break; }
          } catch (e) {}
        }
        let character = null;
        if (def) {
          const descParts = [];
          if (fullNode.tagline) descParts.push(String(fullNode.tagline).trim());
          if (def.description) descParts.push(String(def.description).trim());
          if (def.personality || def.tavern_personality) descParts.push(String(def.personality || def.tavern_personality).trim());
          if (def.scenario) descParts.push(String(def.scenario).trim());
          const greet = [def.first_message, ...(Array.isArray(def.alternate_greetings) ? def.alternate_greetings : [])].filter(Boolean);
          character = {
            name: def.name,
            roleInstruction: [...descParts, def.system_prompt || "", def.post_history_instructions || ""].filter(Boolean).join("\n\n"),
            description: descParts.join("\n\n"),
            reminderMessage: [def.post_history_instructions || "", def.jailbreak || ""].filter(Boolean).join("\n"),
            initialMessages: greet.map(c => ({ role: "assistant", content: c })),
            customCode: String(def.example_dialogs || ""),
            shareUrl: "https://chub.ai/characters/" + fp,
          };
        }
        if (!character) throw new Error("Не удалось скачать карточку персонажа с Chub");
        const res = await importCatalogCard(character, "https://chub.ai/characters/" + fp);
        if (res) closePanel();
        else catalogAlert("Не удалось импортировать этого персонажа с Chub (карточка недоступна или повреждена).");
      } catch (e) {
        console.error("GhCatalog importChub failed:", e);
        catalogAlert("Не удалось перенести персонажа с Chub: " + (e && e.message || e));
      } finally {
        try { if (lm) lm.delete(); } catch (e) {}
        if (btn) { btn.disabled = false; btn.innerHTML = origHtml; }
      }
    }
    function setSourceMode(mode) {
      sourceMode = mode;
      const onCss = "background:#1677ff; color:#fff; border-radius:8px; padding:0.3rem 0.7rem;";
      const offCss = "border-radius:8px; padding:0.3rem 0.7rem;";
      if (tabGhBtn) tabGhBtn.style.cssText = mode === "github" ? onCss : offCss;
      if (tabChubBtn) tabChubBtn.style.cssText = mode === "chub" ? onCss : offCss;
      if (tabDefBtn) tabDefBtn.style.cssText = mode === "default" ? onCss : offCss;
      if (noteEl) noteEl.textContent =
        mode === "chub"
        ? "Источник: Chub (chub.ai). Ваш запрос поиска отправляется на сервер Chub (ro.chub.ai), а превью и карточка выбранного персонажа также загружаются оттуда — это публичные данные, их видит сервис Chub. Если персонажа нет в поиске (Chub вырезает некоторые темы из выдачи) — вставьте ниже прямую ссылку chub.ai/characters/… и нажмите «перенести». «➕ в чат» полностью переносит карточку персонажа в этот генератор и открывает чат с ним."
        : mode === "default"
        ? "Встроенные персонажи самого Perchance (те же, что на perchance.org/ai-character-chat?char=…). Файлы подгружаются с user.uploads.dev. Chloe — стартовый персонаж по умолчанию, она уже есть в вашем списке чатов."
        : "Источник: GitHub-база NSFW. Список, превью и .gz-файлы запрашиваются с api.github.com и raw.githubusercontent.com через прокси Perchance; поисковый запрос фильтруется локально в браузере и на GitHub не отправляется. Кнопка «➕ в чат» добавляет персонажа в этот генератор.";
      if (inputEl) inputEl.placeholder =
        mode === "chub" ? "Например: maid, elf, succubus, служанка…"
        : mode === "default" ? "Фильтр по встроенным: adventure, психолог…"
        : "Например: elf maid, служанка, робот, vampire…";
      if (corpStatusEl) corpStatusEl.style.display = mode === "github" ? "" : "none";
      if (chubFilterRow) chubFilterRow.style.display = mode === "chub" ? "flex" : "none";
      if (chubLinkRow) chubLinkRow.style.display = mode === "chub" ? "flex" : "none";
      if (mode === "chub") {
        chubNodes = []; chubPage = 0; chubSeq++;
        if (resultsEl) resultsEl.innerHTML = "";
        if (statusEl) statusEl.textContent = "🍊 Chub: введите запрос — поиск выполнится на сервере Chub.";
        if (inputEl && inputEl.value.trim()) chubSearchPage(1, false);
      } else if (mode === "default") {
        if (resultsEl) resultsEl.innerHTML = "";
        if (statusEl) statusEl.textContent = "⏳ Загружаю встроенных персонажей Perchance…";
        loadDefaultEntries().then(() => renderDefaultCards()).catch(e => {
          if (statusEl) statusEl.textContent = "❌ Не удалось загрузить встроенных персонажей: " + (e && e.message || e);
        });
      } else {
        if (statusEl) statusEl.textContent = foldersCache ? `Всего персонажей: ${foldersCache.length}` : "⏳ Загружаю список с GitHub…";
        doSearch();
      }
    }
    function runCatalogSearch() {
      if (chubTimer) { clearTimeout(chubTimer); chubTimer = null; }
      if (sourceMode === "chub") chubSearchPage(1, false);
      else if (sourceMode === "default") renderDefaultCards();
      else doSearch();
    }

    // ---------- UI ----------
    let panelEl = null, resultsEl = null, statusEl = null, inputEl = null, corpStatusEl = null;
    function el(tag, css, text) {
      const d = document.createElement(tag);
      if (css) d.style.cssText = css;
      if (text != null) d.textContent = text;
      return d;
    }
    function closePanel() { if (panelEl) { panelEl.remove(); panelEl = null; } }

    function renderCards() {
      if (!resultsEl || sourceMode !== "github") return;
      resultsEl.innerHTML = "";
      const slice = lastResults.slice(0, shownCount);
      if (!lastResults.length) {
        resultsEl.appendChild(el("div", "opacity:0.7; padding:1rem; text-align:center;", "Ничего не нашлось. Попробуйте другие слова (можно по-русски: «служанка», «эльф», «робот» — поиск сам подберёт английские синонимы)."));
        return;
      }
      for (const f of slice) {
        const corp = corpusCache && corpusCache[f.folder];
        const card = el("div", "display:flex; gap:0.6rem; padding:0.55rem; border:1px solid var(--border-color); border-radius:10px; background:var(--button-bg); align-items:flex-start;");
        const img = el("img", "width:64px; height:64px; object-fit:cover; border-radius:8px; flex:none; background:#8882;");
        img.loading = "lazy"; img.alt = "";
        img.src = f.avatar ? (RAW_BASE + encodeURIComponent(f.folder) + "/avatar.webp") : (corp && corp.img ? corp.img : "");
        img.onerror = () => { if (corp && corp.img && img.src !== corp.img) img.src = corp.img; else img.style.visibility = "hidden"; };
        card.appendChild(img);
        const body = el("div", "flex-grow:1; min-width:0;");
        const title = el("div", "font-weight:bold; font-size:100%;", f.name);
        if (f.author) title.appendChild(el("span", "opacity:0.6; font-weight:normal; font-size:80%;", "  · by " + f.author));
        body.appendChild(title);
        const descText = corp ? (corp.d || "") : "";
        const desc = el("div", "opacity:0.85; font-size:85%; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden; margin-top:0.15rem;", descText || "…");
        body.appendChild(desc);
        if (corp && corp.cats && corp.cats.length) {
          const chips = el("div", "display:flex; flex-wrap:wrap; gap:0.25rem; margin-top:0.3rem;");
          for (const c of corp.cats.slice(0, 6)) chips.appendChild(el("span", "font-size:70%; padding:0.05rem 0.4rem; border:1px solid var(--border-color); border-radius:999px; opacity:0.8;", String(c)));
          body.appendChild(chips);
        }
        card.appendChild(body);
        const btn = el("button", "flex:none; background:#008c00; color:#fff; border-radius:8px; padding:0.45rem 0.6rem;", "➕ в чат");
        btn.onclick = () => importFolder(f, btn);
        card.appendChild(btn);
        resultsEl.appendChild(card);
        if (!corp && f.manifest) {
          fetchManifest(f.folder).then(() => { if (panelEl && corpStatusEl) renderCardsSoft(); });
        }
      }
      const foot = el("div", "text-align:center; opacity:0.75; font-size:85%; padding:0.4rem;", `Показано ${slice.length} из ${lastResults.length}`);
      if (shownCount < lastResults.length) {
        const more = el("button", "margin-left:0.5rem;", "показать ещё");
        more.onclick = () => { shownCount += 24; renderCards(); };
        foot.appendChild(more);
      }
      resultsEl.appendChild(foot);
    }
    let softTimer = null;
    function renderCardsSoft() {
      if (softTimer) return;
      softTimer = setTimeout(() => { softTimer = null; if (panelEl) renderCards(); }, 600);
    }

    function doSearch() {
      if (sourceMode !== "github") return;
      const q = inputEl ? inputEl.value.trim() : "";
      if (!foldersCache) { lastResults = []; return; }
      if (!q) { lastResults = foldersCache.slice(); }
      else {
        const qts = queryTokens(q);
        const phrase = ghNorm(q).trim();
        const scored = [];
        for (const f of foldersCache) { const s = scoreFolder(f, qts, phrase); if (s > 0) scored.push({ f, s }); }
        scored.sort((a, b) => b.s - a.s || a.f.name.localeCompare(b.f.name));
        lastResults = scored.map(x => x.f);
      }
      shownCount = 24;
      renderCards();
      if (statusEl) {
        const corpN = corpusCache ? Object.keys(corpusCache).length : 0;
        const corpDone = foldersCache && corpN >= foldersCache.length * 0.9;
        statusEl.textContent = q
          ? `Найдено: ${lastResults.length} (по именам${corpN ? " + описаниям и категориям" : ""})` + (!corpDone && lastResults.length < 5 ? " · 📚 описания ещё индексируются — через минуту поиск станет точнее" : "")
          : `Всего персонажей: ${lastResults.length}`;
      }
    }

    async function openPanel(seedQuery) {
      if (panelEl) { panelEl.remove(); panelEl = null; }
      panelEl = el("div", "position:fixed; inset:0; z-index:99999999; display:flex; justify-content:center; align-items:flex-start; padding:0.75rem; background:rgba(0,0,0,0.65); overflow-y:auto;");
      const box = el("div", "width:640px; max-width:100%; background:var(--background); border:1px solid var(--border-color); border-radius:8px; padding:1rem; color:var(--text-color, inherit);");
      panelEl.onclick = (e) => { if (e.target === panelEl) closePanel(); };
      box.appendChild(el("div", "display:flex; justify-content:space-between; align-items:center; margin-bottom:0.25rem;", ""));
      const h = el("div", "font-weight:bold; font-size:115%;", "🌐 Каталог персонажей (GitHub / Chub / Perchance)");
      const x = el("button", "", "✕ закрыть");
      x.onclick = closePanel;
      box.lastChild.append(h, x);
      noteEl = el("div", "opacity:0.75; font-size:80%; margin-bottom:0.6rem;", "");
      box.appendChild(noteEl);
      const tabsRow = el("div", "display:flex; gap:0.4rem; margin-bottom:0.5rem;");
      tabGhBtn = el("button", "", "🌐 GitHub (NSFW-база)");
      tabGhBtn.onclick = () => setSourceMode("github");
      tabChubBtn = el("button", "", "🍊 Chub (chub.ai)");
      tabChubBtn.onclick = () => setSourceMode("chub");
      tabDefBtn = el("button", "", "⭐ Perchance");
      tabDefBtn.onclick = () => setSourceMode("default");
      tabsRow.append(tabGhBtn, tabChubBtn, tabDefBtn);
      box.appendChild(tabsRow);
      const row = el("div", "display:flex; gap:0.4rem; margin-bottom:0.4rem;");
      inputEl = el("input", "flex-grow:1; padding:0.45rem; border-radius:6px; border:1px solid var(--border-color);");
      inputEl.type = "search";
      inputEl.placeholder = "Например: elf maid, служанка, робот, vampire…";
      if (seedQuery) inputEl.value = seedQuery;
      inputEl.oninput = () => { if (sourceMode === "chub") chubDoSearch(); else if (sourceMode === "default") renderDefaultCards(); else doSearch(); };
      inputEl.onkeydown = (e) => { if (e.key === "Enter") runCatalogSearch(); };
      const go = el("button", "background:#1677ff; color:#fff; border-radius:8px; padding:0 0.8rem;", "🔍 найти");
      go.onclick = () => runCatalogSearch();
      const refresh = el("button", "", "↻ список");
      refresh.title = "GitHub: перезагрузить список. Chub: повторить поиск";
      refresh.onclick = async () => {
        if (sourceMode === "chub") { runCatalogSearch(); return; }
        if (sourceMode === "default") { defaultEntries = null; await loadDefaultEntries(); renderDefaultCards(); return; }
        foldersCache = null; corpusCache = null; corpusBuilding = null; await initCatalog(true);
      };
      row.append(inputEl, go, refresh);
      box.appendChild(row);
      chubFilterRow = el("div", "display:none; flex-wrap:wrap; gap:0.35rem; align-items:center; margin-bottom:0.5rem; font-size:85%;");
      function mkSel(title, opts, startVal) {
        const s = el("select", "padding:0.3rem; border-radius:6px; max-width:11.5rem;");
        s.title = title;
        for (const [v, label] of opts) { const o = document.createElement("option"); o.value = v; o.textContent = label; s.appendChild(o); }
        s.value = startVal;
        return s;
      }
      function mkToggle(label, get, set) {
        const b = el("button", "", label);
        const paint = () => { b.style.cssText = get() ? "background:#1677ff; color:#fff; border-radius:8px; padding:0.3rem 0.6rem;" : "border-radius:8px; padding:0.3rem 0.6rem; opacity:0.75;"; };
        paint();
        b.onclick = () => { set(!get()); paint(); chubSearchPage(1, false); };
        return b;
      }
      chubSortSel = mkSel("Сортировка (как на chub.ai: Sort by)", [["n_favorites", "❤️ избранное"], ["rating", "★ рейтинг"], ["created_at", "🆕 сначала новые"], ["public_chats", "💬 по числу чатов"], ["download_count", "⬇ скачивания"], ["name", "🔤 по имени"], ["random", "🎲 случайно"], ["", "🔍 релевантность"]], "n_favorites");
      chubSortSel.onchange = () => chubSearchPage(1, false);
      chubMinRateSel = mkSel("Минимальный рейтинг (min_ai_rating)", [["0", "★ рейтинг: любой"], ["3", "★ от 3"], ["4", "★ от 4"], ["5", "★ только 5"]], "0");
      chubMinRateSel.onchange = () => chubSearchPage(1, false);
      chubFreshSel = mkSel("Только созданные за период (max_days_ago)", [["0", "🆕 новизна: любой срок"], ["365", "🆕 за год"], ["30", "🆕 за 30 дней"], ["7", "🆕 за неделю"]], "0");
      chubFreshSel.onchange = () => chubSearchPage(1, false);
      chubTopicsInput = el("input", "padding:0.3rem; border-radius:6px; border:1px solid var(--border-color); min-width:9rem;");
      chubTopicsInput.type = "text";
      chubTopicsInput.placeholder = "темы: Fantasy, Comedy";
      chubTopicsInput.title = "Фильтр по темам/тегам Chub (topics), через запятую, Enter — применить";
      chubTopicsInput.onchange = () => chubSearchPage(1, false);
      chubTopicsInput.onkeydown = (e) => { if (e.key === "Enter") chubSearchPage(1, false); };
      const tglNsfw = mkToggle("NSFW", () => chubNsfw, v => { chubNsfw = v; });
      const tglNsfl = mkToggle("NSFL", () => chubNsfl, v => { chubNsfl = v; });
      const tglNsfwOnly = mkToggle("только NSFW", () => chubNsfwOnly, v => { chubNsfwOnly = v; });
      const tglNameLike = mkToggle("🔎 только в имени", () => chubNameLike, v => { chubNameLike = v; });
      chubFilterRow.append(chubSortSel, chubMinRateSel, chubFreshSel, chubTopicsInput, tglNsfw, tglNsfl, tglNsfwOnly, tglNameLike);
      box.appendChild(chubFilterRow);
      chubLinkRow = el("div", "display:none; gap:0.4rem; align-items:center; margin-bottom:0.5rem;");
      chubLinkInput = el("input", "flex-grow:1; padding:0.4rem; border-radius:6px; border:1px solid var(--border-color);");
      chubLinkInput.type = "text";
      chubLinkInput.placeholder = "🔗 ссылка на персонажа Chub: https://chub.ai/characters/<автор>/<персонаж> (если поиск не находит)";
      chubLinkInput.title = "Перенос по прямой ссылке: работает и для тех, кого Chub не показывает в поиске";
      const linkBtn = el("button", "background:#008c00; color:#fff; border-radius:8px; padding:0.4rem 0.7rem;", "➕ перенести");
      linkBtn.onclick = () => importChubByLink(linkBtn);
      chubLinkInput.onkeydown = (e) => { if (e.key === "Enter") importChubByLink(linkBtn); };
      chubLinkRow.append(chubLinkInput, linkBtn);
      box.appendChild(chubLinkRow);
      statusEl = el("div", "opacity:0.75; font-size:85%; margin-bottom:0.3rem;", "⏳ Загружаю список с GitHub…");
      box.appendChild(statusEl);
      corpStatusEl = el("div", "opacity:0.6; font-size:75%; margin-bottom:0.5rem;", "");
      box.appendChild(corpStatusEl);
      resultsEl = el("div", "display:flex; flex-direction:column; gap:0.5rem;");
      box.appendChild(resultsEl);
      panelEl.appendChild(box);
      document.body.appendChild(panelEl);
      setTimeout(() => { try { inputEl.focus(); } catch (e) {} }, 50);
      setSourceMode(sourceMode);
      await initCatalog(false);
    }

    async function initCatalog(force) {
      try {
        if (statusEl && sourceMode === "github") statusEl.textContent = "⏳ Загружаю список с GitHub…";
        await loadIndex(force);
      } catch (e) {
        console.error("GhCatalog loadIndex failed:", e);
        if (statusEl && sourceMode === "github") statusEl.textContent = "❌ Не получилось загрузить список с GitHub: " + (e && e.message || e) + " (нужен интернет; попробуйте ↻ список ещё раз)";
        return;
      }
      doSearch();
      // background corpus build (descriptions/categories) so search over descriptions kicks in
      ensureCorpus((done, total, finished) => {
        if (!panelEl) return;
        if (corpStatusEl) corpStatusEl.textContent = finished ? `📚 Описания загружены (${total}) — поиск теперь ищет и по описаниям/категориям.` : `📚 Индексирую описания для умного поиска: ${done}/${total}… (можно уже искать по именам)`;
        if (finished && inputEl && inputEl.value.trim()) doSearch();
      }).catch(e => console.warn("GhCatalog corpus failed:", e));
    }

    // ---------- 🔊 Озвучка сообщений (русский) ----------
    // Google Translate TTS (tl=ru) via superFetch in ≤180-char chunks — same keyless approach as
    // perchance.org/personalized-audiobook-narrator. Device ru voices (speechSynthesis) play locally.
    let audioBarEl = null, audioTextEl = null, audioVoiceSel = null, audioSpeedSel = null, audioStatusEl = null, audioEl = null, audioDlBtn = null, audioPlayBtn = null;
    let audioState = { text: "", msgId: null, blobUrl: null, cacheKey: "" };
    const audioCache = new Map();

    function cleanForSpeech(raw, charName, userName) {
      let t = String(raw || "");
      t = t.replace(/```[\s\S]*?```/g, " ");
      try { const d = document.createElement("div"); d.innerHTML = t; t = d.textContent || t; } catch (e) {}
      t = t.replace(/https?:\/\/\S+/g, " ");
      t = t.replace(/\{\{char\}\}/gi, charName || "").replace(/\{\{user\}\}/gi, userName || "");
      t = t.replace(/[*_#>`~|]/g, "");
      t = t.replace(/\s+/g, " ").trim();
      return t.slice(0, 6000);
    }
    function splitSentencesRu(para) {
      const out = [];
      let cur = "";
      for (let i = 0; i < para.length; i++) {
        cur += para[i];
        if (/[.!?…]/.test(para[i])) {
          if (para[i + 1] === '"' || para[i + 1] === "”" || para[i + 1] === ")" || para[i + 1] === "'") { cur += para[i + 1]; i++; }
          if (i >= para.length - 1 || /\s/.test(para[i + 1])) { out.push(cur.trim()); cur = ""; }
        }
      }
      if (cur.trim()) out.push(cur.trim());
      return out;
    }
    function splitForSpeech(text, maxChars) {
      const chunks = [];
      for (const para of String(text).split(/\n\s*\n/)) {
        const trimmed = para.trim();
        if (!trimmed) continue;
        for (const sent of splitSentencesRu(trimmed)) {
          if (!sent) continue;
          if (chunks.length && (chunks[chunks.length - 1] + " " + sent).length <= maxChars) chunks[chunks.length - 1] += " " + sent;
          else chunks.push(sent);
          while (chunks[chunks.length - 1].length > maxChars) {
            const s = chunks[chunks.length - 1];
            let cut = s.lastIndexOf(" ", maxChars);
            if (cut < maxChars * 0.5) cut = maxChars;
            const head = s.slice(0, cut).trim(), tail = s.slice(cut).trim();
            chunks[chunks.length - 1] = head;
            if (tail) chunks.push(tail);
          }
        }
      }
      return chunks.filter(Boolean);
    }
    async function googleTtsChunk(text, speed) {
      const url = "https://translate.google.com/translate_tts?ie=UTF-8&q=" + encodeURIComponent(text) + "&tl=ru&client=tw-ob&ttsspeed=" + encodeURIComponent(speed || 1);
      const res = await root.superFetch(url);
      if (!res.ok) throw new Error("http_" + res.status);
      const ct = res.headers.get("content-type") || "";
      if (!/audio/i.test(ct)) throw new Error("not_audio");
      return await res.arrayBuffer();
    }
    async function generateSpeechAudio(text, speed, onProgress) {
      const chunks = splitForSpeech(text, 180);
      if (!chunks.length) throw new Error("Пустой текст");
      const bufs = new Array(chunks.length);
      let idx = 0, done = 0;
      async function worker() {
        while (idx < chunks.length) {
          const i = idx++;
          let buf = null, err = null;
          for (let attempt = 0; attempt < 3 && !buf; attempt++) {
            try { buf = await googleTtsChunk(chunks[i], speed); }
            catch (e) { err = e; await new Promise(r => setTimeout(r, 600 * (attempt + 1))); }
          }
          if (!buf) throw err || new Error("TTS chunk failed");
          bufs[i] = buf;
          done++;
          if (onProgress) onProgress(done, chunks.length);
        }
      }
      await Promise.all([worker(), worker()]);
      return new Blob(bufs, { type: "audio/mpeg" });
    }
    function ruDeviceVoices() {
      try { return speechSynthesis.getVoices().filter(v => v.lang && v.lang.toLowerCase().startsWith("ru")); }
      catch (e) { return []; }
    }
    function stopDeviceSpeech() { try { speechSynthesis.cancel(); } catch (e) {} }
    function playDeviceSpeech(text, voiceName, rate) {
      stopDeviceSpeech();
      const voice = ruDeviceVoices().find(v => v.name === voiceName) || null;
      for (const chunk of splitForSpeech(text, 180)) {
        const u = new SpeechSynthesisUtterance(chunk);
        u.lang = "ru-RU";
        if (voice) u.voice = voice;
        u.rate = rate || 1;
        speechSynthesis.speak(u);
      }
    }
    function closeAudioBar() {
      stopDeviceSpeech();
      try { if (audioEl) audioEl.pause(); } catch (e) {}
      if (audioBarEl) { audioBarEl.remove(); audioBarEl = null; }
    }
    function ensureAudioBar() {
      if (audioBarEl) return;
      audioBarEl = el("div", "position:fixed; left:50%; transform:translateX(-50%); bottom:0.75rem; z-index:99999998; width:min(640px,96vw); background:var(--background); border:1px solid var(--border-color); border-radius:10px; padding:0.7rem 0.9rem; box-shadow:0 4px 24px rgba(0,0,0,.35);");
      const head = el("div", "display:flex; justify-content:space-between; align-items:center;");
      head.appendChild(el("div", "font-weight:bold;", "🔊 Озвучка сообщения (русский)"));
      const x = el("button", "", "✕");
      x.onclick = closeAudioBar;
      head.appendChild(x);
      audioBarEl.appendChild(head);
      audioBarEl.appendChild(el("div", "opacity:0.75; font-size:78%; margin:0.3rem 0;", "Режим Google: текст сообщения отправится в Google Translate TTS через прокси Perchance (superFetch), оттуда придёт MP3. Голос устройства озвучивается локально в браузере, без сети."));
      audioTextEl = el("div", "opacity:0.85; font-size:85%; max-height:4.5rem; overflow-y:auto; border:1px solid var(--border-color); border-radius:6px; padding:0.4rem; margin-bottom:0.5rem;", "");
      audioBarEl.appendChild(audioTextEl);
      const row = el("div", "display:flex; flex-wrap:wrap; gap:0.4rem; align-items:center;");
      audioVoiceSel = el("select", "padding:0.35rem; border-radius:6px; max-width:16rem;");
      audioVoiceSel.title = "Голос: Google MP3 (онлайн, русский) или голос устройства";
      audioSpeedSel = el("select", "padding:0.35rem; border-radius:6px;");
      audioSpeedSel.title = "Скорость чтения";
      for (const [v, l] of [["0.75", "0.75×"], ["1", "1×"], ["1.25", "1.25×"], ["1.5", "1.5×"]]) {
        const o = document.createElement("option"); o.value = v; o.textContent = l; if (v === "1") o.selected = true; audioSpeedSel.appendChild(o);
      }
      audioPlayBtn = el("button", "background:#1677ff; color:#fff; border-radius:8px; padding:0.4rem 0.8rem;", "▶ слушать");
      audioPlayBtn.onclick = () => playAudioFromBar();
      audioDlBtn = el("button", "", "⬇ MP3");
      audioDlBtn.hidden = true;
      audioDlBtn.onclick = () => {
        if (!audioState.blobUrl) return;
        const a = document.createElement("a");
        a.href = audioState.blobUrl;
        a.download = "message-" + (audioState.msgId || "audio") + ".mp3";
        a.click();
      };
      row.append(audioVoiceSel, audioSpeedSel, audioPlayBtn, audioDlBtn);
      audioBarEl.appendChild(row);
      audioEl = el("audio", "width:100%; margin-top:0.5rem;");
      audioEl.controls = true;
      audioEl.hidden = true;
      audioBarEl.appendChild(audioEl);
      audioStatusEl = el("div", "opacity:0.75; font-size:82%; margin-top:0.35rem;", "");
      audioBarEl.appendChild(audioStatusEl);
      document.body.appendChild(audioBarEl);
      refreshAudioVoices();
      try { if (speechSynthesis) speechSynthesis.onvoiceschanged = () => refreshAudioVoices(); } catch (e) {}
    }
    function refreshAudioVoices() {
      if (!audioVoiceSel) return;
      const cur = audioVoiceSel.value || "google";
      audioVoiceSel.innerHTML = "";
      const add = (v, l) => { const o = document.createElement("option"); o.value = v; o.textContent = l; audioVoiceSel.appendChild(o); };
      add("google", "Google MP3 · русский (онлайн)");
      for (const v of ruDeviceVoices()) add("device:" + v.name, "Устройство: " + v.name);
      audioVoiceSel.value = [...audioVoiceSel.options].some(o => o.value === cur) ? cur : "google";
    }
    async function playAudioFromBar() {
      const text = audioState.text;
      if (!text) { audioStatusEl.textContent = "Текст пустой — нечего озвучивать."; return; }
      const voiceVal = audioVoiceSel ? audioVoiceSel.value : "google";
      const speed = audioSpeedSel ? parseFloat(audioSpeedSel.value) : 1;
      if (voiceVal.startsWith("device:")) {
        try { audioEl.pause(); } catch (e) {}
        audioEl.hidden = true;
        playDeviceSpeech(text, voiceVal.slice("device:".length), speed);
        audioStatusEl.textContent = "▶ Озвучивает голос устройства… (скачать нельзя — это живой голос браузера)";
        audioDlBtn.hidden = true;
        return;
      }
      const key = "g:" + speed + ":" + text.length + ":" + text.slice(0, 120);
      audioPlayBtn.disabled = true;
      try {
        let url = audioCache.get(key);
        if (!url) {
          audioStatusEl.textContent = "⏳ Генерирую аудио (Google TTS, русский)…";
          const blob = await generateSpeechAudio(text, speed, (done, total) => {
            audioStatusEl.textContent = `⏳ Генерация аудио: ${done}/${total}…`;
          });
          url = URL.createObjectURL(blob);
          audioCache.set(key, url);
        }
        audioState.blobUrl = url;
        audioState.cacheKey = key;
        audioEl.src = url;
        audioEl.hidden = false;
        audioDlBtn.hidden = false;
        audioStatusEl.textContent = "▶ Готово — можно слушать или скачать MP3.";
        await audioEl.play().catch(() => {});
      } catch (e) {
        console.error("GorodAudio generate failed:", e);
        audioStatusEl.textContent = "❌ Не получилось сгенерировать аудио: " + (e && e.message || e) + ". Попробуйте голос устройства ниже.";
      } finally {
        audioPlayBtn.disabled = false;
      }
    }
    async function openAudioForMessage(msgId) {
      let raw = "", mName = "", userName = "";
      try {
        const m = await db.messages.get(msgId);
        if (m) {
          raw = m.message || m.content || "";
          mName = m.name || "";
          try { const th = await db.threads.get(m.threadId); userName = (th && th.userCharacter && th.userCharacter.name) || ""; } catch (e) {}
        }
      } catch (e) {}
      if (!raw) {
        const tx = document.querySelector('#messageFeed .message[data-id="' + msgId + '"] .messageText');
        raw = tx ? tx.innerText : "";
      }
      const text = cleanForSpeech(raw, mName, userName);
      audioState = { text, msgId, blobUrl: null, cacheKey: "" };
      ensureAudioBar();
      audioTextEl.textContent = text.slice(0, 700);
      audioStatusEl.textContent = text ? (text.length + " символов · русский · выберите голос и нажмите ▶ слушать") : "Пустой текст сообщения.";
      try { audioEl.pause(); } catch (e) {}
      audioEl.hidden = true;
      audioDlBtn.hidden = true;
    }
    function injectAudioButtons() {
      document.querySelectorAll("#messageFeed .message").forEach(m => {
        if (m.querySelector(".gorodaudio-btn")) return;
        const holder = m.querySelector(".bottomButtons") || m;
        const b = document.createElement("div");
        b.className = "emojiButton gorodaudio-btn";
        b.textContent = "🔊";
        b.title = "Озвучить сообщение (русский)";
        b.style.cssText = "cursor:pointer;";
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          const id = +m.dataset.id;
          if (id) openAudioForMessage(id);
        });
        holder.appendChild(b);
      });
    }
    let audioInjectTimer = null;
    function scheduleAudioInject() {
      if (audioInjectTimer) return;
      audioInjectTimer = setTimeout(() => { audioInjectTimer = null; try { injectAudioButtons(); } catch (e) {} }, 120);
    }
    try {
      const feed = document.querySelector("#messageFeed");
      if (feed && window.MutationObserver) new MutationObserver(scheduleAudioInject).observe(feed, { childList: true, subtree: true });
      scheduleAudioInject();
    } catch (e) {}

    return { open: (q) => openPanel(q || ""), close: closePanel };
  })();
