# Архитектура

## Контракты

- `ModelRegistry.tact` — перечень моделей и их параметров (`RegisterModel`, `AddModelEvent`, `getModelCount`).
- `NodeRegistryV2.tact` — реестр oracle-нод с pubkey и адресом; рассылает `AddNodeNotify` и принимает `SlashNode`.
- `RequestManagerV2.tact` — основной цикл SLA: `AIRequestSLA`, `Commit`, `Reveal`, `ChallengeMsg`, `ResolveChallenge`, распределение депозита и хранение результатов.
- `DaionRegistry.tact` — вспомогательный контракт для статистики (используется минимально).
- `EconomicsManager.tact` — центр токеномики и динамических комиссий; шлёт `RpcHealthNotify`.
- `StakingPool.tact` — on-chain стейкинг и начисление наград.
- `InsurancePool.tact` — страховой фонд с лимитом выплат.
- `oracle/` — TypeScript-воркер, который вызывает провайдера ИИ, собирает `commitHash`/`resultHash` и отправляет транзакции.
- `oracle/healthOracle.ts` — health-oracle для мониторинга RPC и сетевой нагрузки.
- `scripts/indexer.ts` — простой off-chain индексатор событий DaionRegistry.

## Сообщения RequestManagerV2

- `AIRequestSLA { requester, queryId, queryHash, sla { modelId, minResponses, minConfidence, maxLatencySec, aggMethod }, timeoutSec }`
- `Commit { queryId, nodeAddr, commitHash }`
- `Reveal { bundle: SignedBundle, queryId, nodeAddr, resultHash, result, nonce, ts }`
- `ChallengeMsg { queryId, challenger, targetNode, evidenceHash, bond }`
- `ResolveChallenge { queryId, success }`

## Цикл commit/reveal и агрегация

1. Узел вычисляет `resultHash = sha256(output)` и `commitHash = sha256(resultHash || nonce)`.
2. В `Commit` публикуется `commitHash`; в `Reveal` — результат, nonce, штамп времени и подпись `bundle`.
3. Контракт сверяет `commitHash`, дедлайн `timeoutSec`, подпись ноды и принадлежность к реестру.
4. Каждое `Reveal` складывается в список; как только количество ответов достигает `minResponses`, запускается агрегация.
5. `aggMethod = 0` — правило большинства: выбирается результат, который набрал не меньше `minResponses` и прошёл порог `minConfidence` (проценты). Любые другие `aggMethod` трактуются как «взять первый валидный ответ».
6. После выбора агрегированного результата вызывается `finalizeIfReady`, который распределяет депозит и отправляет `ResultReady` заказчику.

## Выплаты

- Провайдеры получают `providersPct` (по умолчанию 62%) пропорционально участвующим ревилам.
- `treasuryPct` (18%) уходит владельцу/казначейству.
- `burnPct` (8%) сжигается, `rebatePct` (8%) возвращается заказчику вместе с `ResultReady`, `insurancePct` (4%) идёт в страховой фонд; остаток от округлений уходит в казну.
- Значения долей вшиты в код, но при необходимости их можно поменять и пересобрать контракт (`UpdateDistributionParams`).

## Challenge и Slash

- Любой адрес может открыть `ChallengeMsg`, приложив бонд и указав ноду-таргет.
- Контракт проверяет, что указанная нода действительно публиковала `Reveal` по `queryId`, и переводит заявку в статус `CHALLENGED`.
- Как только появляется достаточное количество ответов для агрегации, `autoResolveChallenge` сравнивает итоговый хеш со значением целевой ноды. При несовпадении она автоматически шлётся в `SlashNode`, а бонд возвращается челленджеру.
- Если итог совпадает, бонд уходит казначейству, а заявка возвращается в статус `REVEALED`/`FINALIZED`.
- Владелец (`owner`) всё ещё может принудительно вызвать `ResolveChallenge`, но теперь это запасной случай: базовый арбитраж работает без ручного вмешательства.

## Ограничения и допущения

- Правило большинства не учитывает доверенные веса и предполагает честность большинства (`minConfidence`). Для продакшена понадобится более богатая экономическая модель.
- Oracle-ноды всё ещё используют один off-chain источник (например, OpenAI) и не калибруются между собой.
- Система не реализует расширенные штрафы/арбуз-фонды; `SlashNode` только сигнализирует `NodeRegistryV2`.
- Интеграционные тесты покрывают happy-path (commit/reveal, challenge, выплату), но не проверяют DOS и крайние тайминги.
