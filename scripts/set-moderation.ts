import 'dotenv/config';
import { Address, beginCell, toNano } from '@ton/core';
import { TonClient, WalletContractV4, WalletContractV5R1, SendMode, internal, type OpenedContract } from '@ton/ton';
import { mnemonicToWalletKey } from '@ton/crypto';
import { storeSetModerationConfig } from '../build/DaionRegistry_DaionRegistry';

type WalletContract = WalletContractV4 | WalletContractV5R1;

type ModerationContext = {
    client: TonClient;
    wallet: OpenedContract<WalletContract>;
    secretKey: Buffer;
};

async function main() {
    const healthOracleArg = getArg('--health-oracle');
    const maxSlashPct = getNumberArg('--max-slash', 5000);
    const maxReputationChange = getNumberArg('--max-reputation', 1000);
    const heartbeatGraceSec = getNumberArg('--heartbeat', 900);

    const healthOracle =
        healthOracleArg ?? process.env.HEALTH_ORACLE_ADDRESS?.trim();
    if (!healthOracle) {
        throw new Error('Provide --health-oracle or set HEALTH_ORACLE_ADDRESS');
    }

    const daionRegistry = requireEnv('DAION_REGISTRY_ADDRESS');
    const ctx = await createContext();

    const body = beginCell()
        .store(
            storeSetModerationConfig({
                $$type: 'SetModerationConfig',
                maxSlashPct: BigInt(maxSlashPct),
                maxReputationChange: BigInt(maxReputationChange),
                heartbeatGraceSec: BigInt(heartbeatGraceSec),
                healthOracle: Address.parse(healthOracle),
            }),
        )
        .endCell();

    await send(ctx, Address.parse(daionRegistry), body);
    console.log('Moderation config update sent');
    console.log('  target:', daionRegistry);
    console.log('  healthOracle:', Address.parse(healthOracle).toString());
    console.log('  maxSlashPct:', maxSlashPct);
    console.log('  maxReputationChange:', maxReputationChange);
    console.log('  heartbeatGraceSec:', heartbeatGraceSec);
}

async function createContext(): Promise<ModerationContext> {
    const mnemonicSource = process.env.REQUEST_MNEMONIC ?? process.env.MNEMONIC;
    if (!mnemonicSource) {
        throw new Error('Set REQUEST_MNEMONIC or MNEMONIC in .env');
    }
    const mnemonic = mnemonicSource.split(' ').map((w) => w.trim()).filter(Boolean);
    const keyPair = await mnemonicToWalletKey(mnemonic);
    const endpoint = requireEnv('TON_ENDPOINT');
    const client = new TonClient({ endpoint, apiKey: process.env.TON_API_KEY?.trim() });
    const walletContract = createWalletContract(keyPair.publicKey);
    const wallet = client.open(walletContract);
    return { client, wallet, secretKey: keyPair.secretKey };
}

async function send(ctx: ModerationContext, to: Address, body: any) {
    const seqno = await ctx.wallet.getSeqno();
    await ctx.wallet.sendTransfer({
        seqno,
        secretKey: ctx.secretKey,
        sendMode: SendMode.PAY_GAS_SEPARATELY,
        messages: [
            internal({
                to,
                value: toNano('0.1'),
                bounce: true,
                body,
            }),
        ],
    });
    await waitForSeqno(ctx.wallet, seqno);
}

async function waitForSeqno(wallet: OpenedContract<WalletContract>, prevSeqno: number) {
    while (true) {
        const current = await wallet.getSeqno();
        if (current > prevSeqno) {
            return;
        }
        await new Promise((resolve) => setTimeout(resolve, 1000));
    }
}

function createWalletContract(publicKey: Buffer): WalletContract {
    const version = (process.env.TON_WALLET_VERSION ?? 'v5r1').toLowerCase();
    if (version === 'v4') {
        return WalletContractV4.create({ workchain: 0, publicKey });
    }
    if (version === 'v5r1') {
        const networkGlobalId = getNetworkGlobalId();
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

function getNetworkGlobalId() {
    if (process.env.TON_NETWORK_GLOBAL_ID) {
        return Number(process.env.TON_NETWORK_GLOBAL_ID);
    }
    const endpoint = requireEnv('TON_ENDPOINT').toLowerCase();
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

function getNumberArg(name: string, fallback: number): number {
    const raw = getArg(name);
    if (!raw) {
        return fallback;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
        throw new Error(`Invalid ${name}: ${raw}`);
    }
    return parsed;
}

function requireEnv(name: string): string {
    const value = process.env[name];
    if (!value || value.trim().length === 0) {
        throw new Error(`Missing required env var ${name}`);
    }
    return value.trim();
}

void main().catch((err) => {
    console.error('Moderation config update failed', err);
    process.exit(1);
});
