# Настройка окружения

## Требования
- Node.js 18+ и npm/pnpm/yarn.
- Доступ к RPC-ноде TON (toncenter, tonhub или собственная нода).
- Кошелёк с балансом для деплоя контрактов и оплаты gas.

## Установка
1. Склонируйте репозиторий и выполните `npm install`.
2. Соберите Tact-контракты: `npm run build` (исходники попадут в `build/`).

## Переменные `.env`
- `MNEMONIC` - сид для аккаунта, который деплоит контракты.
- `OWNER_ADDRESS` - адрес владельца/казначейства.
- `MODEL_DAO_ADDRESS` - адрес DAO, управляющего ModelRegistry.
- `TON_ENDPOINT`, `TON_API_KEY` - RPC и, при необходимости, ключ авторизации.
- `TON_WALLET_VERSION` - `v4` или `v5r1`.
- `TON_NETWORK_GLOBAL_ID` - `-3` для mainnet, `-239` для testnet.
- `TON_SUBWALLET_NUMBER` - номер сабкошелька (обычно `0`).
- `DEPLOY_VALUE_TON` - сколько TON отправлять при деплое (например, `0.5`).
- `MODEL_REGISTRY_ADDRESS`, `NODE_REGISTRY_ADDRESS`, `REQUEST_MANAGER_ADDRESS`, `NODE_REQUEST_MANAGER_ADDRESS` - адреса контрактов после деплоя.
- `ECONOMICS_MANAGER_ADDRESS`, `STAKING_POOL_ADDRESS`, `INSURANCE_POOL_ADDRESS`, `DAION_REGISTRY_ADDRESS` - адреса новых контрактов для продакшн-экономики.
- `REQUEST_MANAGER_VERSION`, `MODEL_REGISTRY_VERSION` - версии для DaionRegistry (по умолчанию 1).
- `HEALTH_ORACLE_ADDRESS` - адрес кошелька health-oracle для on-chain контроля RPC.

## Переменные oracle-узла
- `ORACLE_MNEMONIC` - ключ ноды (должен быть зарегистрирован в NodeRegistryV2).
- `OPENAI_API_KEY`, `OPENAI_MODEL` - параметры выбранной LLM.
- `ORACLE_POLL_INTERVAL_MS` - период опроса RequestManagerV2.
- `ORACLE_REVEAL_DELAY_MS` - задержка перед публикацией `Reveal`.
- `ORACLE_COMMIT_VALUE`, `ORACLE_REVEAL_VALUE` - сумма TON для каждой транзакции.
- `ORACLE_RPC_FAILURE_THRESHOLD`, `ORACLE_RPC_COOLDOWN_MS` - порог подряд ошибок RPC и пауза circuit breaker.
- `ORACLE_STATE_PATH` - путь к файлу, где oracle хранит `lastTx` и уже обработанные `queryId` (защита от повторов при рестарте).

## Переменные health-oracle
- `HEALTH_ORACLE_MNEMONIC` - ключ кошелька health-oracle.
- `HEALTH_ORACLE_POLL_INTERVAL_MS`, `HEALTH_ORACLE_RPC_FAILURE_THRESHOLD`, `HEALTH_ORACLE_RPC_COOLDOWN_MS` - настройки опроса и circuit breaker.
- `HEALTH_ORACLE_MAX_LATENCY_MS` - порог latency, после которого RPC считается unhealthy.
- `HEALTH_ORACLE_MAX_PRIORITY_MULT_BPS`, `HEALTH_ORACLE_MIN_PRIORITY_MULT_BPS` - диапазон коэффициента приоритета.
- `HEALTH_ORACLE_STATE_PATH` - файл состояния health-oracle.
- `NODE_HEALTH_FEED_PATH` - JSON-файл с состоянием узлов (опционально).

## Переменные indexer
- `INDEXER_OUTPUT_PATH` - путь к JSONL-файлу с логами DaionRegistry.
- `INDEXER_STATE_PATH` - файл состояния индексации.
- `INDEXER_POLL_INTERVAL_MS` - частота опроса on-chain логов.

## Alerting
- `ALERT_WEBHOOK_URL` - опциональный webhook для аварийных событий.
- `ALERT_COOLDOWN_MS` - защита от спама алертов.

## Практические советы
- Не коммитьте `.env`; держите его только локально.
- Регулярно проверяйте, что RPC-endpoint стабилен и не выбрасывает 5xx.
- Для разных окружений (dev/testnet/mainnet) используйте отдельные `.env.*` файлы и переключайтесь через `cross-env` либо PowerShell-профиль.
