# Деплой смарт-контрактов

## Подготовка
- Убедитесь, что `.env` заполнен (см. `docs/setup.md`).
- В кошельке достаточно TON для всех контрактов (включая EconomicsManager, StakingPool и InsurancePool).
- Вычислите init-адреса и добавьте их в `.env`, чтобы CLI мог взаимодействовать с ними сразу после деплоя.

## Как получить init-адрес
1. Откройте Node.js REPL или скрипт.
2. Импортируйте сборку, например:
   ```ts
   import { RequestManagerV2 } from './build/RequestManagerV2_RequestManagerV2';
   import { Address } from '@ton/core';
   const owner = Address.parse(process.env.REQUEST_MANAGER_OWNER_ADDRESS ?? process.env.OWNER_ADDRESS!);
   const modelRegistry = Address.parse(process.env.MODEL_REGISTRY_ADDRESS!);
   const nodeRegistry = Address.parse(process.env.NODE_REGISTRY_ADDRESS!);
   const contract = await RequestManagerV2.fromInit(owner, modelRegistry, nodeRegistry);
   console.log(contract.address.toString());
   ```
3. Вставьте адрес в `.env`.

## Команды деплоя
- `npm run deploy ModelRegistry`
- `npm run deploy NodeRegistryV2`
- `npm run deploy RequestManagerV2`
- `npm run deploy EconomicsManager`
- `npm run deploy StakingPool`
- `npm run deploy InsurancePool`
- `npm run deploy DaionRegistry`

Порядок важен: RequestManagerV2 требует адреса двух реестров, NodeRegistryV2 - адрес менеджера для `AddNodeNotify`, а EconomicsManager/StakingPool/InsurancePool нужно потом связать через `npm run wire`.
Note: to make DaionRegistry the owner/DAO for RequestManagerV2 and NodeRegistryV2, set `NODE_REGISTRY_OWNER_ADDRESS` and `REQUEST_MANAGER_OWNER_ADDRESS` (e.g. to `DAION_REGISTRY_ADDRESS`) before deploy.
If you deploy RequestManagerV2/NodeRegistryV2 with placeholder cross-links (for the circular dependency), run `npm run dao-wire` after setting the final addresses in `.env`.
After deploy, enable governance notifications with `npm run governance-setup`.

## После деплоя (wire)
- Укажите все адреса контрактов в `.env` и выполните `npm run wire`.
- Скрипт обновит ссылки между RequestManager, EconomicsManager, StakingPool и InsurancePool.

## После деплоя
- Проверьте адреса через Tonviewer/Tonscan.
- Обновите `registry.config.json`, если планируете `npm run bootstrap`.
- Сохраните новый state в `.env`, чтобы oracle и CLI использовали правильные адреса.

## Траблшутинг
- Если транзакция зависла - убедитесь, что `DEPLOY_VALUE_TON` достаточен и газ не закончился.
- В случае ошибки init перезапишите `.env` и повторите деплой; старые неиспользованные адреса можно игнорировать.
- Для тестнета используйте `TON_NETWORK_GLOBAL_ID=-239` и отдельные кошельки.
