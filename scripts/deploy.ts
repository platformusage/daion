import 'dotenv/config';
import * as ton from '@ton/core';
import { mnemonicToWalletKey } from '@ton/crypto';
import { TonClient, WalletContractV4, WalletContractV5R1, type OpenedContract } from '@ton/ton';

const { Address, SendMode, beginCell, internal, toNano } = ton;
type StateInit = ton.StateInit;

type WalletContract = WalletContractV4 | WalletContractV5R1;

type DeployContext = {
    client: TonClient;
    wallet: OpenedContract<WalletContract>;
    keyPair: Awaited<ReturnType<typeof mnemonicToWalletKey>>;
};

async function main() {
    const target = process.argv[2];
    if (!target) {
        throw new Error(
            'Usage: npm run deploy <Contract>\nAvailable: DaionRegistry | ModelRegistry | NodeRegistryV2 | RequestManagerV2 | EconomicsManager | StakingPool | InsurancePool',
        );
    }

    const ctx = await createContext();

    switch (target) {
        case 'DaionRegistry':
            await deployDaionRegistry(ctx);
            break;
        case 'ModelRegistry':
            await deployModelRegistry(ctx);
            break;
        case 'NodeRegistryV2':
            await deployNodeRegistry(ctx);
            break;
        case 'RequestManagerV2':
            await deployRequestManager(ctx);
            break;
        case 'EconomicsManager':
            await deployEconomicsManager(ctx);
            break;
        case 'StakingPool':
            await deployStakingPool(ctx);
            break;
        case 'InsurancePool':
            await deployInsurancePool(ctx);
            break;
        default:
            throw new Error(`Unknown contract "${target}".`);
    }
    process.exit(0);
}

async function createContext(): Promise<DeployContext> {
    const mnemonic = requireEnv('MNEMONIC').split(' ').map((w) => w.trim()).filter(Boolean);
    const keyPair = await mnemonicToWalletKey(mnemonic);
    const endpoint = requireEnv('TON_ENDPOINT');
    const client = new TonClient({ endpoint, apiKey: process.env.TON_API_KEY?.trim() });
    const walletContract = createWalletContract(keyPair.publicKey, endpoint);
    const wallet = client.open(walletContract);
    return { client, wallet, keyPair };
}

async function deployDaionRegistry(ctx: DeployContext) {
    const { DaionRegistry } = await import('../build/DaionRegistry_DaionRegistry');
    const owner = Address.parse(requireEnv('OWNER_ADDRESS'));
    const requestManager = Address.parse(requireEnv('REQUEST_MANAGER_ADDRESS'));
    const modelRegistry = Address.parse(requireEnv('MODEL_REGISTRY_ADDRESS'));
    const nodeRegistry = Address.parse(requireEnv('NODE_REGISTRY_ADDRESS'));
    const reqVersion = BigInt(getNumericEnv('REQUEST_MANAGER_VERSION', 1));
    const modelVersion = BigInt(getNumericEnv('MODEL_REGISTRY_VERSION', 1));
    const contract = await DaionRegistry.fromInit(owner, requestManager, modelRegistry, nodeRegistry, reqVersion, modelVersion);
    await sendDeploy(ctx, contract.address, contract.init);
    console.log('DaionRegistry deployed at', contract.address.toString());
}

async function deployModelRegistry(ctx: DeployContext) {
    const { ModelRegistry } = await import('../build/ModelRegistry_ModelRegistry');
    const dao = Address.parse(requireEnv('MODEL_DAO_ADDRESS'));
    const owner = Address.parse(requireEnv('OWNER_ADDRESS'));
    const requestManager = Address.parse(requireEnv('REQUEST_MANAGER_ADDRESS'));
    const contract = await ModelRegistry.fromInit(dao, owner, requestManager);
    await sendDeploy(ctx, contract.address, contract.init);
    console.log('ModelRegistry deployed at', contract.address.toString());
}

async function deployNodeRegistry(ctx: DeployContext) {
    const { NodeRegistryV2 } = await import('../build/NodeRegistryV2_NodeRegistryV2');
    const owner = resolveOwnerAddress('NODE_REGISTRY_OWNER_ADDRESS');
    const requestManager = Address.parse(requireEnv('NODE_REQUEST_MANAGER_ADDRESS'));
    const minStakeTon = process.env.NODE_MIN_STAKE_TON ?? '1';
    const minStake = toNano(minStakeTon);
    const contract = await NodeRegistryV2.fromInit(minStake, owner, requestManager);
    await sendDeploy(ctx, contract.address, contract.init);
    console.log('NodeRegistryV2 deployed at', contract.address.toString());
}

async function deployRequestManager(ctx: DeployContext) {
    const { RequestManagerV2 } = await import('../build/RequestManagerV2_RequestManagerV2');
    const owner = resolveOwnerAddress('REQUEST_MANAGER_OWNER_ADDRESS');
    const modelRegistry = Address.parse(requireEnv('MODEL_REGISTRY_ADDRESS'));
    const nodeRegistry = Address.parse(requireEnv('NODE_REGISTRY_ADDRESS'));
    const contract = await RequestManagerV2.fromInit(owner, modelRegistry, nodeRegistry);
    await sendDeploy(ctx, contract.address, contract.init);
    console.log('RequestManagerV2 deployed at', contract.address.toString());
}

