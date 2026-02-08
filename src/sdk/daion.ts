// 🔹 PR6 — Events + SDK-обёртки (контракты + TypeScript SDK)
import {
    Address,
    beginCell,
    Cell,
    ContractProvider,
    Sender,
    toNano,
} from '@ton/core';
import { sha256_sync } from '@ton/crypto';
import {
    RequestManagerV2,
    SignedBundle,
} from '../../build/RequestManagerV2/RequestManagerV2_RequestManagerV2';
import { ModelRegistry } from '../../build/ModelRegistry/ModelRegistry_ModelRegistry';
import { NodeRegistryV2 } from '../../build/NodeRegistryV2/NodeRegistryV2_NodeRegistryV2';
import { DaionRegistry } from '../../build/DaionRegistry/DaionRegistry_DaionRegistry';

export type CreateRequestParams = {
    queryId: bigint;
    requester: Address;
    queryHash: bigint;
    sla: {
        modelId: bigint;
        minResponses: bigint;
        minConfidence: bigint;
        maxLatencySec: bigint;
        aggMethod?: bigint;
        fallbackModelIds?: bigint[];
    };
    timeoutSec: bigint;
    value?: bigint;
};

export type CommitPayload = {
    resultCell: Cell;
    resultHash: bigint;
    commitHash: bigint;
    nonce: bigint;
};

export const AGG_METHODS = {
    COUNT_MAJORITY: 0n,
    COUNT_SUPERMAJORITY: 1n,
    WEIGHTED_MAJORITY: 2n,
    WEIGHTED_SUPERMAJORITY: 3n,
} as const;

export const AGG_FLAG_HASH_ONLY = 0x80n;

export function buildAggMethod(params: { method?: bigint; hashOnly?: boolean }) {
    const base = params.method ?? AGG_METHODS.COUNT_MAJORITY;
    return params.hashOnly ? (base | AGG_FLAG_HASH_ONLY) : base;
}

const REQUEST_STATUS_MAP: Record<number, string> = {
    0: 'Pending',
    1: 'Committed',
    2: 'Revealed',
    3: 'Finalized',
    4: 'Expired',
    5: 'Challenged',
};

export const EVENT_SIGNATURES = {
    AIRequestCreated: 'AIRequestCreated(queryId:uint64,requester:address,modelId:uint32)',
    CommitReceived: 'CommitReceived(queryId:uint64,nodeAddr:address)',
    RevealAccepted: 'RevealAccepted(queryId:uint64,nodeAddr:address)',
    ResultFinalized: 'ResultFinalized(queryId:uint64,modelId:uint32,nodeAddr:address,resultHash:uint256)',
    ChallengeOpened: 'ChallengeOpened(queryId:uint64,challenger:address,targetNode:address)',
    ChallengeResolved: 'ChallengeResolved(queryId:uint64,success:uint8)',
    NodeSlashed: 'NodeSlashed(nodeAddr:address,amount:coins,reason:uint32)',
    ProposalExecuted: 'ProposalExecuted(id:uint64,kind:uint8)',
};

export async function createRequest(
    provider: ContractProvider,
    contract: RequestManagerV2,
    via: Sender,
    params: CreateRequestParams,
): Promise<void> {
    const { queryId, requester, queryHash, sla, timeoutSec } = params;
    
    // Validate parameters
    if (queryId <= 0n) {
        throw new Error('queryId must be positive');
    }
    if (timeoutSec <= 0n) {
        throw new Error('timeoutSec must be positive');
    }
    if (sla.modelId <= 0n || sla.modelId > 0xFFFFFFFFn) {
        throw new Error(`Invalid modelId: ${sla.modelId.toString()}`);
    }
    if (sla.minResponses <= 0n || sla.minResponses > 255n) {
        throw new Error(`Invalid minResponses: must be between 1 and 255, got ${sla.minResponses.toString()}`);
    }
    if (sla.minConfidence > 100n) {
        throw new Error(`Invalid minConfidence: must be between 0 and 100, got ${sla.minConfidence.toString()}`);
    }
    if (sla.maxLatencySec <= 0n) {
        throw new Error('maxLatencySec must be positive');
    }
    
    const agg = sla.aggMethod ?? 0n;
    if (agg < 0n || agg > 255n) {
        throw new Error(`Invalid aggMethod: must be between 0 and 255, got ${agg.toString()}`);
    }
    const value = params.value ?? toNano('2');
    const slaCell = buildSlaCell(sla);
    await contract.send(provider, via, { value, bounce: true }, {
        $$type: 'AIRequestSLA',
        requester,
        queryId,
        queryHash,
        sla: {
            $$type: 'SLA',
            modelId: sla.modelId,
            minResponses: sla.minResponses,
            minConfidence: sla.minConfidence,
            maxLatencySec: sla.maxLatencySec,
            aggMethod: agg,
            fallbackModelIds: slaCell,
        },
        timeoutSec,
    });
}

