// Cloudflare Worker: Telegram <-> «Город» (Perchance)
// Деплой: см. src/worker/README.md и src/README.md
// Секреты задаются через `npx wrangler secret put ...`, в коде их нет.

import { HELP_TEXT, SECTIONS, deriveButtons, detectSection, telegramKeyboard, normalizeCommand, BASE_GENERATOR_URL } from '../shared/sections.js';
import { respondLocally } from './fallback.js';

const TG_API = 'https://api.telegram.org/bot';
const BRIDGE_OFFLINE_MS = 90_000;
const MAX_TEXT = 4000;

function escHtml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function safeText(s, isHtml = false) {
  let out = String(s ?? '').trim();
  if (!isHtml) out = escHtml(out);
  if (out.length > MAX_TEXT) out = out.slice(0, MAX_TEXT - 1) + '…';
  return out || '…';
}

async function tg(token, method, body = {}) {
  if (!token) return { ok: false, description: 'BOT_TOKEN not set' };
  try {
    const res = await fetch(TG_API + token + '/' + method, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12000),
    });
    const data = await res.json();
    if (!data.ok) console.error('Telegram', method, data.description || data);
    return data;
  } catch (e) {
    console.error('Telegram', method, String(e));
    return { ok: false, description: String(e) };
  }
}

function bearer(req) {
  const h = req.headers.get('authorization') || '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : (req.headers.get('x-bridge-token') || '').trim();
}

function checkToken(req, expected) {
  return !!expected && bearer(req) === expected;
}

