import 'dotenv/config';
import { Address, beginCell, toNano } from '@ton/core';
import { TonClient, WalletContractV4, WalletContractV5R1, SendMode, internal } from '@ton/ton';
import { mnemonicToWalletKey } from '@ton/crypto';
import {
    storeUpdateDistributionParams,
    storeSetDynamicFee,
    storeSetReputationWeights,
    storeSetPriorityFee,
    storeSetStakingParams,
    storeUpdateNetworkStats,
    storeSetHealthOracle,
} from '../build/EconomicsManager_EconomicsManager';

type WalletContract = WalletContractV4 | WalletContractV5R1;

async function main() {
    const command = process.argv[2];
    const economicsAddress = requireEnv('ECONOMICS_MANAGER_ADDRESS');
    const endpoint = requireEnv('TON_ENDPOINT');

    const mnemonicSource = process.env.REQUEST_MNEMONIC ?? process.env.MNEMONIC;
    if (!mnemonicSource) {
        throw new Error('Set REQUEST_MNEMONIC or MNEMONIC in .env');
    }
    const mnemonic = mnemonicSource.split(' ').map((w) => w.trim()).filter(Boolean);

    const client = new TonClient({ endpoint, apiKey: process.env.TON_API_KEY?.trim() });
    const keyPair = await mnemonicToWalletKey(mnemonic);
    const wallet = client.open(createWalletContract(keyPair.publicKey));

    switch (command) {
        case 'distribution':
            await updateDistribution(wallet, keyPair.secretKey, economicsAddress);
            break;
        case 'fee':
            await updateDynamicFee(wallet, keyPair.secretKey, economicsAddress);
            break;
        case 'weights':
            await updateReputationWeights(wallet, keyPair.secretKey, economicsAddress);
            break;
        case 'priority':
            await setPriorityFee(wallet, keyPair.secretKey, economicsAddress);
            break;
        case 'staking':
            await updateStakingParams(wallet, keyPair.secretKey, economicsAddress);
            break;
        case 'network':
            await updateNetworkStats(wallet, keyPair.secretKey, economicsAddress);
            break;
        case 'health-oracle':
            await setHealthOracle(wallet, keyPair.secretKey, economicsAddress);
            break;
        default:
            console.error('Usage: npm run update-economics -- <command>');
            console.error('Commands: distribution, fee, weights, priority, staking, network, health-oracle');
            process.exit(1);
    }
}

async function updateDistribution(wallet: any, secretKey: Buffer, economicsAddress: string) {
    const providersPct = parseInt(getArg('--providers') ?? '62') * 100; // 62% = 6200
    const treasuryPct = parseInt(getArg('--treasury') ?? '18') * 100;
    const burnPct = parseInt(getArg('--burn') ?? '8') * 100;
    const rebatePct = parseInt(getArg('--rebate') ?? '8') * 100;
    const insurancePct = parseInt(getArg('--insurance') ?? '4') * 100;

    if (providersPct + treasuryPct + burnPct + rebatePct + insurancePct !== 10000) {
        throw new Error('Percentages must sum to 100%');
    }

    const body = beginCell()
        .store(
            storeUpdateDistributionParams({
                $$type: 'UpdateDistributionParams',
                providersPct: BigInt(providersPct),
                treasuryPct: BigInt(treasuryPct),
                burnPct: BigInt(burnPct),
                rebatePct: BigInt(rebatePct),
                insurancePct: BigInt(insurancePct),
            }),
        )
        .endCell();

    await sendMessage(wallet, secretKey, economicsAddress, body);
    console.log('Distribution parameters updated');
    console.log(`  Providers: ${providersPct / 100}%`);
    console.log(`  Treasury: ${treasuryPct / 100}%`);
    console.log(`  Burn: ${burnPct / 100}%`);
    console.log(`  Rebate: ${rebatePct / 100}%`);
    console.log(`  Insurance: ${insurancePct / 100}%`);
}

async function updateDynamicFee(wallet: any, secretKey: Buffer, economicsAddress: string) {
    const baseFee = parseFloat(getArg('--base-fee') ?? '0.05');
    const priorityMult = parseInt(getArg('--priority-mult') ?? '10000'); // 1.0x = 10000
    const loadMult = parseInt(getArg('--load-mult') ?? '10000');

    const body = beginCell()
        .store(
            storeSetDynamicFee({
                $$type: 'SetDynamicFee',
                baseFee: toNano(baseFee.toString()),
                priorityMultiplier: BigInt(priorityMult),
                networkLoadMultiplier: BigInt(loadMult),
            }),
        )
        .endCell();

    await sendMessage(wallet, secretKey, economicsAddress, body);
    console.log('Dynamic fee updated');
    console.log(`  Base fee: ${baseFee} TON`);
    console.log(`  Priority multiplier: ${priorityMult / 10000}x`);
    console.log(`  Network load multiplier: ${loadMult / 10000}x`);
}

