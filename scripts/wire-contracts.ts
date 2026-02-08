import 'dotenv/config';
import { Address, beginCell, toNano } from '@ton/core';
import { TonClient, WalletContractV4, WalletContractV5R1, SendMode, internal, type OpenedContract } from '@ton/ton';
import { mnemonicToWalletKey } from '@ton/crypto';
import {
    storeSetEconomicsManager,
    storeSetInsurancePool,
    storeSetStakingPool,
} from '../build/RequestManagerV2_RequestManagerV2';
import {
    storeSetHealthOracle,
    storeSetInsurancePool as storeSetInsurancePoolEcon,
    storeSetNodeRegistry,
    storeSetRequestManager,
    storeSetStakingPool as storeSetStakingPoolEcon,
} from '../build/EconomicsManager_EconomicsManager';
import {
    storeSetEconomicsManager as storeSetEconomicsManagerStake,
    storeSetNodeRegistry as storeSetNodeRegistryStake,
    storeSetRequestManager as storeSetRequestManagerStake,
} from '../build/StakingPool_StakingPool';
import { storeSetEconomicsManager as storeSetEconomicsManagerInsurance } from '../build/InsurancePool_InsurancePool';

type WalletContract = WalletContractV4 | WalletContractV5R1;

type WireContext = {
    client: TonClient;
    wallet: OpenedContract<WalletContract>;
    secretKey: Buffer;
};

async function main() {
    const args = new Set(process.argv.slice(2));
    const ctx = await createContext();

    const requestManager = requireAddress('REQUEST_MANAGER_ADDRESS');
    const economicsManager = requireAddress('ECONOMICS_MANAGER_ADDRESS');
    const stakingPool = requireAddress('STAKING_POOL_ADDRESS');
    const insurancePool = requireAddress('INSURANCE_POOL_ADDRESS');
    const nodeRegistry = requireAddress('NODE_REGISTRY_ADDRESS');
    const healthOracle = process.env.HEALTH_ORACLE_ADDRESS?.trim();

    if (!args.has('--skip-request-manager')) {
        await send(ctx, requestManager, beginCell().store(storeSetEconomicsManager({
            $$type: 'SetEconomicsManager',
            econ: economicsManager,
        })).endCell());
        await send(ctx, requestManager, beginCell().store(storeSetStakingPool({
            $$type: 'SetStakingPool',
            pool: stakingPool,
        })).endCell());
        await send(ctx, requestManager, beginCell().store(storeSetInsurancePool({
            $$type: 'SetInsurancePool',
            pool: insurancePool,
        })).endCell());
        console.log('RequestManager wired');
    }

    if (!args.has('--skip-economics')) {
        await send(ctx, economicsManager, beginCell().store(storeSetRequestManager({
            $$type: 'SetRequestManager',
            newRequestManager: requestManager,
        })).endCell());
        await send(ctx, economicsManager, beginCell().store(storeSetStakingPoolEcon({
            $$type: 'SetStakingPool',
            newStakingPool: stakingPool,
        })).endCell());
        await send(ctx, economicsManager, beginCell().store(storeSetInsurancePoolEcon({
            $$type: 'SetInsurancePool',
            newInsurancePool: insurancePool,
        })).endCell());
        await send(ctx, economicsManager, beginCell().store(storeSetNodeRegistry({
            $$type: 'SetNodeRegistry',
            registry: nodeRegistry,
        })).endCell());
        if (healthOracle) {
            await send(ctx, economicsManager, beginCell().store(storeSetHealthOracle({
                $$type: 'SetHealthOracle',
                oracle: Address.parse(healthOracle),
            })).endCell());
        }
        console.log('EconomicsManager wired');
    }

    if (!args.has('--skip-staking')) {
        await send(ctx, stakingPool, beginCell().store(storeSetEconomicsManagerStake({
            $$type: 'SetEconomicsManager',
            econ: economicsManager,
        })).endCell());
        await send(ctx, stakingPool, beginCell().store(storeSetNodeRegistryStake({
            $$type: 'SetNodeRegistry',
            registry: nodeRegistry,
        })).endCell());
        await send(ctx, stakingPool, beginCell().store(storeSetRequestManagerStake({
            $$type: 'SetRequestManager',
            rm: requestManager,
        })).endCell());
        console.log('StakingPool wired');
    }

    if (!args.has('--skip-insurance')) {
        await send(ctx, insurancePool, beginCell().store(storeSetEconomicsManagerInsurance({
            $$type: 'SetEconomicsManager',
            econ: economicsManager,
        })).endCell());
        console.log('InsurancePool wired');
    }

    console.log('Wiring complete');
}

async function createContext(): Promise<WireContext> {
    const mnemonic = requireEnv('MNEMONIC').split(' ').map((w) => w.trim()).filter(Boolean);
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

void main().catch((err) => {
    console.error('Wiring failed', err);
    process.exit(1);
});
