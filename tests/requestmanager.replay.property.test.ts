import { Blockchain, SandboxContract, TreasuryContract } from '@ton/sandbox';
import { beginCell, toNano } from '@ton/core';
import {
    RequestManagerV2,
    storeAIRequestSLA,
    storeAddNodeNotify,
    storeModelStatusNotify,
    storeCommit,
    storeReveal,
    SignedBundle,
} from '../build/RequestManagerV2_RequestManagerV2';
import { sha256_sync, sign, keyPairFromSeed } from '@ton/crypto';

type NodeActor = {
    wallet: SandboxContract<TreasuryContract>;
    keypair: { publicKey: Buffer; secretKey: Buffer };
    pubkeyBigInt: bigint;
};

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

describe('RequestManagerV2 replay-protection (property-based)', () => {
    let blockchain: Blockchain;
    let owner: SandboxContract<TreasuryContract>;
    let registry: SandboxContract<TreasuryContract>;
    let requester: SandboxContract<TreasuryContract>;
    let modelRegistry: SandboxContract<TreasuryContract>;
    let requestManager: SandboxContract<RequestManagerV2>;
    let node: NodeActor;

    beforeAll(async () => {
        blockchain = await Blockchain.create();
        owner = await blockchain.treasury('owner');
        registry = await blockchain.treasury('registry');
        requester = await blockchain.treasury('requester');
        modelRegistry = await blockchain.treasury('model-registry');
        const nodeWallet1 = await blockchain.treasury('node-1');

        node = mapNode(nodeWallet1, 1);

        const rmContract = await RequestManagerV2.fromInit(owner.address, modelRegistry.address, registry.address);
        requestManager = blockchain.openContract(rmContract);
        await owner.send({
            to: requestManager.address,
            value: toNano('2'),
            init: requestManager.init,
            body: null,
        });

        await sendAddNodeNotify(node);
        await sendModelStatus(1n, true);
    });

    test('duplicate reveal with same nonce is rejected', async () => {
        const seed = Number(process.env.PROP_SEED ?? '4242');
        const samples = Number(process.env.PROP_SAMPLES ?? '10');
        const rng = createRng(seed);

        for (let i = 0; i < samples; i += 1) {
            const queryId = BigInt(10_000 + i);
            const escrow = toNano('1');
            const requestCell = beginCell()
                .store(
                    storeAIRequestSLA({
                        $$type: 'AIRequestSLA',
                        requester: requester.address,
                        queryId,
                        queryHash: hashText(`replay-${i}`),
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

            const nonce = BigInt(randInt(rng, 1, 1_000_000_000));
            const resultText = `{"result":"ok-${i}"}`;
            const resHash = hashText(resultText);

            await sendCommit(node, queryId, resHash, nonce);
            await sendReveal(node, queryId, resultText, resHash, nonce);

            const replay = await sendReveal(node, queryId, resultText, resHash, nonce);
            const exitCode = getAbortedExitCode(replay, requestManager.address.toString());
            expect(exitCode).not.toBeNull();
            expect(exitCode).not.toBe(0);
        }
    });

    async function sendAddNodeNotify(n: NodeActor) {
        const body = beginCell()
            .store(
                storeAddNodeNotify({
                    $$type: 'AddNodeNotify',
                    nodeAddr: n.wallet.address,
                    pubkey: n.pubkeyBigInt,
                }),
            )
            .endCell();
        await registry.send({
            to: requestManager.address,
            value: toNano('0.05'),
            body,
        });
    }

    async function sendCommit(n: NodeActor, queryId: bigint, resultHash: bigint, nonce: bigint) {
        const commitHash = computeCommitHash(resultHash, nonce);
        const body = beginCell()
            .store(
                storeCommit({
                    $$type: 'Commit',
                    queryId,
                    nodeAddr: n.wallet.address,
                    commitHash,
                }),
            )
            .endCell();
        await n.wallet.send({
            to: requestManager.address,
            value: toNano('0.05'),
            bounce: true,
            body,
        });
    }

    async function sendReveal(n: NodeActor, queryId: bigint, resultText: string, resultHash: bigint, nonce: bigint) {
        const ts = BigInt(Math.floor(Date.now() / 1000));
        const bundle = createSignedBundle(n, queryId, resultHash, nonce, ts);
        const resultCell = beginCell().storeBuffer(Buffer.from(resultText, 'utf-8')).endCell();
        const body = beginCell()
            .store(
                storeReveal({
                    $$type: 'Reveal',
                    bundle,
                    queryId,
                    nodeAddr: n.wallet.address,
                    resultHash,
                    result: resultCell,
                    nonce,
                    ts,
                }),
            )
            .endCell();
        return n.wallet.send({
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
        n: NodeActor,
        queryId: bigint,
        resultHash: bigint,
        nonce: bigint,
        ts: bigint,
    ): SignedBundle {
        const signedFieldsCell = beginCell()
            .storeUint(queryId, 64)
            .storeAddress(n.wallet.address)
            .storeUint(resultHash, 256)
            .storeUint(nonce, 256)
            .storeUint(ts, 64)
            .endCell();
        const signedFieldsHash = bufferToBigInt(signedFieldsCell.hash());
        const signedDataCell = beginCell().storeUint(signedFieldsHash, 256).endCell();
        const signature = sign(signedDataCell.hash(), n.keypair.secretKey);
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

    function mapNode(wallet: SandboxContract<TreasuryContract>, seed: number): NodeActor {
        const keypair = keyPairFromSeed(Buffer.alloc(32, seed));
        return {
            wallet,
            keypair: { publicKey: Buffer.from(keypair.publicKey), secretKey: Buffer.from(keypair.secretKey) },
            pubkeyBigInt: bufferToBigInt(Buffer.from(keypair.publicKey)),
        };
    }
});