export class BridgeHub {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this._chain = Promise.resolve();
    this._waiters = new Set();
  }

  async load() {
    if (this._loaded) return;
    const saved = await this.state.storage.get('state');
    // state: { chats, queue, lastBridgePoll }
    this._data = saved && typeof saved === 'object'
      ? saved
      : { chats: {}, queue: [], inflight: {}, lastBridgePoll: 0 };
    if (!this._data.chats) this._data.chats = {};
    if (!this._data.queue) this._data.queue = [];
    if (!this._data.inflight) this._data.inflight = {};
    this._loaded = true;
  }

  async withState(fn) {
    const prev = this._chain;
    let release;
    this._chain = new Promise(r => (release = r));
    if (prev) await prev;
    try {
      await this.load();
      const result = await fn(this._data);
      await this.state.storage.put('state', this._data);
      return result;
    } finally {
      release();
    }
  }

  chat(chatId) {
    const id = String(chatId);
    if (!this._data.chats[id]) {
      this._data.chats[id] = {
        section: 'main', place: 'Улица', hour: 14, day: 1,
        openPlaces: [], knownPeople: [], dialog: null,
        history: [], lastResponse: '', buttonsRegistry: [],
        pendingMessageId: null, lastUpdate: Date.now(),
      };
    }
    return this._data.chats[id];
  }

  _flushWaiters() {
    if (!this._waiters.size || !this._data.queue.length) return;
    for (const w of [...this._waiters]) {
      if (!this._data.queue.length) break;
      this._waiters.delete(w);
      w(this._takeNextJob());
    }
  }

  _takeNextJob() {
    const job = this._data.queue.shift();
    if (job) this._data.inflight[job.id] = job;
    return job;
  }

  async poll() {
    let waiterPromise = null;
    await this.withState(() => {
      this._data.lastBridgePoll = Date.now();
      if (this._data.queue.length) return;
      waiterPromise = new Promise(resolve => {
        const w = job => resolve(job || null);
        this._waiters.add(w);
        setTimeout(() => {
          if (this._waiters.delete(w)) w(null);
        }, 22000);
      });
    });
    return waiterPromise ? await waiterPromise : await this.withState(() => this._takeNextJob() || null);
  }

  async deliver(chatId, text, { section, buttons, statePatch, isHtml = false, job = null, replaceMessageId = null } = {}) {
    const prepared = await this.withState(() => {
      const st = this.chat(chatId);
      const finalSection = SECTIONS[section] ? section : (SECTIONS[st.section] ? st.section : 'main');
      st.section = finalSection;
      st.lastResponse = text;
      st.lastUpdate = Date.now();
      if (statePatch && typeof statePatch === 'object') {
        for (const key of ['place', 'hour', 'day', 'openPlaces', 'knownPeople', 'dialog']) {
          if (statePatch[key] !== undefined) st[key] = statePatch[key];
        }
      }
      if (job) {
        st.history.push({ role: 'user', text: String(job.text || '').slice(0, 1200) });
        st.history.push({ role: 'city', text: String(text).slice(0, 1200) });
        if (st.history.length > 40) st.history = st.history.slice(-40);
        delete this._data.inflight[job.id];
      }
      const flat = (Array.isArray(buttons) && buttons.length)
        ? buttons.slice(0, 10).map(b => ({ label: String(b.label || '').slice(0, 58), cmd: String(b.cmd || '').slice(0, 180) }))
        : deriveButtons({
          section: finalSection,
          text,
          state: { locations: st.openPlaces?.length ? st.openPlaces : [], people: st.knownPeople || [], place: st.place },
        });
      return { finalSection, flat, markup: telegramKeyboard(flat, st), targetId: replaceMessageId || null };
    });

    const body = {
      chat_id: chatId,
      text: safeText(text, isHtml),
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_markup: prepared.markup,
    };
    let res;
    if (prepared.targetId) {
      res = await tg(this.env.BOT_TOKEN, 'editMessageText', { ...body, message_id: prepared.targetId });
      if (!res.ok) res = await tg(this.env.BOT_TOKEN, 'sendMessage', body);
    } else {
      res = await tg(this.env.BOT_TOKEN, 'sendMessage', body);
    }
    await this.withState(() => { this.chat(chatId).pendingMessageId = null; });
    return { section: prepared.finalSection, buttons: prepared.flat.length, sent: !!res.ok };
  }

  async handleUpdate(update) {
    // Callback с кнопки
    if (update.callback_query) {
      const cq = update.callback_query;
      const chatId = String(cq.message?.chat?.id ?? cq.from?.id);
      await tg(this.env.BOT_TOKEN, 'answerCallbackQuery', { callback_query_id: cq.id });
      await tg(this.env.BOT_TOKEN, 'editMessageReplyMarkup', {
        chat_id: chatId, message_id: cq.message?.message_id, reply_markup: { inline_keyboard: [] },
      }).catch(() => {});

      let commandText = '';
      const data = String(cq.data || '');
      if (data.startsWith('b:')) {
        const idx = Number(data.slice(2));
        commandText = await this.withState(() => this.chat(chatId).buttonsRegistry?.[idx] || '/menu');
      } else if (data.startsWith('s:')) {
        commandText = '/section ' + data.slice(2);
      } else if (data.startsWith('c:')) {
        commandText = data.slice(2);
      }
      if (!commandText) commandText = '/menu';
      return this.handleText(chatId, commandText, { fromCallback: true });
    }

    const msg = update.message || update.edited_message;
    if (!msg || !msg.chat) return { ignored: true };
    const chatId = String(msg.chat.id);
    const text = String(msg.text || msg.caption || '').trim();
    if (!text) return this.deliver(chatId, 'Напишите текст или нажмите кнопку.', { section: 'main' });
    return this.handleText(chatId, text, {});
  }

  async handleText(chatId, text, { fromCallback = false } = {}) {
    const cmd = normalizeCommand(text);
    const arg = String(text).replace(/^\/[a-zA-Zа-яА-ЯёЁ0-9_]+\s*/, '').trim();

    // Быстрые команды, не требующие генерации
    if (cmd === '/start' || cmd === '/help') {
      return this.deliver(chatId, HELP_TEXT, { section: 'main', isHtml: true });
    }
    if (cmd === '/menu') {
      const st = await this.withState(() => {
        const cur = this.chat(chatId);
        cur.section = 'main';
        return { place: cur.place, hour: cur.hour, day: cur.day };
      });
      return this.deliver(chatId, `🏙️ <b>Город</b> · День ${st.day}, ${String(st.hour).padStart(2, '0')}:00\nВы здесь: <b>${escHtml(st.place)}</b>. Выберите раздел:`, { section: 'main', isHtml: true });
    }
    if (cmd === '/section' && SECTIONS[arg.toLowerCase()]) {
      const sec = arg.toLowerCase();
      return this.deliver(chatId, `Раздел: <b>${SECTIONS[sec].title}</b>`, { section: sec, isHtml: true });
    }

    const offline = await this.withState(() => Date.now() - (this._data.lastBridgePoll || 0) > BRIDGE_OFFLINE_MS);
    if (offline) {
      // Мост не подключён — отвечает встроенная симуляция, бот не молчит.
      const local = await this.withState(() => respondLocally(text, this.chat(chatId)));
      return this.deliver(chatId, local.text, { section: local.section, isHtml: true });
    }

    // Ставим задачу в очередь и показываем «печатает…»
    const job = {
      id: crypto.randomUUID(),
      chatId,
      text,
      section: cmd ? detectSection(text, '', 'main') : undefined,
      ts: Date.now(),
      placeholderId: null,
    };
    const placeholder = await tg(this.env.BOT_TOKEN, 'sendMessage', {
      chat_id: chatId, text: '⏳ Город отвечает…', disable_web_page_preview: true,
    });
    if (placeholder.ok && placeholder.result?.message_id) job.placeholderId = placeholder.result.message_id;

    await this.withState(() => {
      this._data.queue.push(job);
      this._flushWaiters();
    });
    return { queued: true, jobId: job.id };
  }

  async submitResult(payload) {
    const jobId = String(payload?.jobId || '');
    if (!jobId) return { ok: false, error: 'jobId required' };
    const job = await this.withState(() => this._data.inflight[jobId] || this._data.queue.find(j => j.id === jobId) || null);
    if (!job) return { ok: false, error: 'unknown or already answered jobId' };
    job._userText = job.text;
    const text = String(payload.text || '').trim();
    if (!text) return { ok: false, error: 'empty text' };
    const section = detectSection(job.text, text, payload.section || 'main');
    return this.deliver(job.chatId, text, {
      section,
      buttons: payload.buttons,
      statePatch: payload.state,
      isHtml: false,
      job,
      replaceMessageId: job.placeholderId || null,
    });
  }

  async getState(req) {
    const url = new URL(req.url);
    if (req.method === 'POST') {
      const body = await req.json().catch(() => ({}));
      if (body.action === 'reset' && body.chatId) {
        await this.withState(() => {
          delete this._data.chats[String(body.chatId)];
        });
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
      chatCount: Object.keys(this._data.chats).length,
      chats,
    };
  }

  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === '/api/poll' && request.method === 'GET') {
      const job = await this.poll();
      return Response.json({ ok: true, job }, { headers: { 'cache-control': 'no-store' } });
    }
    if (path === '/api/result' && request.method === 'POST') {
      const payload = await request.json().catch(() => ({}));
      const r = await this.submitResult(payload);
      return Response.json(r, { status: r.ok ? 200 : 400 });
    }
    if (path === '/api/state') {
      return Response.json(await this.getState(request));
    }
    if (path === '/telegram/webhook' && request.method === 'POST') {
      const update = await request.json().catch(() => ({}));
      const r = await this.handleUpdate(update);
      return Response.json({ ok: true, ...r });
    }
    return Response.json({ ok: false, error: 'not found' }, { status: 404 });
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === '/' && request.method === 'GET') {
      return Response.json({
        ok: true,
        service: 'gorod-telegram-bridge',
        baseGenerator: BASE_GENERATOR_URL,
        endpoints: ['/telegram/webhook', '/api/poll', '/api/result', '/api/state', '/setup'],
      });
    }

    if (path === '/setup' && request.method === 'POST') {
      if (!checkToken(request, env.ADMIN_TOKEN || env.BRIDGE_TOKEN)) {
        return Response.json({ ok: false, error: 'unauthorized' }, { status: 401 });
      }
      const body = await request.json().catch(() => ({}));
      const webhookUrl = body.webhookUrl || (url.origin + '/telegram/webhook');
      const setWebhook = await tg(env.BOT_TOKEN, 'setWebhook', {
        url: webhookUrl,
        secret_token: env.WEBHOOK_SECRET,
        allowed_updates: ['message', 'callback_query'],
// Cloudflare Worker: Telegram <-> «Город» (Perchance)
// Деплой: см. src/worker/README.md и src/README.md
// Секреты задаются через `npx wrangler secret put ...`, в коде их нет.

import { HELP_TEXT, SECTIONS, deriveButtons, detectSection, telegramKeyboard, normalizeCommand, BASE_GENERATOR_URL } from '../shared/sections.js';
import { respondLocally } from './fallback.js';

const TG_API = 'https://api.telegram.org/bot';
const BRIDGE_OFFLINE_MS = 90_000;
const MAX_TEXT = 4000;

function escHtml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function safeText(s, isHtml = false) {
  let out = String(s ?? '').trim();
  if (!isHtml) out = escHtml(out);
  if (out.length > MAX_TEXT) out = out.slice(0, MAX_TEXT - 1) + '…';
  return out || '…';
}

async function tg(token, method, body = {}) {
  if (!token) return { ok: false, description: 'BOT_TOKEN not set' };
  try {
    const res = await fetch(TG_API + token + '/' + method, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12000),
    });
    const data = await res.json();
    if (!data.ok) console.error('Telegram', method, data.description || data);
    return data;
  } catch (e) {
    console.error('Telegram', method, String(e));
    return { ok: false, description: String(e) };
  }
}

function bearer(req) {
  const h = req.headers.get('authorization') || '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : (req.headers.get('x-bridge-token') || '').trim();
}

function checkToken(req, expected) {
  return !!expected && bearer(req) === expected;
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
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...corsHeaders(req), ...extra },
  });
}

