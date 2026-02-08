# Operations Runbook (Production)

## Pre-deploy checklist
- Run `npm run build`, `npm test`, `npm run analyze` (snapshot gas/size).
- Generate and review `reports/audit-report.md`.
- Verify `.env` has correct contract addresses and wallet settings.
- Precompute init addresses for all contracts and record them.

## Deployment order
1. Deploy ModelRegistry, NodeRegistryV2, RequestManagerV2.
2. Deploy EconomicsManager, StakingPool, InsurancePool.
3. Deploy DaionRegistry.
4. Run `npm run wire` to connect addresses.

## Monitoring
- Run `npm run oracle` and `npm run health-oracle` under a supervisor (systemd/PM2).
- Use `npm run indexer` to capture DaionRegistry events to `reports/indexer.jsonl`.
- Configure `ALERT_WEBHOOK_URL` for circuit breaker and RPC degradation alerts.

## Key management
- Never store mnemonics in source control.
- Use separate wallets for owner/admin, oracle nodes, and health-oracle.
- Rotate keys by updating on-chain owner addresses and environment variables.

## Incident response
- If RPC is unstable, health-oracle will toggle RequestManager's RPC health via EconomicsManager.
- Use `SetCircuitBreaker` only in emergency cases to pause new requests.
- Restore service by validating RPC health and re-enabling circuit breaker.

## Upgrades
- Deploy new contract versions to new addresses.
- Use DaionRegistry `SetRegistries` to publish migration entries.
- Update `.env` and restart off-chain services.
