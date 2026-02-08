import { Blockchain, SandboxContract, TreasuryContract } from '@ton/sandbox';
import { toNano } from '@ton/core';
import {
    InsurancePool,
} from '../build/InsurancePool_InsurancePool';
import {
    StakingPool,
} from '../build/StakingPool_StakingPool';

describe('InsurancePool', () => {
    let blockchain: Blockchain;
    let owner: SandboxContract<TreasuryContract>;
    let economics: SandboxContract<TreasuryContract>;
    let pool: SandboxContract<InsurancePool>;
    let poolContract: InsurancePool;

    beforeAll(async () => {
        blockchain = await Blockchain.create();
        owner = await blockchain.treasury('owner');
        economics = await blockchain.treasury('economics');
        poolContract = await InsurancePool.fromInit(owner.address, economics.address);
        pool = blockchain.openContract(poolContract);
        await owner.send({
            to: pool.address,
            value: toNano('1'),
            init: poolContract.init,
            bounce: false,
            body: null,
        });
    });

    test('receive adds to insurance balance', async () => {
        await owner.send({
            to: pool.address,
            value: toNano('10'),
            bounce: true,
            body: null,
        });
        const afterFund = await pool.getGetState();
        expect(afterFund.balance).toEqual(toNano('11'));
    });
});

describe('StakingPool', () => {
    let blockchain: Blockchain;
    let owner: SandboxContract<TreasuryContract>;
    let economics: SandboxContract<TreasuryContract>;
    let registry: SandboxContract<TreasuryContract>;
    let requestManager: SandboxContract<TreasuryContract>;
    let staker: SandboxContract<TreasuryContract>;
    let pool: SandboxContract<StakingPool>;
    let poolContract: StakingPool;

    beforeAll(async () => {
        blockchain = await Blockchain.create();
        owner = await blockchain.treasury('owner');
        economics = await blockchain.treasury('economics');
        registry = await blockchain.treasury('registry');
        requestManager = await blockchain.treasury('request-manager');
        staker = await blockchain.treasury('staker');

        poolContract = await StakingPool.fromInit(owner.address, economics.address, registry.address, requestManager.address);
        pool = blockchain.openContract(poolContract);
        await owner.send({
            to: pool.address,
            value: toNano('1'),
            init: poolContract.init,
            bounce: false,
            body: null,
        });
    });

    test('fund rewards via receive', async () => {
        await staker.send({
            to: pool.address,
            value: toNano('3'),
            bounce: true,
            body: null,
        });
        const poolState = await pool.getGetPoolState();
        expect(poolState.unallocatedRewards).toEqual(toNano('4'));
    });
});