async function updateReputationWeights(wallet: any, secretKey: Buffer, economicsAddress: string) {
    const stakeWeight = parseInt(getArg('--stake') ?? '40') * 100;
    const reputationWeight = parseInt(getArg('--reputation') ?? '40') * 100;
    const performanceWeight = parseInt(getArg('--performance') ?? '20') * 100;

    if (stakeWeight + reputationWeight + performanceWeight !== 10000) {
        throw new Error('Weights must sum to 100%');
    }

    const body = beginCell()
        .store(
            storeSetReputationWeights({
                $$type: 'SetReputationWeights',
                stakeWeight: BigInt(stakeWeight),
                reputationWeight: BigInt(reputationWeight),
                performanceWeight: BigInt(performanceWeight),
            }),
        )
        .endCell();

    await sendMessage(wallet, secretKey, economicsAddress, body);
    console.log('Reputation weights updated');
    console.log(`  Stake: ${stakeWeight / 100}%`);
    console.log(`  Reputation: ${reputationWeight / 100}%`);
    console.log(`  Performance: ${performanceWeight / 100}%`);
}

async function setPriorityFee(wallet: any, secretKey: Buffer, economicsAddress: string) {
    const level = parseInt(getArg('--level') ?? '0');
    const multiplier = parseInt(getArg('--multiplier') ?? '10000');

    if (level < 0 || level > 255) {
        throw new Error('Priority level must be 0-255');
    }

    const body = beginCell()
        .store(
            storeSetPriorityFee({
                $$type: 'SetPriorityFee',
                priorityLevel: BigInt(level),
                feeMultiplier: BigInt(multiplier),
            }),
        )
        .endCell();

    await sendMessage(wallet, secretKey, economicsAddress, body);
    console.log(`Priority fee updated for level ${level}`);
    console.log(`  Multiplier: ${multiplier / 10000}x`);
}

async function updateStakingParams(wallet: any, secretKey: Buffer, economicsAddress: string) {
    const apyPercent = parseFloat(getArg('--apy') ?? '12');
    const maxInflationPercent = parseFloat(getArg('--max-inflation') ?? '50');
    const epochSeconds = parseInt(getArg('--epoch-sec') ?? '86400', 10);

    if (!Number.isFinite(apyPercent) || apyPercent < 0) {
        throw new Error('APY must be a non-negative number');
    }
    if (!Number.isFinite(maxInflationPercent) || maxInflationPercent <= 0) {
        throw new Error('Max inflation percent must be > 0');
    }
    if (!Number.isFinite(epochSeconds) || epochSeconds <= 0) {
        throw new Error('Epoch seconds must be > 0');
    }

    const apyBps = Math.round(apyPercent * 100);
    const maxInflationBps = Math.round(maxInflationPercent * 100);

    const body = beginCell()
        .store(
            storeSetStakingParams({
                $$type: 'SetStakingParams',
                apyBps: BigInt(apyBps),
                maxInflationPct: BigInt(maxInflationBps),
                epochSeconds: BigInt(epochSeconds),
            }),
        )
        .endCell();

    await sendMessage(wallet, secretKey, economicsAddress, body);
    console.log('Staking params updated');
    console.log(`  APY: ${apyPercent}%`);
    console.log(`  Max inflation: ${maxInflationPercent}%`);
    console.log(`  Epoch: ${epochSeconds}s`);
}

async function updateNetworkStats(wallet: any, secretKey: Buffer, economicsAddress: string) {
    const activeNodes = parseInt(getArg('--active') ?? '0', 10);
    const loadPercent = parseFloat(getArg('--load') ?? '0');
    if (!Number.isFinite(activeNodes) || activeNodes < 0) {
        throw new Error('Active nodes must be >= 0');
    }
    if (!Number.isFinite(loadPercent) || loadPercent < 0 || loadPercent > 100) {
        throw new Error('Load must be between 0 and 100');
    }
    const loadBps = Math.round(loadPercent * 100);
    const body = beginCell()
        .store(
            storeUpdateNetworkStats({
                $$type: 'UpdateNetworkStats',
                activeNodes: BigInt(activeNodes),
                networkLoad: BigInt(loadBps),
            }),
        )
        .endCell();
    await sendMessage(wallet, secretKey, economicsAddress, body);
    console.log('Network stats updated');
    console.log(`  Active nodes: ${activeNodes}`);
    console.log(`  Load: ${loadPercent}%`);
}

async function setHealthOracle(wallet: any, secretKey: Buffer, economicsAddress: string) {
    const oracleAddress = getArg('--address') ?? process.env.HEALTH_ORACLE_ADDRESS;
    if (!oracleAddress) {
        throw new Error('Provide --address or HEALTH_ORACLE_ADDRESS');
    }
    const body = beginCell()
        .store(
            storeSetHealthOracle({
                $$type: 'SetHealthOracle',
                oracle: Address.parse(oracleAddress),
            }),
        )
        .endCell();
    await sendMessage(wallet, secretKey, economicsAddress, body);
    console.log('Health oracle updated:', oracleAddress);
}

async function sendMessage(wallet: any, secretKey: Buffer, to: string, body: any) {
    const seqno = await wallet.getSeqno();
    await wallet.sendTransfer({
        seqno,
        secretKey,
        sendMode: SendMode.PAY_GAS_SEPARATELY,
        messages: [
            internal({
                to: Address.parse(to),
                value: toNano('0.1'),
                bounce: true,
                body,
            }),
        ],
    });
    await waitForSeqno(wallet, seqno);
}

async function waitForSeqno(wallet: any, prevSeqno: number) {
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

function requireEnv(name: string): string {
    const value = process.env[name];
    if (!value || value.trim().length === 0) {
        throw new Error(`Missing required env var ${name}`);
    }
    return value.trim();
}

void main().catch((err) => {
    console.error('Failed to update economics', err);
    process.exit(1);
});
