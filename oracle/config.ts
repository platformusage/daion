import dotenv from 'dotenv';

dotenv.config();

export type OracleConfig = {
    tonEndpoint: string;
    tonApiKey?: string;
    requestManagerAddress: string;
    walletMnemonic: string[];
    pollIntervalMs: number;
    revealDelayMs: number;
    rpcFailureThreshold: number;
    rpcCooldownMs: number;
    statePath: string;
    commitTonValue: string;
    revealTonValue: string;
    openAIApiKey: string;
    openAIModel: string;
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

export function loadConfig(): OracleConfig {
    const tonEndpoint = requireEnv('TON_ENDPOINT');
    const requestManagerAddress = requireEnv('REQUEST_MANAGER_ADDRESS');
    const mnemonicStr = requireEnv('ORACLE_MNEMONIC');
    const walletMnemonic = mnemonicStr.split(' ').map((word) => word.trim()).filter(Boolean);
    
    // Validate mnemonic length (typically 12 or 24 words)
    if (walletMnemonic.length < 12 || walletMnemonic.length > 24) {
        throw new Error(`Invalid mnemonic length: expected 12-24 words, got ${walletMnemonic.length}`);
    }
    
    const openAIApiKey = requireEnv('OPENAI_API_KEY');
    
    const pollIntervalMs = Number(process.env.ORACLE_POLL_INTERVAL_MS ?? '4000');
    const revealDelayMs = Number(process.env.ORACLE_REVEAL_DELAY_MS ?? '2000');
    const rpcFailureThreshold = Number(process.env.ORACLE_RPC_FAILURE_THRESHOLD ?? '5');
    const rpcCooldownMs = Number(process.env.ORACLE_RPC_COOLDOWN_MS ?? '30000');
    const statePath = (process.env.ORACLE_STATE_PATH ?? './oracle-state.json').trim();
    const alertWebhookUrl = process.env.ALERT_WEBHOOK_URL?.trim();
    const alertCooldownMs = Number(process.env.ALERT_COOLDOWN_MS ?? '60000');
    
    if (pollIntervalMs <= 0 || !Number.isFinite(pollIntervalMs)) {
        throw new Error(`Invalid ORACLE_POLL_INTERVAL_MS: ${process.env.ORACLE_POLL_INTERVAL_MS}`);
    }
    if (revealDelayMs < 0 || !Number.isFinite(revealDelayMs)) {
        throw new Error(`Invalid ORACLE_REVEAL_DELAY_MS: ${process.env.ORACLE_REVEAL_DELAY_MS}`);
    }
    if (rpcFailureThreshold <= 0 || !Number.isFinite(rpcFailureThreshold)) {
        throw new Error(`Invalid ORACLE_RPC_FAILURE_THRESHOLD: ${process.env.ORACLE_RPC_FAILURE_THRESHOLD}`);
    }
    if (rpcCooldownMs <= 0 || !Number.isFinite(rpcCooldownMs)) {
        throw new Error(`Invalid ORACLE_RPC_COOLDOWN_MS: ${process.env.ORACLE_RPC_COOLDOWN_MS}`);
    }
    if (statePath.length === 0) {
        throw new Error('Invalid ORACLE_STATE_PATH');
    }
    if (!Number.isFinite(alertCooldownMs) || alertCooldownMs < 0) {
        throw new Error(`Invalid ALERT_COOLDOWN_MS: ${process.env.ALERT_COOLDOWN_MS}`);
    }

    return {
        tonEndpoint,
        tonApiKey: process.env.TON_API_KEY?.trim(),
        requestManagerAddress,
        walletMnemonic,
        pollIntervalMs,
        revealDelayMs,
        rpcFailureThreshold,
        rpcCooldownMs,
        statePath,
        commitTonValue: process.env.ORACLE_COMMIT_VALUE ?? '0.05',
        revealTonValue: process.env.ORACLE_REVEAL_VALUE ?? '0.05',
        openAIApiKey,
        openAIModel: process.env.OPENAI_MODEL ?? 'gpt-4o-mini',
        alertWebhookUrl,
        alertCooldownMs,
    };
}
