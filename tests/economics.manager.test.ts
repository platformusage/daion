import { Blockchain, SandboxContract, TreasuryContract, internal } from '@ton/sandbox';
import { beginCell, toNano, Cell } from '@ton/core';
import {
    EconomicsManager,
    storeUpdateDistributionParams,
    storeSetReputationWeights,
} from '../build/EconomicsManager_EconomicsManager';

function getAbortedExitCode(result: any): number | null {
    const aborted = result.transactions.find((tx: any) => tx.description?.aborted === true);
    if (!aborted) {
        return null;
    }
    return (
        aborted.description?.computePhase?.exitCode ??
        aborted.description?.exitCode ??
        null
    );
}

describe('EconomicsManager invariants', () => {
    let blockchain: Blockchain;
    let owner: SandboxContract<TreasuryContract>;
    let requestManager: SandboxContract<TreasuryContract>;
    let stakingPool: SandboxContract<TreasuryContract>;
    let economics: SandboxContract<EconomicsManager>;
    let contract: EconomicsManager;

    async function sendInternal(from: SandboxContract<TreasuryContract>, body: Cell) {
        return blockchain.sendMessage(
            internal({
                from: from.address,
                to: economics.address,
                value: toNano('0.05'),
                body,
            }),
        );
    }

    beforeEach(async () => {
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

    test('calculateDistribution sums to escrow and treasury absorbs remainder', async () => {
        const escrow = 1_234_567_891n;
        const dist = await economics.getCalculateDistribution(escrow);
        const sum = dist.providers + dist.treasury + dist.burn + dist.rebate + dist.insurance;
        expect(sum).toEqual(escrow);

        const minTreasury = (escrow * 1800n) / 10000n;
        expect(dist.treasury).toBeGreaterThanOrEqual(minTreasury);
    });

    test('calculateDynamicFee is capped at 10% of escrow', async () => {
        const escrow = toNano('0.2');
        const fee = await economics.getCalculateDynamicFee(0n, escrow);
        expect(fee).toEqual(toNano('0.02'));
    });

    test('non-owner cannot update distribution params', async () => {
        const attacker = await blockchain.treasury('attacker');
        const body = beginCell()
            .store(
                storeUpdateDistributionParams({
                    $$type: 'UpdateDistributionParams',
                    providersPct: 6000n,
                    treasuryPct: 2000n,
                    burnPct: 800n,
                    rebatePct: 800n,
                    insurancePct: 400n,
                }),
            )
            .endCell();

        const res = await sendInternal(attacker, body);
        expect(getAbortedExitCode(res)).toBe(7001);

        const params = await economics.getGetDistributionParams();
        expect(params.providersPct).toEqual(6200n);
        expect(params.treasuryPct).toEqual(1800n);
        expect(params.burnPct).toEqual(800n);
        expect(params.rebatePct).toEqual(800n);
        expect(params.insurancePct).toEqual(400n);
    });

    test('invalid distribution sum rejected', async () => {
        const body = beginCell()
            .store(
                storeUpdateDistributionParams({
                    $$type: 'UpdateDistributionParams',
                    providersPct: 6000n,
                    treasuryPct: 1800n,
                    burnPct: 800n,
                    rebatePct: 800n,
                    insurancePct: 900n,
                }),
            )
            .endCell();

        const res = await sendInternal(owner, body);
        expect(getAbortedExitCode(res)).toBe(7007);

        const params = await economics.getGetDistributionParams();
        expect(params.providersPct).toEqual(6200n);
        expect(params.treasuryPct).toEqual(1800n);
        expect(params.burnPct).toEqual(800n);
        expect(params.rebatePct).toEqual(800n);
        expect(params.insurancePct).toEqual(400n);
    });

    test('owner can update distribution params', async () => {
        const body = beginCell()
            .store(
                storeUpdateDistributionParams({
                    $$type: 'UpdateDistributionParams',
                    providersPct: 6000n,
                    treasuryPct: 2000n,
                    burnPct: 800n,
                    rebatePct: 800n,
                    insurancePct: 400n,
                }),
            )
            .endCell();

        const res = await sendInternal(owner, body);
        expect(getAbortedExitCode(res)).toBeNull();

        const params = await economics.getGetDistributionParams();
        expect(params.providersPct).toEqual(6000n);
        expect(params.treasuryPct).toEqual(2000n);
        expect(params.burnPct).toEqual(800n);
        expect(params.rebatePct).toEqual(800n);
        expect(params.insurancePct).toEqual(400n);
    });

    test('invalid reputation weights rejected', async () => {
        const body = beginCell()
            .store(
                storeSetReputationWeights({
                    $$type: 'SetReputationWeights',
                    stakeWeight: 6000n,
                    reputationWeight: 3000n,
                    performanceWeight: 2000n,
                }),
            )
            .endCell();

        const res = await sendInternal(owner, body);
        expect(getAbortedExitCode(res)).toBe(7004);

        const weights = await economics.getGetReputationWeights();
        expect(weights.stakeWeight).toEqual(4000n);
        expect(weights.reputationWeight).toEqual(4000n);
        expect(weights.performanceWeight).toEqual(2000n);
    });

    test('staking reward capped by maxInflationPct', async () => {
        const stake = toNano('1');
        const secondsInYear = 31_557_600n;
        const reward = await economics.getCalculateStakingReward(stake, secondsInYear * 10n);
        const cap = (stake * 5000n) / 10000n;
        expect(reward).toEqual(cap);
    });
});
