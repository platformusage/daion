# Oracle-нода

## Что делает воркер
- Следит за новыми `AIRequestSLA` в RequestManagerV2.
- Выполняет `runInference` (по умолчанию OpenAI) и вычисляет `resultHash`.
- Публикует `Commit`, ждёт `ORACLE_REVEAL_DELAY_MS` и отправляет `Reveal` с подписями.

## Настройка
1. Заполните `.env`: `REQUEST_MANAGER_ADDRESS`, `ORACLE_MNEMONIC`, RPC-параметры и ключи OpenAI.
2. Зарегистрируйте ноду в `NodeRegistryV2` (`npm run add-node`). Без этого контракт отклонит коммит.
3. Убедитесь, что у кошелька достаточно TON на две транзакции.

## Запуск
- Локально: `npm run oracle`.
- Для продакшена: заверните команду в systemd / PM2 / Docker и обеспечьте рестарт при падении.
- Логи содержат `queryId`, статусы commit/reveal и ошибки RPC.

## Важные детали
- `ORACLE_POLL_INTERVAL_MS` управляет периодичностью запроса on-chain state. Не ставьте слишком маленькие значения, чтобы не получить rate-limit.
- `ORACLE_REVEAL_DELAY_MS` нужен для того, чтобы успеть получить ответ от модели до того, как истечёт timeout SLA.
- Значения `ORACLE_COMMIT_VALUE` и `ORACLE_REVEAL_VALUE` можно уменьшить в тестнете, но в mainnet закладывайте запас.
- При сетевых ошибках воркер повторяет попытку; убедитесь, что используете надёжный RPC endpoint.
- Для аварийных уведомлений подключите `ALERT_WEBHOOK_URL`.

## Health oracle (RPC мониторинг)
- Запускается отдельно: `npm run health-oracle`.
- Отправляет `HealthOracleNotify` в EconomicsManager и включает on-chain circuit breaker при деградации RPC.
- При наличии `NODE_HEALTH_FEED_PATH` синхронизирует health-статусы нод в NodeRegistryV2.
- Для алертов используйте `ALERT_WEBHOOK_URL`.
