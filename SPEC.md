# Спецификация: Telegram ↔ «Город / Кира / София»

## Требования
- Воркер слушает Telegram-бота, кнопки/команды зависят от раздела и ответа.
- Выбор собеседника: «Город» (как раньше) или персонаж (Кира / София по share-ссылкам ai-character-chat).
- В режиме персонажа воркер раз в 5 минут тригерит сообщение от него.
- Воркер отдаёт страницу с iframe Perchance, чтобы не держать открытой вкладку редактора.
- Логика воркера — минимальное число файлов (один `worker.js` + `wrangler.toml`).
- Базовый генератор `8q91f25mcn` не модифицируется.

## Ограничения
- У `8q91f25mcn` нет HTTP API для входящих сообщений, поэтому ответы «Города» формирует
  отдельный генератор-мост на той же базе мира (`src/world/world.json`).
- Персонажи Кира, София и «18 image generator 💋 🔥» воспроизводятся по полным
  оригинальным карточкам из `ai-character-chat` (`roleInstruction`, `reminderMessage`,
  `initialMessages`, `customCode`, `imagePromptPrefix/Suffix/Triggers`, сохранены в
  `src/characters/`), а не путём внедрения в DOM базового генератора.
- `ai-text-plugin` требует живой браузер: воркер отдаёт страницу с iframe
  `https://null.perchance.org/<имя-сохранённого-моста>`, но вкладка браузера всё равно
  должна быть открыта. Генератор-мост должен быть сохранён.
- Динамическая карточка: `shareUrl` → `https://user.uploads.dev/file/<hash>.gz` →
  `DecompressionStream('gzip')` → `{addCharacter}`; кэш 10 мин с откатом на локальный
  снимок `src/characters/*.json`. `/loadchar <shareUrl>` регистрирует нового персонажа.

## Контракт
Секреты: `BOT_TOKEN`, `WEBHOOK_SECRET`, `BRIDGE_TOKEN`, `ADMIN_TOKEN`.
Durable Object `BridgeHub` (`idFromName('main')`) хранит `chats`, `queue`, `inflight`, `config`.

Задача очереди:
```json
{ "id": "uuid", "chatId": "123", "text": "...", "mode": "city|character",
  "character": "Кира|София|<имя>", "kind": "message|proactive|image|reset|lore|charload",
  "ts": 0, "placeholderId": 0, "userMessageId": 1001, "resetScope": "current|all" }
```
Задача удаления из памяти (`kind: 'forget'`):
```json
{ "id": "uuid", "chatId": "123", "kind": "forget", "forget":
  [{ "messageId": 1002, "userText": "...", "replyText": "...", "mode": "character", "character": "Кира" }] }
```
Воркер хранит `messageMemory` / `userMessageMemory` по Telegram message_id и при
`d:self`, `du:<id>`, `/del` или `/api/delete` удаляет сообщение в Telegram, чистит
`chats[chatId].history` и ставит `forget` в очередь; мост вычищает matching-строки из
`charMessages` / `messages` и ленты.

Ответ моста (`POST /api/result`):
```json
{ "jobId": "uuid", "text": "...", "section": "map|char|...",
  "buttons": [{ "label": "📸 Селфи", "cmd": "кидаешь селфи" }], "state": {},
  "prompt": "точный instruction, ушедший в ai-text-plugin",
  "promptMeta": { "label": "...", "tokens": 3897, "startWith": "...", "stopSequences": [] },
  "photoBase64": "<JPEG base64>", "charProactive": { "aiCountSinceLast": 0, "threshold": 12 } }
```
`callback_data` — индексы `b:N` через `buttonsRegistry` чата (лимит Telegram 64 байта).
Кнопки удаления: `d:self` (удалить сообщение с кнопкой, проверка по `botMessageIds`),
`du:<messageId>` (удалить сообщение пользователя, проверка по `recentUserMessageIds`),
`/del [N]` (удалить N последних сообщений бота + команду), `/api/delete` из моста.
Промт каждого ответа хранится в `chats[chatId].promptLog[pid]` (последние 20) и
открывается кнопкой `p:<pid>` / `/prompt`. Фото доставляется через Telegram `sendPhoto`
multipart из `photoBase64` (без публичного хостинга файла).

## Проактивность
Cron `*/5 * * * *` → `scheduled()` → `/cron` → `tick()`; плюс `setInterval(5 мин)` в мосте
→ `/api/tick`. Для чатов `mode === 'character' && auto !== false` раз в ≥4 минуты
ставится одна задача `kind: 'proactive'` по правилам `customCode` выбранного персонажа:
Кира — вероятности из её `/view`-движка (0.20 через 5/30 мин, 1.00 через 60 мин / 16 ч);
София — PROACTIVE ENGINE v3.2 (счётчик реплик ≥ порога 10–15, типы инициатив
question/topic/invite/share/selfaction/leave/challenge); генератор фото не инициирует сам.
При отсутствии моста отвечает локальная симуляция воркера. Задачи старше 10 минут
отбрасываются, «зависшие» inflight возвращаются в очередь через 60 с.

## Память
Команды и служебные префиксы проактивных ходов не пишутся в историю (`cleanMemoryText`);
истории `city`, `char:Кира`, `char:София` раздельны, лимит 24 записи в воркере и
20/32 в мосте с бюджетом токенов через `countTokens`.
Лор чата (`st.lore` + резерв `perchance_lore_entries`) един для всех персонажей диалога:
`/view` Киры и `/lore <текст>` пишут туда, `buildAiCharInstruction` читает его как
скрытое системное сообщение `[[Lore]]: 📚 Лор событий:` в начале `<MESSAGES>`;
`/new` очищает историю, лор, сводки и счётчики проактивности.