async function deployEconomicsManager(ctx: DeployContext) {
    const { EconomicsManager } = await import('../build/EconomicsManager_EconomicsManager');
    const owner = Address.parse(requireEnv('OWNER_ADDRESS'));
    const requestManager = Address.parse(requireEnv('REQUEST_MANAGER_ADDRESS'));
    const stakingPool = Address.parse(requireEnv('STAKING_POOL_ADDRESS'));
    const contract = await EconomicsManager.fromInit(owner, requestManager, stakingPool);
    await sendDeploy(ctx, contract.address, contract.init);
    console.log('EconomicsManager deployed at', contract.address.toString());
}

async function deployStakingPool(ctx: DeployContext) {
    const { StakingPool } = await import('../build/StakingPool_StakingPool');
    const owner = Address.parse(requireEnv('OWNER_ADDRESS'));
    const economicsManager = Address.parse(requireEnv('ECONOMICS_MANAGER_ADDRESS'));
    const nodeRegistry = Address.parse(requireEnv('NODE_REGISTRY_ADDRESS'));
    const requestManager = Address.parse(requireEnv('REQUEST_MANAGER_ADDRESS'));
    const contract = await StakingPool.fromInit(owner, economicsManager, nodeRegistry, requestManager);
    await sendDeploy(ctx, contract.address, contract.init);
    console.log('StakingPool deployed at', contract.address.toString());
}

async function deployInsurancePool(ctx: DeployContext) {
    const { InsurancePool } = await import('../build/InsurancePool_InsurancePool');
    const owner = Address.parse(requireEnv('OWNER_ADDRESS'));
    const economicsManager = Address.parse(requireEnv('ECONOMICS_MANAGER_ADDRESS'));
    const contract = await InsurancePool.fromInit(owner, economicsManager);
    await sendDeploy(ctx, contract.address, contract.init);
    console.log('InsurancePool deployed at', contract.address.toString());
}

async function sendDeploy(ctx: DeployContext, address: ton.Address, init?: StateInit) {
    if (!init) {
        throw new Error('Missing StateInit for deployment');
    }
    const seqno = await ctx.wallet.getSeqno();
    const deployAmount = toNano(process.env.DEPLOY_VALUE_TON ?? '0.5');
    await ctx.wallet.sendTransfer({
        seqno,
        secretKey: ctx.keyPair.secretKey,
        sendMode: SendMode.PAY_GAS_SEPARATELY,
        messages: [
            internal({
                to: address,
                value: deployAmount,
                init,
                bounce: false,
                body: beginCell().endCell(),
            }),
        ],
    });
    await waitForSeqno(ctx, seqno);
}

async function waitForSeqno(ctx: DeployContext, sentSeqno: number) {
    const start = Date.now();
    let seqnoUnavailableWarnings = 0;
    // eslint-disable-next-line no-constant-condition
    while (true) {
        try {
            const current = await ctx.wallet.getSeqno();
            if (current > sentSeqno) {
                return;
            }
            seqnoUnavailableWarnings = 0;
        } catch (err) {
            if (isSeqnoUnavailableError(err)) {
                seqnoUnavailableWarnings += 1;
                if (seqnoUnavailableWarnings === 1) {
                    console.warn('Wallet seqno getter is unavailable on this RPC (wallet v5?). Waiting without seqno checks...');
                }
                if (Date.now() - start > 30_000) {
                    console.warn('Timeout waiting for seqno update; continuing anyway.');
                    return;
                }
            } else {
                throw err;
            }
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

function getOptionalEnv(name: string): string | undefined {
    const value = process.env[name];
    if (!value || value.trim().length === 0) {
        return undefined;
    }
    return value.trim();
}

function resolveOwnerAddress(overrideKey: string): ton.Address {
    const override = getOptionalEnv(overrideKey);
    if (override) {
        return Address.parse(override);
    }
    return Address.parse(requireEnv('OWNER_ADDRESS'));
}

function createWalletContract(publicKey: Buffer, endpoint: string): WalletContract {
    const version = (process.env.TON_WALLET_VERSION ?? 'v5r1').toLowerCase();
    if (version === 'v4') {
        return WalletContractV4.create({ workchain: 0, publicKey });
    }
    if (version === 'v5r1') {
        const networkGlobalId = getNetworkGlobalId(endpoint);
        const subwallet = getNumericEnv('TON_SUBWALLET_NUMBER', 0);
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
    throw new Error(`Unsupported wallet version "${version}". Expected "v4" or "v5r1".`);
}

function getNetworkGlobalId(endpoint: string) {
    if (process.env.TON_NETWORK_GLOBAL_ID) {
        return getNumericEnv('TON_NETWORK_GLOBAL_ID', -3);
    }
    const normalized = endpoint.toLowerCase();
    if (normalized.includes('testnet') || normalized.includes('sandbox')) {
        return -3;
    }
    return -239;
}

function getNumericEnv(name: string, fallback: number) {
    const value = process.env[name];
    if (value === undefined || value === null || value.trim().length === 0) {
        return fallback;
    }
    const parsed = Number(value);
    if (Number.isNaN(parsed)) {
        throw new Error(`Env var ${name} must be a number, got "${value}"`);
    }
    return parsed;
}

function isSeqnoUnavailableError(err: unknown): err is Error {
    return err instanceof Error && err.message.includes('exit_code: -13');
}

void main().catch((err) => {
    console.error(err);
    process.exit(1);
});
