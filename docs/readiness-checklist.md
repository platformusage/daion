# Чек‑лист readiness (non‑MVP запуск)

## Сборка и проверки
- `npm run build` без предупреждений.
- `npm test` и `npm run fuzz` без флейков (минимум 3 прогона).
- `npm run analyze` (snapshot gas/size) без ошибок.
- `npm run audit-report` с зелёными статусами.

## Инварианты контрактов
- Сумма выплат по escrow равна escrow с учётом округлений.
- Нет повторной финализации по одному `queryId`.
- Вызовы admin‑методов доступны только owner/requestManager.
- Нет делений на 0 и отрицательных балансов.
- `MAX_NODES`, лимиты APY/maxInflation, границы multipliers соблюдаются.

## Экономика и токеномика
- Проценты providers/treasury/burn/rebate/insurance суммируются в 100%.
- Ребейт, burn и страховой пул получают корректные суммы.
- Распределение провайдерам соответствует весам и не приводит к переплате.

## Безопасность и аудит
- Внешний аудит контрактов (RequestManagerV2, EconomicsManager, StakingPool).
- Проверка сигнатур `SignedBundle` и связки commit/reveal на тестнете.
- Ревью оракла: хранение секретов, retries, circuit breaker.

## Инфраструктура и наблюдаемость
- RPC endpoints отказоустойчивы, есть резервные.
- Health‑oracle включён и управляет RPC health.
- Логи оракла структурированы (pino), метрики/алерты настроены.
- Индексатор `npm run indexer` пишет события в `reports/indexer.jsonl`.

## Операции и ключи
- Кошельки разделены: owner/admin, oracle nodes, health‑oracle.
- Секреты не в репозитории, `.env` заполнен корректно.
- План ротации ключей и миграции контрактов утверждён.

## Запуск и rollback
- Отдельный тестнет‑сценарий с реальными нагрузками.
- План миграции на новые адреса контрактов и отката.
- Документированы шаги `deploy` → `wire` → `bootstrap` → `oracle`.


## Status (2026-02-04)
- `npm test`: PASS (6 suites passed, 1 skipped; 15 tests passed, 1 skipped).
- `npx tact --check --config tact.config.json`: PASS.
- `npm run typecheck`: PASS.
- `npm run audit-report`: updated `reports/audit-report.md`.
- `npm run check-env`: missing 32 keys from `.env.example`: ALERT_COOLDOWN_MS, ALERT_WEBHOOK_URL, DAION_REGISTRY_ADDRESS, ECONOMICS_MANAGER_ADDRESS, HEALTH_ORACLE_ADDRESS, HEALTH_ORACLE_MAX_LATENCY_MS, HEALTH_ORACLE_MAX_PRIORITY_MULT_BPS, HEALTH_ORACLE_MIN_PRIORITY_MULT_BPS, HEALTH_ORACLE_MNEMONIC, HEALTH_ORACLE_POLL_INTERVAL_MS, HEALTH_ORACLE_RPC_COOLDOWN_MS, HEALTH_ORACLE_RPC_FAILURE_THRESHOLD, HEALTH_ORACLE_STATE_PATH, INDEXER_OUTPUT_PATH, INDEXER_POLL_INTERVAL_MS, INDEXER_STATE_PATH, INSURANCE_POOL_ADDRESS, MODEL_REGISTRY_VERSION, NODE_HEALTH_BATCH_SIZE, NODE_HEALTH_FEED_PATH, NODE_HEALTH_MIN_INTERVAL_MS, ORACLE_MNEMONIC, ORACLE_RPC_COOLDOWN_MS, ORACLE_RPC_FAILURE_THRESHOLD, ORACLE_STATE_PATH, REQUEST_MANAGER_VERSION, REQUEST_MNEMONIC, STAKING_POOL_ADDRESS, TON_ENDPOINTS, TON_NETWORK_GLOBAL_ID, TON_SUBWALLET_NUMBER, TON_WALLET_VERSION.
