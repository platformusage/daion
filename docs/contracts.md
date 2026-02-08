# Контракты и интерфейсы

## ModelRegistry.tact
- `RegisterModel { modelHash: uint256, ipfsUri?: Cell, pricePerInference: coins, baselineHash: uint256 }` - добавляет модель.
- `AddModelEvent { modelId: uint32, owner: Address, modelHash: uint256 }` - событие для off-chain подписчиков.
- `getModelCount(): int` - количество зарегистрированных моделей.

## NodeRegistryV2.tact
- `RegisterNode { pubkey: uint256 }` - регистрирует oracle-ноду; требуется минимальный стейк.
- `AddNodeNotify { nodeAddr: Address, pubkey: uint256 }` - уведомляет RequestManagerV2.
- `SetGovernanceRegistry { registry: Address, enabled: uint8 }` - enables governance notifications to the DAO registry.
- `SetRequestManager { rm: Address }` - updates RequestManagerV2 link (owner/DAO only).
- `SlashNode { nodeAddr: Address, amount: coins, reason: uint32 }` - черновик штрафов.
- `getNodeCount(): int` - текущий размер реестра.

## RequestManagerV2.tact
- `SetNodeRegistry { registry: Address }` - updates NodeRegistryV2 link (owner/DAO only).
- `SetEconomicsManager { econ: Address }` - updates EconomicsManager link (owner/DAO only).
- `SetStakingPool { pool: Address }` - updates StakingPool link (owner/DAO only).
- `SetInsurancePool { pool: Address }` - updates InsurancePool link (owner/DAO only).
- Структуры `SLA`, `AIRequestSLA`, `Commit`, `Reveal`, `ChallengeMsg`.
- Ошибки: `ERR_MIN_FEE=5001`, `ERR_UNKNOWN_Q=5002`, `ERR_COMMIT_MISMATCH=5003`, `ERR_BAD_SIG=5004`, `ERR_NOT_REGISTRY=5005`.
- `storeCommit`, `storeReveal`, `loadAIRequestSLA` и другие autogen-функции лежат в `build/RequestManagerV2_RequestManagerV2.ts`.
- `aggMethod` поддерживает несколько стратегий: majority по количеству и взвешенный majority по весам нод; флаг `0x80` включает режим hash-only (результат не сохраняется on-chain).
- `minConfidence` теперь влияет на финализацию (порог в % от общего веса/количества ответов).

## EconomicsManager.tact
- Управляет токеномикой: распределение escrow, динамические комиссии, веса нод, параметрами стейкинга.
- Принимает `HealthOracleNotify` и ретранслирует `RpcHealthNotify` в RequestManagerV2.

## StakingPool.tact
- On-chain стейкинг с начислением наград и списанием при `SlashStake`.
- Геттеры: `getStake`, `getPoolState`, `getAccruals`.

## InsurancePool.tact
- Страховой фонд с лимитом выплат на эпоху.
- Команды: `FundInsurance`, `InsurancePayout`, `SetParams`.

## DaionRegistry.tact
- `SetGovernanceRegistry { registry: Address, enabled: uint8 }` - enables DAO notifications in NodeRegistryV2.
- `SetNodeRegistry { registry: Address }` - forwards NodeRegistry update to RequestManagerV2.
- `SetRequestManager { rm: Address }` - forwards RequestManager update to NodeRegistryV2.
- `SetEconomicsManager { econ: Address }` - forwards EconomicsManager update to RequestManagerV2.
- `SetStakingPool { pool: Address }` - forwards StakingPool update to RequestManagerV2.
- `SetInsurancePool { pool: Address }` - forwards InsurancePool update to RequestManagerV2.
- Governance‑реестр: ведёт миграции адресов, статистику и журнал событий.
- Поддерживает предложения и голосование (`CreateProposal`, `VoteProposal`, `ExecuteProposal`) и хранит параметры сети (`getConfig`).

## Серилизация и клиенты
- Все Tact-контракты генерируют TypeScript-helpers для pack/unpack сообщений.
- Oracle-ноды импортируют их из `build/<Contract>_<Contract>.ts` (см. `oracle/aiOracleService.ts`).
- При работе с CLI используйте `scripts/deploy.ts` и `README_RUN.md`, чтобы не ошибиться в форматах.
