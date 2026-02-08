# План аудита DAION (контракты + oracle)

## Контракты
- Моделировать инварианты: сумма выплат = escrow (с учётом бонда и burn), финализация без повторов, запрет негативных балансов/делений на 0, проверка дедлайнов и minResponses.
- Формальная проверка: запустить tact/fift static analyzer, проверить gas usage worst-case, fuzz входов `Reveal/Challenge/TriggerFallback`.
- Крипто: валидировать подписи `SignedBundle`, commit/reveal связывание `commitHash`, проверка pubkey из NodeRegistry.
- Экономика: корректность процентов (providers/treasury/burn/rebate/insurance), пределы dynamic fee, капы APY/maxInflation, лимит на `MAX_NODES`.
- Безопасность вызовов: доступ только owner/requestManager к административным методам, обработка сторонних сообщений (receive), защита от повторной финализации/дублирующих запросов.

## Oracle (off-chain)
- Надёжность: circuit breaker по RPC, устойчивость к повторам (persist `lastTx`/`processed`), контроль таймаутов seqno.
- Крипто: подпись `SignedBundle` строго по тем полям, привязка к `queryId/nodeAddr/resultHash/nonce/ts`.
- Хранение секретов: защита `ORACLE_MNEMONIC`, `OPENAI_API_KEY`; запрет логирования приватных ключей.
- Конфигурация: валидация всех env, ограничение моделей/endpoint, лимиты на размер ответа и retries.
- Наблюдаемость: структурные логи (pino), алерты на открытый circuit breaker/частые ошибки RPC.

## Тесты/проверки
- Интеграционные: e2e commit/reveal, challenge/slash, проверка распределения escrow, повторные вызовы.
- Нагрузочные: массовые `Commit`/`Reveal` до `MAX_NODES`, оценка gas/fees.
- Статический анализ TS: `npm run lint` (добавить при необходимости), typecheck.
- Периметр: скан зависимостей (npm audit), проверка версий tact/toolchain.

## Production add-ons
- Health-oracle service for RPC health + optional node health feed.
- Indexer for DaionRegistry events (scripts/indexer.ts).
- Automated audit report script (scripts/audit-report.ts).
