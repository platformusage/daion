import 'dotenv/config';
import { createHash } from 'crypto';
import { Address, beginCell, toNano } from '@ton/core';
import { mnemonicToWalletKey } from '@ton/crypto';
import { TonClient, WalletContractV4, WalletContractV5R1, SendMode, internal } from '@ton/ton';
import { storeAIRequestSLA, type AIRequestSLA, type SLA } from '../build/RequestManagerV2_RequestManagerV2';

type WalletContract = WalletContractV4 | WalletContractV5R1;

async function main() {
    const prompt = getArg('--prompt');
    if (!prompt) {
        throw new Error('Usage: npm run request -- --prompt "your prompt" [--value 0.2 --model 1 --timeout 600 --agg-method 0 --agg-hash-only]');
    }

    const requestManagerAddress = requireEnv('REQUEST_MANAGER_ADDRESS');
    const endpoints = getTonEndpoints();
    const mnemonicSource = process.env.REQUEST_MNEMONIC ?? process.env.MNEMONIC;
    if (!mnemonicSource) {
        throw new Error('Set REQUEST_MNEMONIC or MNEMONIC in .env');
    }
    const walletMnemonic = mnemonicSource.split(' ').map((w) => w.trim()).filter(Boolean);

    const tonValue = parseFloat(getArg('--value') ?? '0.1');
    if (Number.isNaN(tonValue) || tonValue <= 0) {
        throw new Error('Invalid --value amount');
    }

    const queryIdArg = getArg('--query-id');
    const queryId = queryIdArg ? BigInt(queryIdArg) : BigInt(Date.now());
    const timeoutArg = getArg('--timeout') ?? '600';
    const timeoutSec = BigInt(timeoutArg);
    if (timeoutSec <= 0n) {
        throw new Error('Invalid --timeout: must be positive');
    }

    const modelId = BigInt(getArg('--model') ?? '1');
    const minResponses = BigInt(getArg('--min-responses') ?? '1');
    const minConfidence = BigInt(getArg('--min-confidence') ?? '50');
    const maxLatencySec = BigInt(getArg('--max-latency') ?? '120');
    let aggMethod = BigInt(getArg('--agg-method') ?? '0');
    const hashOnly = hasFlag('--agg-hash-only') || hasFlag('--hash-only');
    if (hashOnly) {
        aggMethod = aggMethod | 0x80n;
    }

    if (modelId <= 0n) {
        throw new Error('Invalid --model: must be positive');
    }
    if (minResponses <= 0n || minResponses > 255n) {
        throw new Error('Invalid --min-responses: must be between 1 and 255');
    }
    if (minConfidence > 100n) {
        throw new Error('Invalid --min-confidence: must be between 0 and 100');
    }
    if (maxLatencySec <= 0n) {
        throw new Error('Invalid --max-latency: must be positive');
    }
    if (aggMethod < 0n || aggMethod > 255n) {
        throw new Error('Invalid --agg-method: must be between 0 and 255');
    }

    const sla: SLA = {
        $$type: 'SLA',
        modelId,
        minResponses,
        minConfidence,
        maxLatencySec,
        aggMethod,
        fallbackModelIds: null,
    };

    const queryHash = bufferToBigInt(createHash('sha256').update(prompt, 'utf-8').digest());

    const keyPair = await mnemonicToWalletKey(walletMnemonic);
    const primaryWalletContract = createWalletContract(keyPair.publicKey, endpoints[0]);
    const requester = primaryWalletContract.address;

    const body = beginCell()
        .store(
            storeAIRequestSLA({
                $$type: 'AIRequestSLA',
                requester,
                queryId,
                queryHash,
                sla,
                timeoutSec,
            }),
        )
        .endCell();

    await sendWithEndpointFallback(endpoints, async (endpoint) => {
        const client = new TonClient({ endpoint, apiKey: process.env.TON_API_KEY?.trim() });
        const walletContract = createWalletContract(keyPair.publicKey, endpoint);
        const wallet = client.open(walletContract);
        const seqno = await wallet.getSeqno();
        await wallet.sendTransfer({
            seqno,
            secretKey: keyPair.secretKey,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            messages: [
                internal({
                    to: Address.parse(requestManagerAddress),
                    value: toNano(tonValue),
                    bounce: true,
                    body,
                }),
            ],
        });
    });

    console.log('AI request submitted');
    console.log('  prompt preview:', prompt.slice(0, 80));
    console.log('  queryId:', queryId.toString());
    console.log('  value TON:', tonValue);
}

