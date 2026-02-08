import 'dotenv/config';
import { Address, beginCell, toNano } from '@ton/core';
import { TonClient, WalletContractV4, WalletContractV5R1, SendMode, internal, type OpenedContract } from '@ton/ton';
import { mnemonicToWalletKey } from '@ton/crypto';
import {
    storeSetRegistries,
    storeSetNodeRegistry,
    storeSetRequestManager,
    storeSetEconomicsManager,
    storeSetStakingPool,
    storeSetInsurancePool,
} from '../build/DaionRegistry_DaionRegistry';

type WalletContract = WalletContractV4 | WalletContractV5R1;

type WireContext = {
    client: TonClient;
    wallet: OpenedContract<WalletContract>;
    secretKey: Buffer;
};

async function main() {
    const args = new Set(process.argv.slice(2));
    const ctx = await createContext();

    const daionRegistry = requireAddress('DAION_REGISTRY_ADDRESS');
    const requestManager = getAddressArg('--request-manager') ?? requireAddress('REQUEST_MANAGER_ADDRESS');
    const modelRegistry = getAddressArg('--model-registry') ?? requireAddress('MODEL_REGISTRY_ADDRESS');
    const nodeRegistry = getAddressArg('--node-registry') ?? requireAddress('NODE_REGISTRY_ADDRESS');
    const reqVersion = BigInt(getNumericEnv('REQUEST_MANAGER_VERSION', 1));
    const modelVersion = BigInt(getNumericEnv('MODEL_REGISTRY_VERSION', 1));

    if (!args.has('--skip-registries')) {
        const body = beginCell()
            .store(
                storeSetRegistries({
                    $$type: 'SetRegistries',
                    requestManager,
                    modelRegistry,
                    nodeRegistry,
                    reqVersion,
                    modelVersion,
                }),
            )
            .endCell();
        await send(ctx, daionRegistry, body);
        console.log('DaionRegistry registries updated');
    }

    if (!args.has('--skip-links')) {
        const bodyNodeRegistry = beginCell()
            .store(
                storeSetNodeRegistry({
                    $$type: 'SetNodeRegistry',
                    registry: nodeRegistry,
                }),
            )
            .endCell();
        await send(ctx, daionRegistry, bodyNodeRegistry);

        const bodyRequestManager = beginCell()
            .store(
                storeSetRequestManager({
                    $$type: 'SetRequestManager',
                    rm: requestManager,
                }),
            )
            .endCell();
        await send(ctx, daionRegistry, bodyRequestManager);

        console.log('DAO wiring sent');
        console.log('  requestManager:', requestManager.toString());
        console.log('  nodeRegistry:', nodeRegistry.toString());
    }

    if (!args.has('--skip-request-manager')) {
        const economicsManager = getAddressArg('--economics') ?? requireAddress('ECONOMICS_MANAGER_ADDRESS');
        const stakingPool = getAddressArg('--staking') ?? requireAddress('STAKING_POOL_ADDRESS');
        const insurancePool = getAddressArg('--insurance') ?? requireAddress('INSURANCE_POOL_ADDRESS');

        await send(
            ctx,
            daionRegistry,
            beginCell()
                .store(
                    storeSetEconomicsManager({
                        $$type: 'SetEconomicsManager',
                        econ: economicsManager,
                    }),
                )
                .endCell(),
        );
        await send(
            ctx,
            daionRegistry,
            beginCell()
                .store(
                    storeSetStakingPool({
                        $$type: 'SetStakingPool',
                        pool: stakingPool,
                    }),
                )
                .endCell(),
        );
        await send(
            ctx,
            daionRegistry,
            beginCell()
                .store(
                    storeSetInsurancePool({
                        $$type: 'SetInsurancePool',
                        pool: insurancePool,
                    }),
                )
                .endCell(),
        );

        console.log('RequestManager economics wired via DAO');
        console.log('  economicsManager:', economicsManager.toString());
        console.log('  stakingPool:', stakingPool.toString());
        console.log('  insurancePool:', insurancePool.toString());
    }
}

async function createContext(): Promise<WireContext> {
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

async function send(ctx: WireContext, to: Address, body: any) {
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

function getNumericEnv(name: string, fallback: number) {
    const value = process.env[name];
    if (!value || value.trim().length === 0) {
        return fallback;
    }
    const parsed = Number(value);
    if (Number.isNaN(parsed)) {
        throw new Error(`Env var ${name} must be a number, got "${value}"`);
    }
    return parsed;
}

function getAddressArg(flag: string): Address | null {
    const idx = process.argv.indexOf(flag);
    if (idx === -1) {
        return null;
    }
    const value = process.argv[idx + 1];
    if (!value || value.startsWith('--')) {
        throw new Error(`Flag ${flag} requires a value`);
    }
    return Address.parse(value);
}

function requireEnv(name: string): string {
    const value = process.env[name];
    if (!value || value.trim().length === 0) {
        throw new Error(`Missing required env var ${name}`);
    }
    return value.trim();
}

function requireAddress(name: string): Address {
    return Address.parse(requireEnv(name));
}

void main().catch((err) => {
    console.error('DAO wiring failed', err);
    process.exit(1);
});
