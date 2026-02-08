# DAION — децентрализованная AI Oracle Network для TON

DAION (Decentralized AI Oracle Network) — экспериментальная сеть oracle-нод, которые доставляют AI-ответы в смарт-контракты TON. Проект объединяет commit/reveal-протокол, набор Tact-контрактов и off-chain oracle, способный общаться с LLM/AI API (например, OpenAI) и публиковать результат во внешний мир.

## Возможности

- **Набор смарт-контрактов**: ModelRegistry, NodeRegistryV2, RequestManagerV2 и DaionRegistry описывают владельцев моделей, участников oracle-сети и полный цикл заявок.
- **Commit/Reveal на TON**: oracle-узлы фиксируют `resultHash` в коммите, а затем раскрывают ответ вместе с подписями и nonce.
- **SLA для AI-запросов**: заказчик указывает модель, стоимость, минимальное количество ответов и таймауты; все параметры вшиты в `AIRequestSLA`.
- **Oracle-сервис**: код из каталога `oracle/` умеет слушать события RequestManagerV2, отправлять запрос в LLM, формировать коммит и подписывать ревил.
- **CLI и тесты**: в `package.json` собраны команды для деплоя, добавления моделей/нод и e2e-тестов (см. `README_RUN.md` и папку `tests/`).
- **Агрегация и арбитраж**: `RequestManagerV2` ждёт минимум `minResponses`, проверяет долю `minConfidence` и автоматически разрешает `ChallengeMsg`, слэшит лже-нод и возвращает бонды.

## Архитектура

- **ModelRegistry.tact** — хранит метаданные моделей: хеши, ссылку на вес, стоимость, базовую конфигурацию.
- **NodeRegistryV2.tact** — ведёт учёт oracle-нод и уведомляет менеджер запросов о появлении новых участников.
- **RequestManagerV2.tact** - принимает `AIRequestSLA`, контролирует коммиты/ревилы и распределяет депозиты (62% ноде, 18% казначейству, 8% на сжигание, 8% на ребейт, 4% в страховой фонд; остаток за счёт округлений уходит в казну).
- **DaionRegistry.tact** - governance registry: migrations, proposals/voting, DAO notifications.
- **oracle/** — набор TypeScript-сервисов, которые общаются с RequestManagerV2 и внешними API, рассчитывают `commitHash`, `resultHash` и публикуют транзакции.

Диаграммы и подробности описаны в `docs/overview.md`, `docs/architecture.md` и `docs/flows.md`.

## Быстрый старт

1. **Зависимости**: Node.js 18+, npm/pnpm/yarn, доступ к RPC TON (например, toncenter).
2. **Установка**: `npm install`.
3. **Сборка контрактов**: `npm run build` (генерирует артефакты в `build/`).
4. **Настройка `.env`**: заполните ключи кошельков, RPC, адреса контрактов и параметры oracle (см. `docs/setup.md`). Новые переменные: `ORACLE_RPC_FAILURE_THRESHOLD`, `ORACLE_RPC_COOLDOWN_MS`, `ORACLE_STATE_PATH`.
5. **Деплой**: `npm run deploy <Contract>` (подробности — `docs/deploy.md`).
6. **Регистрация участников**: `npm run add-model`, `npm run add-node` или `npm run bootstrap` для чтения `registry.config.json`.
7. **Oracle**: запустите `npm run oracle`, чтобы off-chain сервис начал выбирать заявки и отправлять commit/reveal.

## CLI и сценарии

- `npm run request -- --prompt "..." --model ... --value ...` — инициировать AI-запрос в RequestManagerV2.
- `npm run add-model`, `npm run add-node` — добавить модель и oracle-ноду.
- `npm run bootstrap` — взять конфигурацию из `registry.config.json` и применить к сети.
- `npm run oracle` — запустить воркер, отслеживающий заявки и записывающий commit/reveal.
- `npm run health-oracle` — health-oracle для RPC/нагрузки сети.
- `npm run wire` — связать контракты после деплоя.
- `npm run dao-wire` - update DaionRegistry links to RequestManagerV2/NodeRegistryV2.
- `npm run dao-wire -- --skip-registries --skip-links` - update RequestManager economics via DAO.
- `npm run governance-setup` - enable governance notifications (SetGovernanceRegistry).
- `npm run indexer` — off-chain индексатор логов DaionRegistry.
- `npm run audit-report` — собрать отчёт build/test/analyze в `reports/audit-report.md`.
- `npm run test` — e2e-набор, эмулирующий commit/reveal в песочнице.

## Мониторинг и отладка

- Следите за адресами `REQUEST_MANAGER_ADDRESS`, `NODE_REGISTRY_ADDRESS` и другими через Tonviewer/Tonscan.
- Oracle логирует `queryId`, статусы commit/reveal и ошибки RPC (см. `npm run oracle`); сохраняет `lastTx` и обработанные `queryId` в файл `ORACLE_STATE_PATH` для защиты от повторов после перезапуска.
- Встроенный circuit breaker: при достижении `ORACLE_RPC_FAILURE_THRESHOLD` подряд oracle уходит в паузу на `ORACLE_RPC_COOLDOWN_MS`.
- Убедитесь, что RPC-узел из `.env` поддерживает необходимую пропускную способность; при 5xx oracle повторяет запросы, а при постоянных ошибках — ставит опрос на паузу.

## Документация

- `docs/overview.md` — обзор и ключевые участники.
- `docs/architecture.md` — разбор контрактов, форматов сообщений и распределения выплат.
- `docs/flows.md` — пошаговый сценарий «модель → заявка → ответ».
- `docs/contracts.md` — подробный reference по Tact-интерфейсам.
- `docs/setup.md`, `docs/deploy.md`, `docs/oracle-node.md` — окружение, деплой и запуск oracle-ноды.
- `docs/operations.md` — production runbook, мониторинг и реакции на инциденты.
- `docs/readiness-checklist.md` — чек‑лист readiness для non‑MVP запуска.
- `docs/faq.md` — ответы на типовые вопросы.
- `README_RUN.md` — шпаргалка по CLI-командам.

## Статус

Проект содержит прод-уровневые компоненты (EconomicsManager, StakingPool, InsurancePool, health-oracle, индексатор) и расширенную токеномику, однако **внешний аудит и эксплуатационные процедуры остаются обязательными** перед mainnet-развёртыванием.

Обратная связь и PR приветствуются: поправьте тексты, добавьте тесты или улучшите oracle-воркер.
