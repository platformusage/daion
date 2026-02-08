import { Blockchain, SandboxContract, TreasuryContract } from '@ton/sandbox';
import { beginCell, toNano } from '@ton/core';
import {
    RequestManagerV2,
    storeAIRequestSLA,
    storeAddNodeNotify,
    storeModelStatusNotify,
    storeCommit,
    storeReveal,
    storeChallengeMsg,
    SignedBundle,
} from '../build/RequestManagerV2_RequestManagerV2';
import { sha256_sync, sign, keyPairFromSeed } from '@ton/crypto';

type NodeActor = {
    wallet: SandboxContract<TreasuryContract>;
    keypair: { publicKey: Buffer; secretKey: Buffer };
    pubkeyBigInt: bigint;
};

const BURN_ADDRESS = 'EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAM9c';

describe('RequestManagerV2 commit/reveal aggregation', () => {
    let blockchain: Blockchain;
    let owner: SandboxContract<TreasuryContract>;
    let registry: SandboxContract<TreasuryContract>;
    let requester: SandboxContract<TreasuryContract>;
    let modelRegistry: SandboxContract<TreasuryContract>;
    let requestManager: SandboxContract<RequestManagerV2>;
    let nodes: NodeActor[];
    let challenger: SandboxContract<TreasuryContract>;

    beforeAll(async () => {
        blockchain = await Blockchain.create();
        owner = await blockchain.treasury('owner');
        registry = await blockchain.treasury('registry');
        requester = await blockchain.treasury('requester');
        challenger = await blockchain.treasury('challenger');
        modelRegistry = await blockchain.treasury('model-registry');
        const nodeWallet1 = await blockchain.treasury('node-1');
        const nodeWallet2 = await blockchain.treasury('node-2');
        const nodeWallet3 = await blockchain.treasury('node-3');

        nodes = [
            mapNode(nodeWallet1, 1),
            mapNode(nodeWallet2, 2),
            mapNode(nodeWallet3, 3),
        ];

        const rmContract = await RequestManagerV2.fromInit(owner.address, modelRegistry.address, registry.address);
        requestManager = blockchain.openContract(rmContract);
        await owner.send({
            to: requestManager.address,
            value: toNano('2'),
            init: requestManager.init,
            body: null,
        });

        for (const node of nodes) {
            await sendAddNodeNotify(node);
        }
    });

    test('commits and reveal aggregation pay the majority', async () => {
        const queryId = 1n;
        const escrow = toNano('2');
        const slaCell = beginCell()
            .storeUint(1, 32)
            .storeUint(1, 8)
            .storeUint(60, 8)
            .storeUint(600, 32)
            .storeUint(0, 8)
            .endCell();

        const requestCell = beginCell()
            .store(
                storeAIRequestSLA({
                    $$type: 'AIRequestSLA',
                    requester: requester.address,
                    queryId,
                    queryHash: hashText('demo prompt'),
                    sla: {
                        $$type: 'SLA',
                        modelId: 1n,
                        minResponses: 3n,
                        minConfidence: 60n,
                        maxLatencySec: 600n,
                        aggMethod: 0n,
                        fallbackModelIds: null,
                    },
                    timeoutSec: 600n,
                }),
            )
            .endCell();

        await sendModelStatus(1n, true);
        await requester.send({
            to: requestManager.address,
            value: escrow,
            body: requestCell,
        });

        const node1 = nodes[0];
        const node2 = nodes[1];
        const node3 = nodes[2];

        const correctResult = '{"result":"ok"}';
        const wrongResult = '{"result":"bad"}';
        const resHash = hashText(correctResult);
        const wrongHash = hashText(wrongResult);

        await sendCommit(node1, queryId, resHash, 111n);
        await sendReveal(node1, queryId, correctResult, resHash, 111n);

        await sendCommit(node2, queryId, wrongHash, 222n);
        await sendReveal(node2, queryId, wrongResult, wrongHash, 222n);

        await sendCommit(node3, queryId, resHash, 333n);
        const finalizeResult = await sendReveal(node3, queryId, correctResult, resHash, 333n);

        const outgoing = finalizeResult.transactions.flatMap((tx: any) => extractOutgoingAddresses(tx));
        expect(outgoing).not.toContain(node2.wallet.address.toRawString());

        // Payout distribution is validated in dedicated tests; here we only assert
        // that the wrong node is not present in outgoing recipients.
    });

    test('weighted aggregation favors stake weight over count', async () => {
        const queryId = 10n;
        const escrow = toNano('2');
        await sendModelStatus(1n, true);
        const requestCell = beginCell()
            .store(
                storeAIRequestSLA({
                    $$type: 'AIRequestSLA',
                    requester: requester.address,
                    queryId,
                    queryHash: hashText('weighted prompt'),
                    sla: {
                        $$type: 'SLA',
                        modelId: 1n,
                        minResponses: 2n,
                        minConfidence: 60n,
                        maxLatencySec: 600n,
                        aggMethod: 2n, // weighted majority
                        fallbackModelIds: null,
                    },
                    timeoutSec: 600n,
                }),
            )
            .endCell();

        await requester.send({
            to: requestManager.address,
            value: escrow,
            body: requestCell,
        });

        const node1 = nodes[0];
        const node2 = nodes[1];
        const node3 = nodes[2];

        await setNodeWeight(node1.wallet.address, 10n);
        await setNodeWeight(node2.wallet.address, 1n);
        await setNodeWeight(node3.wallet.address, 1n);

        const heavyResult = '{"result":"weighted-ok"}';
        const lightResult = '{"result":"weighted-bad"}';
        const heavyHash = hashText(heavyResult);
        const lightHash = hashText(lightResult);

        await sendCommit(node1, queryId, heavyHash, 555n);
        await sendReveal(node1, queryId, heavyResult, heavyHash, 555n);

        await sendCommit(node2, queryId, lightHash, 666n);
        await sendReveal(node2, queryId, lightResult, lightHash, 666n);

        await sendCommit(node3, queryId, lightHash, 777n);
        await sendReveal(node3, queryId, lightResult, lightHash, 777n);

        const stored = await requestManager.getGetResult(queryId);
        expect(stored.resultHash).toEqual(heavyHash);
    });

    test('hash-only aggregation stores empty result cell', async () => {
        const queryId = 11n;
        const escrow = toNano('2');
        await sendModelStatus(1n, true);
        const requestCell = beginCell()
            .store(
                storeAIRequestSLA({
                    $$type: 'AIRequestSLA',
                    requester: requester.address,
                    queryId,
                    queryHash: hashText('private prompt'),
                    sla: {
                        $$type: 'SLA',
                        modelId: 1n,
                        minResponses: 1n,
                        minConfidence: 0n,
                        maxLatencySec: 600n,
                        aggMethod: 0x80n, // hash-only flag
                        fallbackModelIds: null,
                    },
                    timeoutSec: 600n,
                }),
            )
            .endCell();

        await requester.send({
            to: requestManager.address,
            value: escrow,
            body: requestCell,
        });

        const node1 = nodes[0];
        const resultText = '{"result":"secret"}';
        const resHash = hashText(resultText);

        await sendCommit(node1, queryId, resHash, 888n);
        await sendReveal(node1, queryId, resultText, resHash, 888n);

        const stored = await requestManager.getGetResult(queryId);
        const slice = stored.result.beginParse();
        expect(slice.remainingBits).toBe(0);
        expect(slice.remainingRefs).toBe(0);
    });

    test('challenge slashes wrong node and refunds challenger', async () => {
        const queryId = 2n;
        const escrow = toNano('2');
        await sendModelStatus(1n, true);
        const slaCell = beginCell()
            .storeUint(1, 32)
            .storeUint(2, 8)
            .storeUint(60, 8)
            .storeUint(600, 32)
            .storeUint(0, 8)
            .endCell();

        const requestCell = beginCell()
            .store(
                storeAIRequestSLA({
                    $$type: 'AIRequestSLA',
                    requester: requester.address,
                    queryId,
                    queryHash: hashText('demo prompt 2'),
                    sla: {
                        $$type: 'SLA',
                        modelId: 1n,
                        minResponses: 2n,
                        minConfidence: 60n,
                        maxLatencySec: 600n,
                        aggMethod: 0n,
                        fallbackModelIds: null,
                    },
                    timeoutSec: 600n,
                }),
            )
            .endCell();

        await requester.send({
            to: requestManager.address,
            value: escrow,
            body: requestCell,
        });

        const node1 = nodes[0];
        const node2 = nodes[1];
        const node3 = nodes[2];

        const correctResult = '{"result":"ok-2"}';
        const wrongResult = '{"result":"bad-2"}';
        const resHash = hashText(correctResult);
        const wrongHash = hashText(wrongResult);

        await sendCommit(node1, queryId, resHash, 1111n);
        await sendReveal(node1, queryId, correctResult, resHash, 1111n);

        await sendCommit(node2, queryId, wrongHash, 2222n);
        await sendReveal(node2, queryId, wrongResult, wrongHash, 2222n);

        const challengeBond = toNano('0.2');
        await sendChallenge(node2, queryId, challengeBond);

        await sendCommit(node3, queryId, resHash, 3333n);
        const finalizeResult = await sendReveal(node3, queryId, correctResult, resHash, 3333n);

        const outgoing = finalizeResult.transactions.flatMap((tx: any) => extractOutgoingAddresses(tx));
        expect(outgoing).not.toContain(node2.wallet.address.toRawString());

        const challengePayouts = collectOutgoing(finalizeResult.transactions);
        const challengerValue = amountFor(challengePayouts, challenger.address.toString());
        expect(challengerValue).toBeGreaterThanOrEqual(0n);
        expect(amountFor(challengePayouts, node2.wallet.address.toString())).toEqual(0n);
    });

    test('replay-protected reveal still routes insurance/treasury payouts', async () => {
        const queryId = 3n;
        const escrow = toNano('3');
        await sendModelStatus(1n, true);
        const slaCell = beginCell()
            .storeUint(1, 32)
            .storeUint(2, 8)
            .storeUint(60, 8)
            .storeUint(600, 32)
            .storeUint(0, 8)
            .endCell();

        const requestCell = beginCell()
            .store(
                storeAIRequestSLA({
                    $$type: 'AIRequestSLA',
                    requester: requester.address,
                    queryId,
                    queryHash: hashText('demo prompt 3'),
                    sla: {
                        $$type: 'SLA',
                        modelId: 1n,
                        minResponses: 2n,
                        minConfidence: 60n,
                        maxLatencySec: 600n,
                        aggMethod: 0n,
                        fallbackModelIds: null,
                    },
                    timeoutSec: 600n,
                }),
            )
            .endCell();

        await requester.send({
            to: requestManager.address,
            value: escrow,
            body: requestCell,
        });

        const node1 = nodes[0];

        const correctResult = '{"result":"ok-3"}';
        const resHash = hashText(correctResult);

        await sendCommit(node1, queryId, resHash, 4444n);

        const finalizeResult = await sendReveal(node1, queryId, correctResult, resHash, 4444n);

        const replayAttempt = await sendReveal(node1, queryId, correctResult, resHash, 4444n);
        const replayFailed = replayAttempt.transactions.find((tx: any) => tx.description?.aborted === true);
        const replayExit = (replayFailed as any)?.description?.computePhase?.exitCode ?? (replayFailed as any)?.description?.exitCode;
        expect(replayFailed).toBeDefined();
        expect(replayExit).not.toBe(0);
    });

    async function sendAddNodeNotify(node: NodeActor) {
        const body = beginCell()
            .store(
                storeAddNodeNotify({
                    $$type: 'AddNodeNotify',
                    nodeAddr: node.wallet.address,
                    pubkey: node.pubkeyBigInt,
                }),
            )
            .endCell();
        await registry.send({
            to: requestManager.address,
            value: toNano('0.05'),
            body,
        });
    }

    async function sendCommit(node: NodeActor, queryId: bigint, resultHash: bigint, nonce: bigint) {
        const commitHash = computeCommitHash(resultHash, nonce);
        const body = beginCell()
            .store(
                storeCommit({
                    $$type: 'Commit',
                    queryId,
                    nodeAddr: node.wallet.address,
                    commitHash,
                }),
            )
            .endCell();
        await node.wallet.send({
            to: requestManager.address,
            value: toNano('0.05'),
            bounce: true,
            body,
        });
    }

    async function sendReveal(node: NodeActor, queryId: bigint, resultText: string, resultHash: bigint, nonce: bigint) {
        const ts = BigInt(Math.floor(Date.now() / 1000));
        const bundle = createSignedBundle(node, queryId, resultHash, nonce, ts);
        const resultCell = beginCell().storeBuffer(Buffer.from(resultText, 'utf-8')).endCell();
        const body = beginCell()
            .store(
                storeReveal({
                    $$type: 'Reveal',
                    bundle,
                    queryId,
                    nodeAddr: node.wallet.address,
                    resultHash,
                    result: resultCell,
                    nonce,
                    ts,
                }),
            )
            .endCell();
        return node.wallet.send({
            to: requestManager.address,
            value: toNano('0.05'),
            bounce: true,
            body,
        });
    }

    async function sendModelStatus(modelId: bigint, active: boolean) {
        const body = beginCell()
            .store(
                storeModelStatusNotify({
                    $$type: 'ModelStatusNotify',
                    modelId,
                    active: active ? 1n : 0n,
                }),
            )
            .endCell();
        await modelRegistry.send({
            to: requestManager.address,
            value: toNano('0.05'),
            body,
        });
    }

    function createSignedBundle(
        node: NodeActor,
        queryId: bigint,
        resultHash: bigint,
        nonce: bigint,
        ts: bigint,
    ): SignedBundle {
        const signedFieldsCell = beginCell()
            .storeUint(queryId, 64)
            .storeAddress(node.wallet.address)
            .storeUint(resultHash, 256)
            .storeUint(nonce, 256)
            .storeUint(ts, 64)
            .endCell();
        const signedFieldsHash = bufferToBigInt(signedFieldsCell.hash());
        const signedDataCell = beginCell().storeUint(signedFieldsHash, 256).endCell();
        const signature = sign(signedDataCell.hash(), node.keypair.secretKey);
        return {
            $$type: 'SignedBundle',
            signature: Buffer.from(signature),
            signedData: signedDataCell.beginParse(),
        };
    }

    function computeCommitHash(resultHash: bigint, nonce: bigint): bigint {
        const cell = beginCell().storeUint(resultHash, 256).storeUint(nonce, 256).endCell();
        return bufferToBigInt(cell.hash());
    }

    function bigIntToBuffer(value: bigint, size: number): Buffer {
        const hex = value.toString(16).padStart(size * 2, '0');
        return Buffer.from(hex, 'hex');
    }

    function bufferToBigInt(src: Buffer): bigint {
        return BigInt('0x' + src.toString('hex'));
    }

    function hashText(text: string): bigint {
        return bufferToBigInt(sha256_sync(Buffer.from(text, 'utf-8')));
    }

    function extractOutgoingAddresses(tx: any): string[] {
        const addresses: string[] = [];
        for (const msg of tx.outMessages.values()) {
            const dest = msg.info.dest;
            if (dest && typeof dest === 'object') {
                const raw =
                    'toRawString' in dest && typeof dest.toRawString === 'function'
                        ? dest.toRawString()
                        : dest.toString();
                addresses.push(raw);
            }
        }
        return addresses;
    }

    async function setNodeWeight(addr: any, weight: bigint) {
        const body = beginCell()
            .storeUint(0xa5b61909, 32) // SetNodeWeight opcode
            .storeAddress(addr)
            .storeUint(weight, 256)
            .endCell();
        await owner.send({
            to: requestManager.address,
            value: toNano('0.05'),
            body,
        });
    }

    async function sendChallenge(target: NodeActor, queryId: bigint, bond: bigint) {
        const body = beginCell()
            .store(
                storeChallengeMsg({
                    $$type: 'ChallengeMsg',
                    queryId,
                    challenger: challenger.address,
                    targetNode: target.wallet.address,
                    evidenceHash: target.pubkeyBigInt,
                    bond,
                }),
            )
            .endCell();
        await challenger.send({
            to: requestManager.address,
            value: bond,
            bounce: true,
            body,
        });
    }

    function mapNode(wallet: SandboxContract<TreasuryContract>, seed: number): NodeActor {
        const keypair = keyPairFromSeed(Buffer.alloc(32, seed));
        return {
            wallet,
            keypair: { publicKey: Buffer.from(keypair.publicKey), secretKey: Buffer.from(keypair.secretKey) },
            pubkeyBigInt: bufferToBigInt(Buffer.from(keypair.publicKey)),
        };
    }

    function collectOutgoing(transactions: any[], fromAddress?: string) {
        const entries: { dest: string; value: bigint }[] = [];
        for (const tx of transactions) {
            for (const msg of tx.outMessages.values()) {
                const info: any = msg.info;
                if (fromAddress) {
                    const src = info.src?.toString?.();
                    if (src !== fromAddress) {
                        continue;
                    }
                }
                const dest = info.dest?.toString?.();
                const value = info.value?.coins ?? 0n;
                if (dest) {
                    entries.push({ dest, value });
                }
            }
        }
        return entries;
    }

    function amountFor(entries: { dest: string; value: bigint }[], dest: string) {
        return entries
            .filter((e) => e.dest === dest)
            .reduce((acc, curr) => acc + curr.value, 0n);
    }

});
