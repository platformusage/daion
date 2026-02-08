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

const shouldRun = process.env.FUZZ_MODE === '1';
const fuzzTest = shouldRun ? test : test.skip;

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

describe('RequestManagerV2 random scenarios (fuzz)', () => {
    let registry: SandboxContract<TreasuryContract>;
    let modelRegistry: SandboxContract<TreasuryContract>;
    let challenger: SandboxContract<TreasuryContract>;
    let requestManager: SandboxContract<RequestManagerV2>;

    fuzzTest('random commit/reveal/challenge flows', async () => {
        const seed = Number(process.env.FUZZ_SEED ?? '1');
        const scenarios = Number(process.env.FUZZ_SCENARIOS ?? '8');
        const rng = createRng(seed);

        const blockchain = await Blockchain.create();
        const owner = await blockchain.treasury('owner');
        registry = await blockchain.treasury('registry');
        const requester = await blockchain.treasury('requester');
        challenger = await blockchain.treasury('challenger');
        modelRegistry = await blockchain.treasury('model-registry');
        const nodeWallet1 = await blockchain.treasury('node-1');
        const nodeWallet2 = await blockchain.treasury('node-2');
        const nodeWallet3 = await blockchain.treasury('node-3');

        const nodes = [
            mapNode(nodeWallet1, 1),
            mapNode(nodeWallet2, 2),
            mapNode(nodeWallet3, 3),
        ];

        const rmContract = await RequestManagerV2.fromInit(owner.address, modelRegistry.address, registry.address);
        requestManager = blockchain.openContract(rmContract);
        await owner.send({
            to: requestManager.address,
            value: toNano('10'),
            init: requestManager.init,
            body: null,
        });
        const deployedState = await blockchain.getContract(requestManager.address);
        if (deployedState.accountState?.type !== 'active') {
            throw new Error(`requestManager not active after deploy (state=${deployedState.accountState?.type})`);
        }
        const expectedCodeHash = rmContract.init?.code?.hash?.().toString('hex');
        const actualCode = (deployedState.accountState as any)?.state?.code;
        const actualCodeHash = actualCode?.hash?.().toString?.('hex');
        if (expectedCodeHash && actualCodeHash && expectedCodeHash !== actualCodeHash) {
            throw new Error(`requestManager code hash mismatch (expected=${expectedCodeHash}, actual=${actualCodeHash})`);
        }

        for (const node of nodes) {
            const addRes = await sendAddNodeNotify(node);
            assertNotAborted(
                addRes,
                `add-node node=${node.wallet.address.toString()}`,
                requestManager.address.toString(),
            );
        }
        await sendModelStatus(1n, true);

        for (let i = 0; i < scenarios; i += 1) {
            const queryId = BigInt(1000 + i);
            const escrow = BigInt(100_000_000) * BigInt(randInt(rng, 1, 30)); // 0.1..3.0 TON
            await owner.send({
                to: requestManager.address,
                value: toNano('0.5'),
                body: null,
            });

            const requestCell = beginCell()
                .store(
                    storeAIRequestSLA({
                        $$type: 'AIRequestSLA',
                        requester: requester.address,
                        queryId,
                        queryHash: hashText(`fuzz-${seed}-${i}`),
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

            const correctResult = `{"result":"ok-${i}"}`;
            const wrongResult = `{"result":"bad-${i}"}`;
            const correctHash = hashText(correctResult);
            const wrongHash = hashText(wrongResult);

            const wrongIndex = randInt(rng, 0, 2) === 0 ? -1 : randInt(rng, 0, 2);

            const nodeResults = nodes.map((node, idx) => ({
                node,
                isWrong: idx === wrongIndex,
                result: idx === wrongIndex ? wrongResult : correctResult,
                hash: idx === wrongIndex ? wrongHash : correctHash,
                nonce: BigInt((i + 1) * 1_000_000 + idx * 1000 + randInt(rng, 1, 999)),
            }));

            for (const entry of nodeResults) {
                const commitRes = await sendCommit(entry.node, queryId, entry.hash, entry.nonce);
                assertNotAborted(
                    commitRes,
                    `commit qid=${queryId} node=${entry.node.wallet.address.toString()}`,
                    requestManager.address.toString(),
                );
            }

            const revealOrder: typeof nodeResults = [];
            const correctNodes = nodeResults.filter((n) => !n.isWrong);
            revealOrder.push(correctNodes[0]);
            if (wrongIndex >= 0) {
                revealOrder.push(nodeResults[wrongIndex]);
            }
            revealOrder.push(correctNodes[1]);

            let finalizeResult: any | null = null;
            let challengeBond: bigint | null = null;
            for (let r = 0; r < revealOrder.length; r += 1) {
                const entry = revealOrder[r];
                const res = await sendReveal(entry.node, queryId, entry.result, entry.hash, entry.nonce);
                assertNotAborted(
                    res,
                    `reveal qid=${queryId} node=${entry.node.wallet.address.toString()} idx=${r}`,
                    requestManager.address.toString(),
                );
                if (entry.isWrong) {
                    challengeBond = toNano('0.2');
                    const challengeRes = await sendChallenge(entry.node, queryId, challengeBond);
                    assertNotAborted(
                        challengeRes,
                        `challenge qid=${queryId} target=${entry.node.wallet.address.toString()}`,
                        requestManager.address.toString(),
                    );
                }
                if (r === revealOrder.length - 1) {
                    finalizeResult = res;
                }
            }

            if (finalizeResult) {
                const payouts = collectOutgoing(finalizeResult.transactions, requestManager.address.toString());
                const nodeAddresses = new Set(nodeResults.map((n) => n.node.wallet.address.toString()));
                const providerPayouts = payouts.filter((p) => p.dest && nodeAddresses.has(p.dest));
                if (wrongIndex >= 0 && providerPayouts.length > 0) {
                    const wrongAddr = nodeResults[wrongIndex].node.wallet.address.toString();
                    expect(providerPayouts.some((p) => p.dest === wrongAddr)).toBe(false);
                }
            }

            const finished = await requestManager.getIsFinished(queryId);
            if (!finished) {
                const reqInfo = await requestManager.getGetRequestInfoView(queryId);
                const result = await requestManager.getGetResult(queryId);
                throw new Error(
                    `query ${queryId} not finished (status=${reqInfo.status}, resultFound=${result.found}, wrongIndex=${wrongIndex})`,
                );
            }
            expect(finished).toBe(true);
        }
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
        return registry.send({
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
        return node.wallet.send({
            to: requestManager.address,
            value: toNano('0.2'),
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
            value: toNano('0.2'),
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
        return challenger.send({
            to: requestManager.address,
            value: bond,
            bounce: true,
            body,
        });
    }

    function assertNotAborted(res: any, label: string, expectedDest?: string) {
        const aborted = res.transactions?.find((tx: any) => {
            if (!tx.description?.aborted) {
                return false;
            }
            if (!expectedDest) {
                return true;
            }
            const dest = tx.inMessage?.info?.dest?.toString?.();
            return dest === expectedDest;
        });
        if (!aborted) {
            return;
        }
        const info = aborted.inMessage?.info;
        const dest = info?.dest?.toString?.();
        const src = info?.src?.toString?.();
        const msgType = info?.type;
        const body = aborted.inMessage?.body;
        let op: number | null = null;
        if (body) {
            try {
                const slice = body.beginParse();
                if (slice.remainingBits >= 32) {
                    op = Number(slice.loadUint(32));
                }
            } catch {
                op = null;
            }
        }
        const computeExit = aborted.description?.computePhase?.exitCode;
        const actionExit = aborted.description?.actionPhase?.resultCode;
        const legacyExit = aborted.description?.exitCode;
        const exitCode = computeExit ?? legacyExit ?? actionExit;
        throw new Error(
            `tx aborted (${label}) exit=${exitCode ?? 'unknown'} compute=${computeExit ?? 'n/a'} action=${actionExit ?? 'n/a'} dest=${dest ?? 'unknown'} src=${src ?? 'unknown'} op=${op ?? 'unknown'} type=${msgType ?? 'unknown'}`,
        );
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
