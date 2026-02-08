import { Blockchain, SandboxContract, TreasuryContract } from '@ton/sandbox';
import { toNano } from '@ton/core';
import { EconomicsManager } from '../build/EconomicsManager_EconomicsManager';

function createRng(seed: number) {
    let state = seed >>> 0;
    return () => {
        state += 0x6d2b79f5;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function randInt(rng: () => number, min: number, max: number) {
    return Math.floor(rng() * (max - min + 1)) + min;
}

describe('EconomicsManager property-based invariants', () => {
    let blockchain: Blockchain;
    let owner: SandboxContract<TreasuryContract>;
    let requestManager: SandboxContract<TreasuryContract>;
    let stakingPool: SandboxContract<TreasuryContract>;
    let economics: SandboxContract<EconomicsManager>;
    let contract: EconomicsManager;

    beforeAll(async () => {
        blockchain = await Blockchain.create();
        owner = await blockchain.treasury('owner');
        requestManager = await blockchain.treasury('request-manager');
        stakingPool = await blockchain.treasury('staking-pool');
        contract = await EconomicsManager.fromInit(owner.address, requestManager.address, stakingPool.address);
        economics = blockchain.openContract(contract);
        await owner.send({
            to: economics.address,
            value: toNano('1'),
            init: contract.init,
            bounce: false,
            body: null,
        });
    });

    test('escrow distribution sums exactly and rounds to treasury', async () => {
        const seed = Number(process.env.PROP_SEED ?? '12345');
        const samples = Number(process.env.PROP_SAMPLES ?? '50');
        const rng = createRng(seed);

        for (let i = 0; i < samples; i += 1) {
            const escrow = BigInt(randInt(rng, 1, 50_000_000_000)); // up to 50 TON in nano
            const dist = await economics.getCalculateDistribution(escrow);
            const sum = dist.providers + dist.treasury + dist.burn + dist.rebate + dist.insurance;
            expect(sum).toEqual(escrow);

            const minTreasury = (escrow * 1800n) / 10000n;
            expect(dist.treasury).toBeGreaterThanOrEqual(minTreasury);
            expect(dist.providers).toBeGreaterThanOrEqual(0n);
            expect(dist.burn).toBeGreaterThanOrEqual(0n);
            expect(dist.rebate).toBeGreaterThanOrEqual(0n);
            expect(dist.insurance).toBeGreaterThanOrEqual(0n);
        }
    });
});
