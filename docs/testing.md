# Тестирование и проверка

Быстрые проверки
- Сборка контрактов: `npm run build`
- Юнит/интеграционные тесты (Jest): `npm test`

Что покрыто сейчас (MVP)
- `tests/mvp.integration.test.ts` инициализирует sandbox‑блокчейн TON и проверяет базовую работоспособность окружения.
- Полный сценарий (регистрация/запрос/коммит/ревил/выплата) — намечен к расширению.

Рекомендации
- Добавляйте тесты по мере развития протокола: сериализация сообщений, валидация подписей, финализация и экономические инварианты.
- Тестируйте специфичные вещи локально в `@ton/sandbox` до проката на тестнет.

Отладка oracle‑ноды
- Запускайте с подробными логами (`pino` уже подключён), проверяйте балансы кошелька ноды и газовые лимиты.
- Убедитесь, что `AddNodeNotify` прошёл в `RequestManagerV2` (иначе проверка подписи в `Reveal` не пройдёт).


## Production regression tests
- InsurancePool receive funding and StakingPool receive funding are covered in tests/economics.integration.test.ts.
- Run `npm run build` before `npm test` to regenerate artifacts for StakingPool/InsurancePool.
