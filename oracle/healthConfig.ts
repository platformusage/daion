import dotenv from 'dotenv';

dotenv.config();

export type HealthOracleConfig = {
    tonEndpoint: string;
    tonApiKey?: string;
    economicsManagerAddress: string;
    nodeRegistryAddress?: string;
    walletMnemonic: string[];
    pollIntervalMs: number;
    rpcFailureThreshold: number;
    rpcCooldownMs: number;
    statePath: string;
    maxLatencyMs: number;
    maxPriorityMultiplierBps: number;
    minPriorityMultiplierBps: number;
    nodeFeedPath?: string;
    nodeBatchSize: number;
    nodeMinIntervalMs: number;
    alertWebhookUrl?: string;
    alertCooldownMs: number;
};

function requireEnv(name: string): string {
    const value = process.env[name];
    if (!value || value.trim().length === 0) {
        throw new Error(`Missing required env var ${name}`);
    }
    return value.trim();
}

function parseNumber(name: string, fallback: number): number {
    const raw = process.env[name];
    if (!raw || raw.trim().length === 0) {
        return fallback;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
        throw new Error(`Invalid ${name}: ${raw}`);
    }
    return parsed;
}

export function loadHealthConfig(): HealthOracleConfig {
    const tonEndpoint = requireEnv('TON_ENDPOINT');
    const economicsManagerAddress = requireEnv('ECONOMICS_MANAGER_ADDRESS');
    const mnemonicStr = requireEnv('HEALTH_ORACLE_MNEMONIC');
    const walletMnemonic = mnemonicStr.split(' ').map((word) => word.trim()).filter(Boolean);
    if (walletMnemonic.length < 12 || walletMnemonic.length > 24) {
        throw new Error(`Invalid mnemonic length: expected 12-24 words, got ${walletMnemonic.length}`);
    }

    const pollIntervalMs = parseNumber('HEALTH_ORACLE_POLL_INTERVAL_MS', 10000);
    const rpcFailureThreshold = parseNumber('HEALTH_ORACLE_RPC_FAILURE_THRESHOLD', 3);
    const rpcCooldownMs = parseNumber('HEALTH_ORACLE_RPC_COOLDOWN_MS', 30000);
    const statePath = (process.env.HEALTH_ORACLE_STATE_PATH ?? './health-oracle-state.json').trim();
    const maxLatencyMs = parseNumber('HEALTH_ORACLE_MAX_LATENCY_MS', 2000);
    const maxPriorityMultiplierBps = parseNumber('HEALTH_ORACLE_MAX_PRIORITY_MULT_BPS', 15000);
    const minPriorityMultiplierBps = parseNumber('HEALTH_ORACLE_MIN_PRIORITY_MULT_BPS', 10000);
    const nodeBatchSize = parseNumber('NODE_HEALTH_BATCH_SIZE', 25);
    const nodeMinIntervalMs = parseNumber('NODE_HEALTH_MIN_INTERVAL_MS', 60000);
    const alertWebhookUrl = process.env.ALERT_WEBHOOK_URL?.trim();
    const alertCooldownMs = parseNumber('ALERT_COOLDOWN_MS', 60000);

    if (pollIntervalMs <= 0) {
        throw new Error('HEALTH_ORACLE_POLL_INTERVAL_MS must be > 0');
    }
    if (rpcFailureThreshold <= 0) {
        throw new Error('HEALTH_ORACLE_RPC_FAILURE_THRESHOLD must be > 0');
    }
    if (rpcCooldownMs <= 0) {
        throw new Error('HEALTH_ORACLE_RPC_COOLDOWN_MS must be > 0');
    }
    if (statePath.length === 0) {
        throw new Error('HEALTH_ORACLE_STATE_PATH is empty');
    }
    if (maxLatencyMs <= 0) {
        throw new Error('HEALTH_ORACLE_MAX_LATENCY_MS must be > 0');
    }
    if (maxPriorityMultiplierBps < 10000) {
        throw new Error('HEALTH_ORACLE_MAX_PRIORITY_MULT_BPS must be >= 10000');
    }
    if (minPriorityMultiplierBps < 10000 || minPriorityMultiplierBps > maxPriorityMultiplierBps) {
        throw new Error('HEALTH_ORACLE_MIN_PRIORITY_MULT_BPS must be within [10000, max]');
    }
    if (nodeBatchSize <= 0) {
        throw new Error('NODE_HEALTH_BATCH_SIZE must be > 0');
    }
    if (nodeMinIntervalMs < 0) {
        throw new Error('NODE_HEALTH_MIN_INTERVAL_MS must be >= 0');
    }
    if (alertCooldownMs < 0) {
        throw new Error('ALERT_COOLDOWN_MS must be >= 0');
    }

    return {
        tonEndpoint,
        tonApiKey: process.env.TON_API_KEY?.trim(),
        economicsManagerAddress,
        nodeRegistryAddress: process.env.NODE_REGISTRY_ADDRESS?.trim(),
        walletMnemonic,
        pollIntervalMs,
        rpcFailureThreshold,
        rpcCooldownMs,
        statePath,
        maxLatencyMs,
        maxPriorityMultiplierBps,
        minPriorityMultiplierBps,
        nodeFeedPath: process.env.NODE_HEALTH_FEED_PATH?.trim(),
        nodeBatchSize,
        nodeMinIntervalMs,
        alertWebhookUrl,
        alertCooldownMs,
    };
}
