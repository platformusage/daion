## AI Oracle Node

The `oracle/` folder contains a TypeScript service that watches `RequestManagerV2`, runs an off-chain AI inference, and submits Commit/Reveal transactions back to the contract.

### 1. Configure environment

Create a `.env` file in the project root:

```
TON_ENDPOINT=https://testnet.toncenter.com/api/v2/jsonRPC
TON_API_KEY=your-ton-api-key
REQUEST_MANAGER_ADDRESS=EQ***********************
ORACLE_MNEMONIC=word1 word2 ... word24
OPENAI_API_KEY=sk-************
OPENAI_MODEL=gpt-4o-mini
ORACLE_POLL_INTERVAL_MS=4000
ORACLE_REVEAL_DELAY_MS=2000
ORACLE_COMMIT_VALUE=0.05
ORACLE_REVEAL_VALUE=0.05
```

- `ORACLE_MNEMONIC` must correspond to a wallet that has been registered as a node via `NodeRegistryV2`.
- `REQUEST_MANAGER_ADDRESS` is the on-chain `RequestManagerV2` contract address.

### 2. Run the node

```
npm run oracle
```

### Р”РµРїР»РѕР№ СЃРјР°СЂС‚-РєРѕРЅС‚СЂР°РєС‚РѕРІ

```
MNEMONIC="word1 ... word24" \
OWNER_ADDRESS=UQ... \
MODEL_DAO_ADDRESS=UQ... \
MODEL_REGISTRY_ADDRESS=... \
NODE_REGISTRY_ADDRESS=... \
NODE_REQUEST_MANAGER_ADDRESS=... \
TON_ENDPOINT=https://testnet.toncenter.com/api/v2/jsonRPC \
npm run deploy RequestManagerV2
```

Р”РѕСЃС‚СѓРїРЅС‹Рµ С†РµР»Рё: `DaionRegistry`, `ModelRegistry`, `NodeRegistryV2`, `RequestManagerV2`. РџРµСЂРµРґ Р·Р°РїСѓСЃРєРѕРј СѓРєР°Р¶РёС‚Рµ РЅСѓР¶РЅС‹Рµ РїРµСЂРµРјРµРЅРЅС‹Рµ РѕРєСЂСѓР¶РµРЅРёСЏ (РґР»СЏ NodeRegistry вЂ” `NODE_MIN_STAKE_TON`, РґР»СЏ РѕСЃС‚Р°Р»СЊРЅС‹С… вЂ” Р°РґСЂРµСЃР° СЃРІСЏР·РµР№). РЎРєСЂРёРїС‚ СЃР°Рј СЃС„РѕСЂРјРёСЂСѓРµС‚ init Рё РѕС‚РїСЂР°РІРёС‚ deploy-С‚СЂР°РЅР·Р°РєС†РёСЋ СЃ РІР°С€РµРіРѕ РєРѕС€РµР»СЊРєР° РїРѕ seed `MNEMONIC`.
Note: to make DaionRegistry the owner/DAO for NodeRegistryV2 and RequestManagerV2, set `NODE_REGISTRY_OWNER_ADDRESS` and `REQUEST_MANAGER_OWNER_ADDRESS` (e.g. to `DAION_REGISTRY_ADDRESS`) before deploy.

The service will:

1. Poll the RequestManager for new `AIRequestSLA` events.
2. Call the configured OpenAI model to produce an answer.
3. Hash the result, send a Commit transaction, wait, then send the signed Reveal.

## Managing models and nodes

Register a model:

```
REQUEST_MNEMONIC="word1 ... word24" \
npm run add-model -- --ipfs ipfs://QmExample --price 0.1 --value 0.2 --model-hash 0xabc... --baseline-hash 0xdef...
```

Register a node (stakes TON and broadcasts the pubkey):

```
REQUEST_MNEMONIC="word1 ... word24" \
npm run add-node -- --pubkey 0x0123abcd... --stake 1
```

Both commands reuse `REQUEST_MNEMONIC` (fallback to `MNEMONIC`) to sign the registration transaction.

## Sending a request from a wallet

```
REQUEST_MNEMONIC="word1 ... word24" \
REQUEST_MANAGER_ADDRESS=EQ... \
npm run request -- --prompt "Summarize the latest DAION proposal" --value 0.2 --model 1
```

- If `REQUEST_MNEMONIC` is not set the script falls back to `MNEMONIC`.
- `--prompt` (required) is the text hashed into `queryHash`.
- Optional flags: `--value` (TON value, default `0.1`), `--model` (SLA model id), `--timeout`, `--min-responses`, `--min-confidence`, `--max-latency`, `--agg-method`, `--query-id`.
- The script encodes `AIRequestSLA`, pays the specified TON amount, and prints the generated `queryId`. Watch the RequestManager address in Tonviewer to see the transaction arrive.

## Monitoring the oracle

- `npm run oracle` tails the oracle service. Each new request logs `processing new request`, followed by `commit sent` / `reveal sent`.
- If `polling failed` appears with toncenter `503/520` errors, the node automatically retries; switch `TON_ENDPOINT` if the RPC is unstable.
- Track on-chain activity via Tonviewer/Tonscan for `REQUEST_MANAGER_ADDRESS`, `NODE_REGISTRY_ADDRESS`, and the oracle wallet to confirm commits, reveals, and payouts.
\n## Bulk registry bootstrap\n\n1. Edit \
egistry.config.json\ with the models/nodes you want to onboard.\n2. Run \
pm run bootstrap\ (uses the same wallet mnemonic as other CLI commands).\n3. The script sequentially registers all models first, then nodes; watch the console for hashes/aliases.\n\n

## Production wiring
- Wire contracts after deploy: `npm run wire`
- DAO wiring (DaionRegistry -> RM/NR links): `npm run dao-wire`
- DAO wiring (RequestManager economics): `npm run dao-wire -- --skip-registries --skip-links`
- Enable governance notifications: `npm run governance-setup`
- Health oracle: `npm run health-oracle`
- Indexer: `npm run indexer`
- Audit report: `npm run audit-report`