export async function getRequestStatus(
    provider: ContractProvider,
    contract: RequestManagerV2,
    queryId: bigint,
): Promise<string> {
    const info = await contract.getGetRequestInfoView(provider, queryId);
    return REQUEST_STATUS_MAP[Number(info.status)] ?? `Unknown(${info.status})`;
}

export async function getModel(
    provider: ContractProvider,
    contract: ModelRegistry,
    modelId: bigint,
) {
    return contract.getGetModel(provider, modelId);
}

export async function getNode(
    provider: ContractProvider,
    contract: NodeRegistryV2,
    nodeAddr: Address,
) {
    return contract.getGetNode(provider, nodeAddr);
}

export function buildCommitPayload(result: string | Cell, nonce: bigint): CommitPayload {
    if (nonce < 0n) {
        throw new Error('nonce must be non-negative');
    }
    const resultCell = typeof result === 'string'
        ? beginCell().storeBuffer(Buffer.from(result, 'utf-8')).endCell()
        : result;
    const slice = resultCell.beginParse();
    const remainingBytes = Math.ceil(slice.remainingBits / 8);
    if (remainingBytes === 0) {
        throw new Error('result cell is empty');
    }
    const body = slice.loadBuffer(remainingBytes);
    const resultHash = bufferToBigInt(sha256_sync(body));
    const nonceBuf = bigIntToBuffer(nonce, 32);
    const commitHash = bufferToBigInt(sha256_sync(Buffer.concat([bigIntToBuffer(resultHash, 32), nonceBuf])));
    return { resultCell, resultHash, commitHash, nonce };
}

export async function sendCommit(
    provider: ContractProvider,
    contract: RequestManagerV2,
    via: Sender,
    params: { queryId: bigint; nodeAddr: Address; commitHash: bigint; value?: bigint },
): Promise<void> {
    await contract.send(provider, via, { value: params.value ?? toNano('0.05'), bounce: true }, {
        $$type: 'Commit',
        queryId: params.queryId,
        nodeAddr: params.nodeAddr,
        commitHash: params.commitHash,
    });
}

export async function sendReveal(
    provider: ContractProvider,
    contract: RequestManagerV2,
    via: Sender,
    params: {
        queryId: bigint;
        nodeAddr: Address;
        resultHash: bigint;
        result: Cell;
        bundle: SignedBundle;
        nonce: bigint;
        ts: bigint;
        value?: bigint;
    },
): Promise<void> {
    await contract.send(provider, via, { value: params.value ?? toNano('0.05'), bounce: true }, {
        $$type: 'Reveal',
        bundle: params.bundle,
        queryId: params.queryId,
        nodeAddr: params.nodeAddr,
        resultHash: params.resultHash,
        result: params.result,
        nonce: params.nonce,
        ts: params.ts,
    });
}

export async function getConfig(
    provider: ContractProvider,
    contract: DaionRegistry,
) {
    return contract.getGetConfig(provider);
}

export function decodeRequestStatus(code: number): string {
    return REQUEST_STATUS_MAP[code] ?? `Unknown(${code})`;
}

function buildSlaCell(sla: CreateRequestParams['sla']): Cell | null {
    if (!sla.fallbackModelIds || sla.fallbackModelIds.length === 0) {
        return null;
    }
    // Validate fallback model IDs
    for (const modelId of sla.fallbackModelIds) {
        if (modelId <= 0n || modelId > 0xFFFFFFFFn) {
            throw new Error(`Invalid fallback model ID: ${modelId.toString()}`);
        }
    }
    let head: Cell | null = null;
    for (let i = sla.fallbackModelIds.length - 1; i >= 0; i -= 1) {
        head = beginCell().storeUint(sla.fallbackModelIds[i], 32).storeMaybeRef(head).endCell();
    }
    return head;
}

function bufferToBigInt(src: Buffer): bigint {
    return BigInt(`0x${src.toString('hex')}`);
}

function bigIntToBuffer(value: bigint, size: number): Buffer {
    const hex = value.toString(16).padStart(size * 2, '0');
    return Buffer.from(hex, 'hex');
}