function createWalletContract(publicKey: Buffer, endpoint?: string): WalletContract {
    const version = (process.env.TON_WALLET_VERSION ?? 'v5r1').toLowerCase();
    if (version === 'v4') {
        return WalletContractV4.create({ workchain: 0, publicKey });
    }
    if (version === 'v5r1') {
        const networkGlobalId = getNetworkGlobalId(endpoint);
        const subwallet = Number(process.env.TON_SUBWALLET_NUMBER ?? '0');
        return WalletContractV5R1.create({
            publicKey,
            walletId: {
                networkGlobalId,
                context: {
                    workchain: 0,
                    walletVersion: 'v5r1',
                    subwalletNumber: subwallet,
                },
            },
        });
    }
    throw new Error(`Unsupported TON_WALLET_VERSION "${version}"`);
}

function getNetworkGlobalId(endpointOverride?: string) {
    if (process.env.TON_NETWORK_GLOBAL_ID) {
        return Number(process.env.TON_NETWORK_GLOBAL_ID);
    }
    const endpoint = (endpointOverride ?? process.env.TON_ENDPOINT ?? '').toLowerCase();
    if (!endpoint) {
        throw new Error('Missing TON_ENDPOINT (required to infer TON_NETWORK_GLOBAL_ID)');
    }
    if (endpoint.includes('testnet') || endpoint.includes('sandbox')) {
        return -3;
    }
    return -239;
}

function getArg(name: string): string | undefined {
    const idx = process.argv.indexOf(name);
    if (idx === -1) {
        return undefined;
    }
    const value = process.argv[idx + 1];
    if (!value || value.startsWith('--')) {
        throw new Error(`Flag ${name} requires a value`);
    }
    return value;
}

function hasFlag(name: string): boolean {
    return process.argv.includes(name);
}

function bufferToBigInt(buf: Buffer): bigint {
    return BigInt('0x' + buf.toString('hex'));
}

function requireEnv(name: string): string {
    const value = process.env[name];
    if (!value || value.trim().length === 0) {
        throw new Error(`Missing required env var ${name}`);
    }
    return value.trim();
}

function getTonEndpoints(): string[] {
    const primary = process.env.TON_ENDPOINT?.trim();
    const fallbackRaw = process.env.TON_ENDPOINTS?.trim();
    const endpoints: string[] = [];
    if (primary) {
        endpoints.push(primary);
    }
    if (fallbackRaw) {
        for (const part of fallbackRaw.split(',')) {
            const endpoint = part.trim();
            if (endpoint.length > 0 && !endpoints.includes(endpoint)) {
                endpoints.push(endpoint);
            }
        }
    }
    if (endpoints.length === 0) {
        throw new Error('Missing TON_ENDPOINT or TON_ENDPOINTS in .env');
    }
    return endpoints;
}

async function sendWithEndpointFallback(
    endpoints: string[],
    sendFn: (endpoint: string) => Promise<void>,
) {
    let lastError: unknown = null;
    for (const endpoint of endpoints) {
        try {
            await sendFn(endpoint);
            return;
        } catch (err) {
            lastError = err;
            console.warn(`TON endpoint failed: ${endpoint}`);
        }
    }
    throw lastError ?? new Error('All TON endpoints failed');
}

void main().catch((err) => {
    console.error('Failed to send AI request', err);
    process.exit(1);
});
