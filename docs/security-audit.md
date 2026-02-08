# Security & Audit Checklist (current run)

- **Controls added**: circuit breaker (pauses user flows), replay guard on reveals (per-node nonce), escrow invariants check, configurable payout endpoints (treasury/insurance/staking pool).
- **Code checks run**: `npm run build`, `npm test`.
- **Recommended next runs**:
- `npm run build` before deployments to regenerate artifacts and ABI for analyzers.
- Static checks: `npm run analyze` (blueprint snapshot gas/size) plus lint/format if available.
- Fuzzing: `npm run fuzz` (runs Jest multiple times; set `FUZZ_RUNS`) and extend scenarios to randomize commits/reveals/challenges and payouts.
- Audit report: `npm run audit-report` (writes `reports/audit-report.md`).
- Formal review: external audit of contracts (RequestManagerV2, StakingPool, EconomicsManager, oracles) plus manual invariant review on slashing/escrow.
- **Manual checkpoints**: verify circuit breaker toggles all user entrypoints; confirm nonce uniqueness per node across requests; ensure insurance/staking destinations are set before production.