function withCors(req, res) {
  const h = new Headers(res.headers);
  for (const [k, v] of Object.entries(corsHeaders(req))) h.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

export class BridgeHub {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this._chain = Promise.resolve();
    this._waiters = new Set();
  }

  async load() {
    if (this._loaded) return;
    const saved = await this.state.storage.get('state');
    // state: { chats, queue, lastBridgePoll }
    this._data = saved && typeof saved === 'object'
      ? saved
      : { chats: {}, queue: [], inflight: {}, lastBridgePoll: 0 };
    if (!this._data.chats) this._data.chats = {};
    if (!this._data.queue) this._data.queue = [];
    if (!this._data.inflight) this._data.inflight = {};
    this._loaded = true;
  }

  async withState(fn) {
    const prev = this._chain;
    let release;
    this._chain = new Promise(r => (release = r));
    if (prev) await prev;
    try {
      await this.load();
      const result = await fn(this._data);
      await this.state.storage.put('state', this._data);
      return result;
    } finally {
      release();
    }
  }

  chat(chatId) {
    const id = String(chatId);
    if (!this._data.chats[id]) {
      this._data.chats[id] = {
        section: 'main', place: 'Улица', hour: 14, day: 1,
        openPlaces: [], knownPeople: [], dialog: null,
        history: [], lastResponse: '', buttonsRegistry: [],
        pendingMessageId: null, lastUpdate: Date.now(),
      };
    }
    return this._data.chats[id];
  }

  _flushWaiters() {
    if (!this._waiters.size || !this._data.queue.length) return;
    for (const w of [...this._waiters]) {
      if (!this._data.queue.length) break;
      this._waiters.delete(w);
      w(this._takeNextJob());
    }
  }

  _takeNextJob() {
    const job = this._data.queue.shift();
    if (job) this._data.inflight[job.id] = job;
    return job;
  }

  async poll() {
    let waiterPromise = null;
    await this.withState(() => {
      this._data.lastBridgePoll = Date.now();
      if (this._data.queue.length) return;
      waiterPromise = new Promise(resolve => {
        const w = job => resolve(job || null);
        this._waiters.add(w);
        setTimeout(() => {
          if (this._waiters.delete(w)) w(null);
        }, 22000);
      });
    });
    return waiterPromise ? await waiterPromise : await this.withState(() => this._takeNextJob() || null);
  }

  async deliver(chatId, text, { section, buttons, statePatch, isHtml = false, job = null, replaceMessageId = null } = {}) {
    const prepared = await this.withState(() => {
      const st = this.chat(chatId);
      const finalSection = SECTIONS[section] ? section : (SECTIONS[st.section] ? st.section : 'main');
      st.section = finalSection;
      st.lastResponse = text;
      st.lastUpdate = Date.now();
      if (statePatch && typeof statePatch === 'object') {
        for (const key of ['place', 'hour', 'day', 'openPlaces', 'knownPeople', 'dialog']) {
          if (statePatch[key] !== undefined) st[key] = statePatch[key];
        }
      }
      if (job) {
        st.history.push({ role: 'user', text: String(job.text || '').slice(0, 1200) });
        st.history.push({ role: 'city', text: String(text).slice(0, 1200) });
        if (st.history.length > 40) st.history = st.history.slice(-40);
        delete this._data.inflight[job.id];
      }
      const flat = (Array.isArray(buttons) && buttons.length)
        ? buttons.slice(0, 10).map(b => ({ label: String(b.label || '').slice(0, 58), cmd: String(b.cmd || '').slice(0, 180) }))
        : deriveButtons({
          section: finalSection,
          text,
          state: { locations: st.openPlaces?.length ? st.openPlaces : [], people: st.knownPeople || [], place: st.place },
        });
      return { finalSection, flat, markup: telegramKeyboard(flat, st), targetId: replaceMessageId || null };
    });

    const body = {
      chat_id: chatId,
      text: safeText(text, isHtml),
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_markup: prepared.markup,
    };
    let res;
    if (prepared.targetId) {
      res = await tg(this.env.BOT_TOKEN, 'editMessageText', { ...body, message_id: prepared.targetId });
      if (!res.ok) res = await tg(this.env.BOT_TOKEN, 'sendMessage', body);
    } else {
      res = await tg(this.env.BOT_TOKEN, 'sendMessage', body);
    }
    await this.withState(() => { this.chat(chatId).pendingMessageId = null; });
    return { section: prepared.finalSection, buttons: prepared.flat.length, sent: !!res.ok };
  }

  async handleUpdate(update) {
    // Callback с кнопки
    if (update.callback_query) {
      const cq = update.callback_query;
      const chatId = String(cq.message?.chat?.id ?? cq.from?.id);
      await tg(this.env.BOT_TOKEN, 'answerCallbackQuery', { callback_query_id: cq.id });
      await tg(this.env.BOT_TOKEN, 'editMessageReplyMarkup', {
        chat_id: chatId, message_id: cq.message?.message_id, reply_markup: { inline_keyboard: [] },
      }).catch(() => {});

      let commandText = '';
      const data = String(cq.data || '');
      if (data.startsWith('b:')) {
        const idx = Number(data.slice(2));
        commandText = await this.withState(() => this.chat(chatId).buttonsRegistry?.[idx] || '/menu');
      } else if (data.startsWith('s:')) {
        commandText = '/section ' + data.slice(2);
      } else if (data.startsWith('c:')) {
        commandText = data.slice(2);
      }
      if (!commandText) commandText = '/menu';
      return this.handleText(chatId, commandText, { fromCallback: true });
    }

    const msg = update.message || update.edited_message;
    if (!msg || !msg.chat) return { ignored: true };
    const chatId = String(msg.chat.id);
    const text = String(msg.text || msg.caption || '').trim();
    if (!text) return this.deliver(chatId, 'Напишите текст или нажмите кнопку.', { section: 'main' });
    return this.handleText(chatId, text, {});
  }

  async handleText(chatId, text, { fromCallback = false } = {}) {
    const cmd = normalizeCommand(text);
    const arg = String(text).replace(/^\/[a-zA-Zа-яА-ЯёЁ0-9_]+\s*/, '').trim();

    // Быстрые команды, не требующие генерации
    if (cmd === '/start' || cmd === '/help') {
      return this.deliver(chatId, HELP_TEXT, { section: 'main', isHtml: true });
    }
    if (cmd === '/menu') {
      const st = await this.withState(() => {
        const cur = this.chat(chatId);
        cur.section = 'main';
        return { place: cur.place, hour: cur.hour, day: cur.day };
      });
      return this.deliver(chatId, `🏙️ <b>Город</b> · День ${st.day}, ${String(st.hour).padStart(2, '0')}:00\nВы здесь: <b>${escHtml(st.place)}</b>. Выберите раздел:`, { section: 'main', isHtml: true });
    }
    if (cmd === '/section' && SECTIONS[arg.toLowerCase()]) {
      const sec = arg.toLowerCase();
      return this.deliver(chatId, `Раздел: <b>${SECTIONS[sec].title}</b>`, { section: sec, isHtml: true });
    }

    const offline = await this.withState(() => Date.now() - (this._data.lastBridgePoll || 0) > BRIDGE_OFFLINE_MS);
    if (offline) {
      // Мост не подключён — отвечает встроенная симуляция, бот не молчит.
      const local = await this.withState(() => respondLocally(text, this.chat(chatId)));
      return this.deliver(chatId, local.text, { section: local.section, isHtml: true });
    }

    // Ставим задачу в очередь и показываем «печатает…»
    const job = {
      id: crypto.randomUUID(),
      chatId,
      text,
      section: cmd ? detectSection(text, '', 'main') : undefined,
      ts: Date.now(),
      placeholderId: null,
    };
    const placeholder = await tg(this.env.BOT_TOKEN, 'sendMessage', {
      chat_id: chatId, text: '⏳ Город отвечает…', disable_web_page_preview: true,
    });
    if (placeholder.ok && placeholder.result?.message_id) job.placeholderId = placeholder.result.message_id;

    await this.withState(() => {
      this._data.queue.push(job);
      this._flushWaiters();
    });
    return { queued: true, jobId: job.id };
  }

  async submitResult(payload) {
    const jobId = String(payload?.jobId || '');
    if (!jobId) return { ok: false, error: 'jobId required' };
    const job = await this.withState(() => this._data.inflight[jobId] || this._data.queue.find(j => j.id === jobId) || null);
    if (!job) return { ok: false, error: 'unknown or already answered jobId' };
    job._userText = job.text;
    const text = String(payload.text || '').trim();
    if (!text) return { ok: false, error: 'empty text' };
    const section = detectSection(job.text, text, payload.section || 'main');
    return this.deliver(job.chatId, text, {
      section,
      buttons: payload.buttons,
      statePatch: payload.state,
      isHtml: false,
      job,
      replaceMessageId: job.placeholderId || null,
    });
  }

  async getState(req) {
    const url = new URL(req.url);
    if (req.method === 'POST') {
      const body = await req.json().catch(() => ({}));
      if (body.action === 'reset' && body.chatId) {
        await this.withState(() => {
          delete this._data.chats[String(body.chatId)];
        });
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
      chatCount: Object.keys(this._data.chats).length,
      chats,
    };
  }

  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === '/api/poll' && request.method === 'GET') {
      const job = await this.poll();
      return Response.json({ ok: true, job }, { headers: { 'cache-control': 'no-store' } });
    }
    if (path === '/api/result' && request.method === 'POST') {
      const payload = await request.json().catch(() => ({}));
      const r = await this.submitResult(payload);
      return Response.json(r, { status: r.ok ? 200 : 400 });
    }
    if (path === '/api/state') {
      return Response.json(await this.getState(request));
    }
    if (path === '/telegram/webhook' && request.method === 'POST') {
      const update = await request.json().catch(() => ({}));
      const r = await this.handleUpdate(update);
      return Response.json({ ok: true, ...r });
    }
    return Response.json({ ok: false, error: 'not found' }, { status: 404 });
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    if (path === '/' && request.method === 'GET') {
      return jsonResponse(request, {
        ok: true,
        service: 'gorod-telegram-bridge',
        baseGenerator: BASE_GENERATOR_URL,
        endpoints: ['/telegram/webhook', '/api/poll', '/api/result', '/api/state', '/setup'],
      });
    }

    if (path === '/setup' && request.method === 'POST') {
      if (!checkToken(request, env.ADMIN_TOKEN || env.BRIDGE_TOKEN)) {
        return jsonResponse(request, { ok: false, error: 'unauthorized' }, 401);
      }
      const body = await request.json().catch(() => ({}));
      const webhookUrl = body.webhookUrl || (url.origin + '/telegram/webhook');
      const setWebhook = await tg(env.BOT_TOKEN, 'setWebhook', {
        url: webhookUrl,
        secret_token: env.WEBHOOK_SECRET,
        allowed_updates: ['message', 'callback_query'],
        drop_pending_updates: !!body.dropPending,
      });
      const commands = [
        { command: 'start', description: 'Начать / главное меню' },
        { command: 'menu', description: 'Главное меню разделов' },
        { command: 'map', description: 'Карта города' },
        { command: 'people', description: 'Жители города' },
        { command: 'event', description: 'Случайное событие' },
        { command: 'time', description: 'Время в городе' },
        { command: 'story', description: 'Режиссёр сюжета' },
        { command: 'dialog', description: 'Открыть диалог' },
        { command: 'mem', description: 'Память города' },
        { command: 'help', description: 'Список команд' },
      ];
      const setCommands = await tg(env.BOT_TOKEN, 'setMyCommands', { commands });
      const info = await tg(env.BOT_TOKEN, 'getWebhookInfo');
      return jsonResponse(request, { ok: setWebhook.ok && setCommands.ok, webhookUrl, setWebhook, setCommands, info });
    }

    if (path === '/telegram/webhook' && request.method === 'POST') {
      const secret = request.headers.get('x-telegram-bot-api-secret-token');
      if (!env.WEBHOOK_SECRET || secret !== env.WEBHOOK_SECRET) {
        return jsonResponse(request, { ok: false, error: 'invalid secret token' }, 403);
      }
      const update = await request.json().catch(() => ({}));
      // Отвечаем Telegram сразу (<10 с), а работу ведём в фоне.
      // В DO передаём новый Request с телом update: исходный Request уже прочитан.
      const id = env.HUB.idFromName('main');
      const stub = env.HUB.get(id);
      ctx.waitUntil(
        stub.fetch(new Request('https://hub/telegram/webhook', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(update),
        })).then(r => r.text()).catch(e => console.error('hub error', e))
      );
      return jsonResponse(request, { ok: true });
    }

    if ((path === '/api/poll' || path === '/api/result' || path === '/api/state') && checkToken(request, env.BRIDGE_TOKEN || env.ADMIN_TOKEN)) {
      const id = env.HUB.idFromName('main');
      return withCors(request, await env.HUB.get(id).fetch(request));
    }

    if (path === '/api/poll' || path === '/api/result' || path === '/api/state') {
      return jsonResponse(request, { ok: false, error: 'unauthorized' }, 401);
    }

    return jsonResponse(request, { ok: false, error: 'not found' }, 404);
  },
};

      // Отвечаем Telegram сразу (<10 с), а работу ведём в фоне.
      // В DO передаём новый Request с телом update: исходный Request уже прочитан.
      const id = env.HUB.idFromName('main');
      const stub = env.HUB.get(id);
      ctx.waitUntil(
        stub.fetch(new Request('https://hub/telegram/webhook', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(update),
        })).then(r => r.text()).catch(e => console.error('hub error', e))
      );
      return Response.json({ ok: true });
    }

    if ((path === '/api/poll' || path === '/api/result' || path === '/api/state') && checkToken(request, env.BRIDGE_TOKEN || env.ADMIN_TOKEN)) {
      const id = env.HUB.idFromName('main');
      return env.HUB.get(id).fetch(request);
    }

    if (path === '/api/poll' || path === '/api/result' || path === '/api/state') {
      return Response.json({ ok: false, error: 'unauthorized' }, { status: 401 });
    }

    return Response.json({ ok: false, error: 'not found' }, { status: 404 });
  },
};
