# Деплой Cloudflare Worker «Город → Telegram»

## 1. Создайте бота
В Telegram: `@BotFather` → `/newbot` → получите `BOT_TOKEN`.

## 2. Подготовьте секреты
Запустите в папке `src/` (там лежит `wrangler.toml`):

```bash
npx wrangler login
npx wrangler secret put BOT_TOKEN        # токен от BotFather
npx wrangler secret put WEBHOOK_SECRET   # любая случайная строка, например openssl rand -hex 24
npx wrangler secret put BRIDGE_TOKEN     # любая случайная строка (общий ключ воркера и моста)
npx wrangler secret put ADMIN_TOKEN      # ключ для /setup и /api/state (можно тот же, что BRIDGE_TOKEN)
```

## 3. Задеплойте
```bash
npx wrangler deploy
```
Запомните адрес вида `https://gorod-telegram-bridge.<ваш-субдомен>.workers.dev`.

## 4. Привяжите webhook и меню команд
```bash
curl -X POST https://gorod-telegram-bridge.<субдомен>.workers.dev/setup \
  -H "Authorization: Bearer <ADMIN_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"dropPending":true}'
```
В ответе должно быть `"ok": true`, а `info.result.url` — ваш `/telegram/webhook`.

## 5. Подключите Perchance-мост
Откройте этот генератор (мост), в поле **Worker URL** вставьте
`https://gorod-telegram-bridge.<субдомен>.workers.dev`, в **Bridge token** — `BRIDGE_TOKEN`,
нажмите **«Подключить»**. Мост должен показать статус «Подключено».

> Пока мост не подключён, бот отвечает встроенной локальной симуляцией города
> (время, карта, афиша, жители, диалоги) — кнопки и разделы работают сразу после деплоя.

## API воркера

| Метод | Путь | Назначение |
|---|---|---|
| POST | `/telegram/webhook` | Webhook Telegram (проверяется `X-Telegram-Bot-Api-Secret-Token`) |
| GET | `/api/poll` | Long-poll очереди сообщений для моста (авторизация `Bearer BRIDGE_TOKEN`) |
| POST | `/api/result` | Мост возвращает `{jobId, text, section, buttons, state}` |
| GET/POST | `/api/state` | Отладка: состояние чатов, `{"action":"reset","chatId":"..."}` |
| POST | `/setup` | `setWebhook` + `setMyCommands` (авторизация `Bearer ADMIN_TOKEN`) |

## Безопасность
Никаких токенов в коде нет. `WEBHOOK_SECRET` проверяет, что запросы приходят именно от Telegram,
`BRIDGE_TOKEN` — что к очереди подключается только ваш мост, `ADMIN_TOKEN` — только администратор.
Сообщения пользователей проходят через ваш Worker и Telegram (и через мост на Perchance, когда он подключён).
