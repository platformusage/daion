import { Blockchain, SandboxContract, TreasuryContract } from '@ton/sandbox';
import { beginCell, toNano } from '@ton/core';
import {
    RequestManagerV2,
    storeAIRequestSLA,
    storeModelStatusNotify,
    storeSetEconomicsManager,
} from '../build/RequestManagerV2_RequestManagerV2';
import {
    EconomicsManager,
    storeSetHealthOracle,
    storeHealthOracleNotify,
} from '../build/EconomicsManager_EconomicsManager';

function getAbortedExitCode(result: any, destAddress?: string): number | null {
    const abortedTxs = result.transactions.filter((tx: any) => tx.description?.aborted === true);
    if (abortedTxs.length === 0) {
        return null;
    }
    if (destAddress) {
        const matching = abortedTxs.find((tx: any) => {
            const dest = tx.inMessage?.info?.dest;
            const destStr = typeof dest?.toString === 'function' ? dest.toString() : undefined;
            return destStr === destAddress;
        });
        if (matching) {
            return (
                matching.description?.computePhase?.exitCode ??
                matching.description?.exitCode ??
                null
            );
        }
    }
    const first = abortedTxs[0];
    return (
        first.description?.computePhase?.exitCode ??
        first.description?.exitCode ??
        null
    );
}

describe('Health oracle propagation', () => {
    test('HealthOracleNotify blocks new requests via RpcHealthNotify', async () => {
        const blockchain = await Blockchain.create();
        const owner = await blockchain.treasury('owner');
        const registry = await blockchain.treasury('registry');
        const modelRegistry = await blockchain.treasury('model-registry');
        const requester = await blockchain.treasury('requester');
        const healthOracle = await blockchain.treasury('health-oracle');

        const rmContract = await RequestManagerV2.fromInit(owner.address, modelRegistry.address, registry.address);
        const requestManager = blockchain.openContract(rmContract);
        await owner.send({
            to: requestManager.address,
            value: toNano('2'),
            init: requestManager.init,
            body: null,
        });

        const econContract = await EconomicsManager.fromInit(owner.address, requestManager.address, owner.address);
        const economics = blockchain.openContract(econContract);
        await owner.send({
            to: economics.address,
            value: toNano('1'),
            init: economics.init,
            body: null,
        });

        await owner.send({
            to: requestManager.address,
            value: toNano('0.05'),
            body: beginCell()
                .store(
                    storeSetEconomicsManager({
                        $$type: 'SetEconomicsManager',
                        econ: economics.address,
                    }),
                )
                .endCell(),
        });

        await owner.send({
            to: economics.address,
            value: toNano('0.05'),
            body: beginCell()
                .store(
                    storeSetHealthOracle({
                        $$type: 'SetHealthOracle',
                        oracle: healthOracle.address,
                    }),
                )
                .endCell(),
        });

        await modelRegistry.send({
            to: requestManager.address,
            value: toNano('0.05'),
            body: beginCell()
                .store(
                    storeModelStatusNotify({
                        $$type: 'ModelStatusNotify',
                        modelId: 1n,
                        active: 1n,
                    }),
                )
                .endCell(),
        });

        await healthOracle.send({
            to: economics.address,
            value: toNano('0.05'),
            body: beginCell()
                .store(
                    storeHealthOracleNotify({
                        $$type: 'HealthOracleNotify',
                        networkLoad: 9500n,
                        priorityMultiplier: 10000n,
                    }),
                )
                .endCell(),
        });

        const requestBody = beginCell()
            .store(
                storeAIRequestSLA({
                    $$type: 'AIRequestSLA',
                    requester: requester.address,
                    queryId: 1n,
                    queryHash: 1n,
                    sla: {
                        $$type: 'SLA',
                        modelId: 1n,
                        minResponses: 1n,
                        minConfidence: 60n,
                        maxLatencySec: 600n,
                        aggMethod: 0n,
                        fallbackModelIds: null,
                    },
                    timeoutSec: 600n,
                }),
            )
            .endCell();

        const res = await requester.send({
            to: requestManager.address,
            value: toNano('0.2'),
            body: requestBody,
        });

        const exitCode = getAbortedExitCode(res, requestManager.address.toString());
        expect(exitCode).toBe(5018);
    });
});
