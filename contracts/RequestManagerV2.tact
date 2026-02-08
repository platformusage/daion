// RequestManagerV2.tact (recreated end-to-end)

message(0x32d4976f) SLA {
    modelId: Int as uint32;
    minResponses: Int as uint8;
    minConfidence: Int as uint8;
    maxLatencySec: Int as uint32;
    aggMethod: Int as uint8;
    fallbackModelIds: Cell?;
}

message(0xc8509b1b) AIRequestSLA {
    requester: Address;
    queryId: Int as uint64;
    queryHash: Int as uint256;
    sla: SLA;
    timeoutSec: Int as uint32;
}

message(0x41613f20) Commit { queryId: Int as uint64; nodeAddr: Address; commitHash: Int as uint256; }
message(0xf7981f0f) Reveal { queryId: Int as uint64; nodeAddr: Address; resultHash: Int as uint256; result: Cell; nonce: Int as uint256; ts: Int as uint64; bundle: SignedBundle; }
message(0xa598808d) AddNodeNotify { nodeAddr: Address; pubkey: Int as uint256; }
message(0x9b40c839) SlashNode { nodeAddr: Address; amount: Int as coins; reason: Int as uint32; }
message(0xb9e51ee0) ResultReady { queryId: Int as uint64; resultHash: Int as uint256; result: Cell; }
message(0xc8222508) CancelRequest { queryId: Int as uint64; }
message(0x75bb12c2) TriggerFallback { queryId: Int as uint64; }
message(0x3daa42ba) ModelStatusNotify { modelId: Int as uint32; active: Int as uint8; }
message(0xa542107f) ChallengeMsg { queryId: Int as uint64; challenger: Address; targetNode: Address; evidenceHash: Int as uint256; bond: Int as coins; }
message(0xdf30f2fe) ResolveChallenge { queryId: Int as uint64; success: Int as uint8; }

message(0x201228f1) AIRequestCreated { queryId: Int as uint64; requester: Address; modelId: Int as uint32; }
message(0x905833d2) CommitReceived { queryId: Int as uint64; nodeAddr: Address; }
message(0xd2018e03) RevealAccepted { queryId: Int as uint64; nodeAddr: Address; }
message(0x7e52bac8) ResultFinalized { queryId: Int as uint64; modelId: Int as uint32; nodeAddr: Address; resultHash: Int as uint256; }
message(0x1e288354) ChallengeOpened { queryId: Int as uint64; challenger: Address; targetNode: Address; }
message(0x4b7cee8b) ChallengeResolved { queryId: Int as uint64; success: Int as uint8; }
message(0x1ff8b9f6) FallbackTriggered { queryId: Int as uint64; modelId: Int as uint32; fallbackIndex: Int as uint16; }

message(0x6691653d) SetCircuitBreaker { active: Int as uint8; reason: Int as uint32; }
message(0xc135f69f) SetRpcHealth { healthy: Int as uint8; reason: Int as uint32; }
message(0xb0bf42ec) RpcHealthNotify { healthy: Int as uint8; reason: Int as uint32; }
message(0x3fde93a4) SetTokenomics { providersPct: Int as uint8; treasuryPct: Int as uint8; burnPct: Int as uint8; rebatePct: Int as uint8; insurancePct: Int as uint8; }
message(0xdc783a2c) TokenomicsNotify { providersPct: Int as uint8; treasuryPct: Int as uint8; burnPct: Int as uint8; rebatePct: Int as uint8; insurancePct: Int as uint8; }
message(0xa5b61909) SetNodeWeight { nodeAddr: Address; weight: Int as uint256; }
message(0x6fcf2a32) NodeWeightNotify { nodeAddr: Address; weight: Int as uint256; }
message(0xe286da87) SetEconomicsManager { econ: Address; }
message(0x4f4bf4fd) SetStakingPool { pool: Address; }
message(0xc426e58b) SetInsurancePool { pool: Address; }
message(0x8f5e7c10) SetNodeRegistry { registry: Address; }
message(0xc66a3fbf) SlashStake { staker: Address; amount: Int as coins; }

struct RequestRecord {
    found: Bool;
    requester: Address;
    slaCell: Cell;
    escrow: Int as coins;
    status: Int as uint8;
    createdAt: Int as uint64;
    deadline: Int as uint64;
    currentModelId: Int as uint32;
    fallbackIndex: Int as uint16;
}

struct RevealCollection { count: Int as uint32; nodes: Cell?; payloads: Cell?; }
struct Winners { count: Int as uint32; nodes: Cell?; }
struct RevealLookup { found: Bool; resultHash: Int as uint256; payload: Cell; }
struct CommitLookup { found: Bool; commitHash: Int as uint256; }
struct ParsedSLAInfo { modelId: Int as uint32; minResponses: Int as uint8; minConfidence: Int as uint8; maxLatency: Int as uint32; aggMethod: Int as uint8; fallbacks: Cell?; }
struct AggregatedResult { found: Bool; resultHash: Int as uint256; result: Cell; }
struct ResultLookup { found: Bool; resultHash: Int as uint256; result: Cell; }
struct RequestUpdateResult { head: Cell?; updated: Bool; }
struct FallbackLookup { found: Bool; value: Int as uint32; }
struct ChallengeRecord { found: Bool; challenger: Address; target: Address; bond: Int as coins; evidenceHash: Int as uint256; resolved: Bool; success: Bool; }
struct ChallengeUpdateResult { head: Cell?; found: Bool; }
struct NodeKey { found: Bool; pubkey: Int as uint256; }
struct RequestManagerLinks { owner: Address; modelRegistry: Address; nodeRegistry: Address; economicsManager: Address; stakingPool: Address; insurancePool: Address; }

const STATUS_PENDING: Int = 0;
const STATUS_COMMITTED: Int = 1;
const STATUS_REVEALED: Int = 2;
const STATUS_FINALIZED: Int = 3;
const STATUS_EXPIRED: Int = 4;
const STATUS_CHALLENGED: Int = 5;

const ERR_MIN_FEE: Int = 5001;
const ERR_UNKNOWN_Q: Int = 5002;
const ERR_COMMIT_MISMATCH: Int = 5003;
const ERR_BAD_SIG: Int = 5004;
const ERR_NOT_REGISTRY: Int = 5005;
const ERR_BAD_REQUESTER: Int = 5006;
const ERR_REQUEST_EXPIRED: Int = 5007;
const ERR_BAD_BOND: Int = 5008;
const ERR_ALREADY_FINALIZED: Int = 5009;
const ERR_INACTIVE_MODEL: Int = 5010;
const ERR_CHALLENGE_ACTIVE: Int = 5011;
const ERR_NO_REVEAL: Int = 5012;
const ERR_UNKNOWN_CHALLENGE: Int = 5013;
const ERR_ALREADY_RESOLVED: Int = 5014;
const ERR_NOT_OWNER: Int = 5015;
const ERR_ALREADY_COMMITTED: Int = 5016;
const ERR_BAD_SENDER: Int = 5017;
const ERR_PAUSED: Int = 5018;
const ERR_NONCE_REPLAY: Int = 5019;

const RESULT_REBATE: Int = 10_000_000;
const BURN_ADDRESS: Address = address("EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAM9c");

const AGG_COUNT_MAJORITY: Int = 0;
const AGG_COUNT_SUPERMAJORITY: Int = 1;
const AGG_WEIGHTED_MAJORITY: Int = 2;
const AGG_WEIGHTED_SUPERMAJORITY: Int = 3;
const AGG_MODE_MASK: Int = 0x0F;
const AGG_FLAG_HASH_ONLY: Int = 0x80;

inline fun hashCommit(resHash: Int, nonce: Int): Int {
    let c = beginCell().storeUint(resHash, 256).storeUint(nonce, 256).endCell();
    return c.hash();
}

inline fun computeSignedHash(qid: Int, nodeAddr: Address, resultHash: Int, nonce: Int, ts: Int): Int {
    return beginCell()
        .storeUint(qid, 64)
        .storeAddress(nodeAddr)
        .storeUint(resultHash, 256)
        .storeUint(nonce, 256)
        .storeUint(ts, 64)
        .endCell()
        .hash();
}

inline fun extractSignedHash(data: Slice): Int {
    // signedData expected to store 256-bit hash as the first field
    let s = data;
    return s.loadUint(256);
}

inline fun parseSLA(cell: Cell): ParsedSLAInfo {
    let s = cell.beginParse();
    let first = s.loadUint(32);
    let modelId = first;
    if (first == 0x32d4976f) { // SLA message header
        modelId = s.loadUint(32);
    }
    let minResp = s.loadUint(8);
    let minConf = s.loadUint(8);
    let maxLat = s.loadUint(32);
    let agg = s.loadUint(8);
    let fallbacks = s.loadMaybeRef();
    return ParsedSLAInfo { modelId, minResponses: minResp, minConfidence: minConf, maxLatency: maxLat, aggMethod: agg, fallbacks };
}

inline fun aggMode(method: Int): Int {
    return method & AGG_MODE_MASK;
}

inline fun aggHashOnly(method: Int): Bool {
    return method >= AGG_FLAG_HASH_ONLY;
}

inline fun effectiveMinConfidence(mode: Int, minConf: Int): Int {
    if (minConf > 0) { return minConf; }
    if (mode == AGG_COUNT_SUPERMAJORITY || mode == AGG_WEIGHTED_SUPERMAJORITY) { return 67; }
    return 0;
}

inline fun getFallbackModel(cursor: Cell?, idx: Int): FallbackLookup {
    if (cursor == null) { return FallbackLookup { found: false, value: 0 }; }
    let slice = cursor!!.beginParse();
    let prev = slice.loadMaybeRef();
    let entryRef = slice.loadRef();
    let entry = entryRef.beginParse();
    let modelId = entry.loadUint(32);
    if (idx == 0) {
        return FallbackLookup { found: true, value: modelId };
    }
    return getFallbackModel(prev, idx - 1);
}

inline fun updateRequestModel(head: Cell?, qid: Int, newModel: Int, newIndex: Int, newDeadline: Int): RequestUpdateResult {
    if (head == null) { return RequestUpdateResult { head: null, updated: false }; }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let entryRef = slice.loadRef();
    let e = entryRef.beginParse();
    let id = e.loadUint(64);
    let requester = e.loadAddress();
    let slaCell = e.loadRef();
    let escrow = e.loadCoins();
    let status = e.loadUint(8);
    let createdAt = e.loadUint(64);
    let _deadline = e.loadUint(64);
    let _modelId = e.loadUint(32);
    let _fallbackIndex = e.loadUint(16);
    if (id == qid) {
        let newEntry = beginCell()
            .storeUint(id, 64)
            .storeAddress(requester)
            .storeRef(slaCell)
            .storeCoins(escrow)
            .storeUint(status, 8)
            .storeUint(createdAt, 64)
            .storeUint(newDeadline, 64)
            .storeUint(newModel, 32)
            .storeUint(newIndex, 16)
            .endCell();
        return RequestUpdateResult { head: beginCell().storeMaybeRef(prev).storeRef(newEntry).endCell(), updated: true };
    }
    let res = updateRequestModel(prev, qid, newModel, newIndex, newDeadline);
    if (!res.updated) { return RequestUpdateResult { head: head, updated: false }; }
    let rebuilt = beginCell().storeMaybeRef(res.head).storeRef(entryRef).endCell();
    return RequestUpdateResult { head: rebuilt, updated: true };
}

inline fun pushRequest(head: Cell?, qid: Int, rec: RequestRecord): Cell {
    let entry = beginCell()
        .storeUint(qid, 64)
        .storeAddress(rec.requester)
        .storeRef(rec.slaCell)
        .storeCoins(rec.escrow)
        .storeUint(rec.status, 8)
        .storeUint(rec.createdAt, 64)
        .storeUint(rec.deadline, 64)
        .storeUint(rec.currentModelId, 32)
        .storeUint(rec.fallbackIndex, 16)
        .endCell();
    return beginCell().storeMaybeRef(head).storeRef(entry).endCell();
}

inline fun getRequest(head: Cell?, qid: Int): RequestRecord {
    if (head == null) {
        return RequestRecord { found: false, requester: sender(), slaCell: beginCell().endCell(), escrow: 0, status: 0, createdAt: 0, deadline: 0, currentModelId: 0, fallbackIndex: 0 };
    }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let entryRef = slice.loadRef();
    let e = entryRef.beginParse();
    let id = e.loadUint(64);
    let requester = e.loadAddress();
    let slaCell = e.loadRef();
    let escrow = e.loadCoins();
    let status = e.loadUint(8);
    let createdAt = e.loadUint(64);
    let deadline = e.loadUint(64);
    let modelId = e.loadUint(32);
    let fallbackIndex = e.loadUint(16);
    if (id == qid) {
        return RequestRecord { found: true, requester, slaCell, escrow, status, createdAt, deadline, currentModelId: modelId, fallbackIndex };
    }
    return getRequest(prev, qid);
}

inline fun pushCommit(head: Cell?, qid: Int, node: Address, chash: Int): Cell {
    let entry = beginCell().storeUint(qid, 64).storeAddress(node).storeUint(chash, 256).endCell();
    return beginCell().storeMaybeRef(head).storeRef(entry).endCell();
}

inline fun findCommit(head: Cell?, qid: Int, node: Address): CommitLookup {
    if (head == null) { return CommitLookup { found: false, commitHash: 0 }; }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let e = slice.loadRef().beginParse();
    let id = e.loadUint(64);
    let n = e.loadAddress();
    let h = e.loadUint(256);
    if (id == qid && n == node) { return CommitLookup { found: true, commitHash: h }; }
    return findCommit(prev, qid, node);
}

inline fun pushReveal(head: Cell?, qid: Int, node: Address, rHash: Int, payload: Cell, nonce: Int): Cell {
    let entry = beginCell().storeUint(qid, 64).storeAddress(node).storeUint(rHash, 256).storeRef(payload).storeUint(nonce, 256).endCell();
    return beginCell().storeMaybeRef(head).storeRef(entry).endCell();
}

inline fun aggregateResult(head: Cell?, qid: Int, minResp: Int): AggregatedResult {
    return aggregateResultV2(head, qid, minResp, 0, AGG_COUNT_MAJORITY, null);
}

inline fun majorityHash(head: Cell?, qid: Int, bestHash: Int, bestCount: Int): Int {
    if (head == null) { return bestCount > 0 ? bestHash : 0; }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let e = slice.loadRef().beginParse();
    let id = e.loadUint(64);
    let _node = e.loadAddress();
    let h = e.loadUint(256);
    let _res = e.loadRef();
    let _nonce = e.loadUint(256);
    let countHere = countHash(prev, qid, h, 1);
    let nextHash = bestHash;
    let nextCount = bestCount;
    if (id == qid && countHere > bestCount) {
        nextHash = h;
        nextCount = countHere;
    }
    return majorityHash(prev, qid, nextHash, nextCount);
}

inline fun countHash(head: Cell?, qid: Int, hash: Int, acc: Int): Int {
    if (head == null) { return acc; }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let e = slice.loadRef().beginParse();
    let id = e.loadUint(64);
    let _node = e.loadAddress();
    let h = e.loadUint(256);
    let _res = e.loadRef();
    let _nonce = e.loadUint(256);
    if (id == qid && h == hash) {
        return countHash(prev, qid, hash, acc + 1);
    }
    return countHash(prev, qid, hash, acc);
}

inline fun countReveals(head: Cell?, qid: Int, acc: Int): Int {
    if (head == null) { return acc; }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let e = slice.loadRef().beginParse();
    let id = e.loadUint(64);
    let _node = e.loadAddress();
    let _h = e.loadUint(256);
    let _res = e.loadRef();
    let _nonce = e.loadUint(256);
    let nextAcc = (id == qid) ? acc + 1 : acc;
    return countReveals(prev, qid, nextAcc);
}

inline fun weightHash(head: Cell?, qid: Int, hash: Int, nodeWeights: Cell?, acc: Int): Int {
    if (head == null) { return acc; }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let e = slice.loadRef().beginParse();
    let id = e.loadUint(64);
    let node = e.loadAddress();
    let h = e.loadUint(256);
    let _res = e.loadRef();
    let _nonce = e.loadUint(256);
    let nextAcc = acc;
    if (id == qid && h == hash) {
        let w = weightFor(nodeWeights, node);
        nextAcc = acc + w;
    }
    return weightHash(prev, qid, hash, nodeWeights, nextAcc);
}

inline fun sumWeightsForQuery(head: Cell?, qid: Int, nodeWeights: Cell?, acc: Int): Int {
    if (head == null) { return acc; }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let e = slice.loadRef().beginParse();
    let id = e.loadUint(64);
    let node = e.loadAddress();
    let _h = e.loadUint(256);
    let _res = e.loadRef();
    let _nonce = e.loadUint(256);
    let nextAcc = acc;
    if (id == qid) {
        let w = weightFor(nodeWeights, node);
        nextAcc = acc + w;
    }
    return sumWeightsForQuery(prev, qid, nodeWeights, nextAcc);
}

inline fun majorityHashWeighted(head: Cell?, qid: Int, nodeWeights: Cell?, bestHash: Int, bestWeight: Int): Int {
    if (head == null) { return bestWeight > 0 ? bestHash : 0; }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let e = slice.loadRef().beginParse();
    let id = e.loadUint(64);
    let node = e.loadAddress();
    let h = e.loadUint(256);
    let _res = e.loadRef();
    let _nonce = e.loadUint(256);
    let weightHere = weightHash(prev, qid, h, nodeWeights, weightFor(nodeWeights, node));
    let nextHash = bestHash;
    let nextWeight = bestWeight;
    if (id == qid && weightHere > bestWeight) {
        nextHash = h;
        nextWeight = weightHere;
    }
    return majorityHashWeighted(prev, qid, nodeWeights, nextHash, nextWeight);
}

inline fun aggregateResultV2(head: Cell?, qid: Int, minResp: Int, minConf: Int, aggMethod: Int, nodeWeights: Cell?): AggregatedResult {
    let totalCount = countReveals(head, qid, 0);
    if (totalCount < minResp) {
        return AggregatedResult { found: false, resultHash: 0, result: beginCell().endCell() };
    }

    let mode = aggMode(aggMethod);
    let useWeighted = mode == AGG_WEIGHTED_MAJORITY || mode == AGG_WEIGHTED_SUPERMAJORITY;
    let totalWeight = useWeighted ? sumWeightsForQuery(head, qid, nodeWeights, 0) : totalCount;
    if (totalWeight <= 0) {
        return AggregatedResult { found: false, resultHash: 0, result: beginCell().endCell() };
    }

    let win = useWeighted
        ? majorityHashWeighted(head, qid, nodeWeights, 0, 0)
        : majorityHash(head, qid, 0, 0);
    if (win == 0) {
        return AggregatedResult { found: false, resultHash: 0, result: beginCell().endCell() };
    }

    let winnerCount = countHash(head, qid, win, 0);
    let winnerWeight = useWeighted ? weightHash(head, qid, win, nodeWeights, 0) : winnerCount;
    let requiredConf = effectiveMinConfidence(mode, minConf);
    if (requiredConf > 0) {
        let conf = (winnerWeight * 100) / totalWeight;
        if (conf < requiredConf) {
            return AggregatedResult { found: false, resultHash: 0, result: beginCell().endCell() };
        }
    }

    if (!useWeighted && winnerCount < minResp) {
        return AggregatedResult { found: false, resultHash: 0, result: beginCell().endCell() };
    }

    return collectResult(head, qid, win, useWeighted ? 1 : minResp, 0);
}

inline fun collectResult(head: Cell?, qid: Int, hash: Int, minResp: Int, acc: Int): AggregatedResult {
    if (head == null) {
        return AggregatedResult { found: false, resultHash: 0, result: beginCell().endCell() };
    }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let e = slice.loadRef().beginParse();
    let id = e.loadUint(64);
    let _node = e.loadAddress();
    let h = e.loadUint(256);
    let res = e.loadRef();
    let _nonce = e.loadUint(256);
    let nextAcc = acc;
    if (id == qid && h == hash) {
        nextAcc = acc + 1;
        if (nextAcc >= minResp) {
            return AggregatedResult { found: true, resultHash: h, result: res };
        }
    }
    return collectResult(prev, qid, hash, minResp, nextAcc);
}

inline fun pushResult(head: Cell?, qid: Int, hash: Int, res: Cell): Cell {
    let entry = beginCell().storeUint(qid, 64).storeUint(hash, 256).storeRef(res).endCell();
    return beginCell().storeMaybeRef(head).storeRef(entry).endCell();
}

inline fun findResult(head: Cell?, qid: Int): ResultLookup {
    if (head == null) { return ResultLookup { found: false, resultHash: 0, result: beginCell().endCell() }; }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let e = slice.loadRef().beginParse();
    let id = e.loadUint(64);
    let h = e.loadUint(256);
    let res = e.loadRef();
    if (id == qid) { return ResultLookup { found: true, resultHash: h, result: res }; }
    return findResult(prev, qid);
}

inline fun findCompleted(head: Cell?, qid: Int): Bool {
    if (head == null) { return false; }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let id = slice.loadUint(64);
    if (id == qid) { return true; }
    return findCompleted(prev, qid);
}

inline fun getModelStatus(head: Cell?, id: Int): Bool {
    if (head == null) { return false; }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let e = slice.loadRef().beginParse();
    let mid = e.loadUint(32);
    let active = e.loadUint(1);
    if (mid == id) { return active != 0; }
    return getModelStatus(prev, id);
}

inline fun setModelStatus(head: Cell?, id: Int, active: Bool): Cell {
    if (head == null) {
        let entry = beginCell().storeUint(id, 32).storeUint(active ? 1 : 0, 1).endCell();
        return beginCell().storeMaybeRef(null).storeRef(entry).endCell();
    }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let entryRef = slice.loadRef();
    let e = entryRef.beginParse();
    let mid = e.loadUint(32);
    let _a = e.loadUint(1);
    if (mid == id) {
        let newEntry = beginCell().storeUint(mid, 32).storeUint(active ? 1 : 0, 1).endCell();
        return beginCell().storeMaybeRef(prev).storeRef(newEntry).endCell();
    }
    let updated = setModelStatus(prev, id, active);
    return beginCell().storeMaybeRef(updated).storeRef(entryRef).endCell();
}

inline fun setNodeKey(head: Cell?, addr: Address, pk: Int): Cell {
    if (head == null) {
        let entry = beginCell().storeAddress(addr).storeUint(pk, 256).endCell();
        return beginCell().storeMaybeRef(null).storeRef(entry).endCell();
    }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let entryRef = slice.loadRef();
    let e = entryRef.beginParse();
    let a = e.loadAddress();
    let _pk = e.loadUint(256);
    if (a == addr) {
        let newEntry = beginCell().storeAddress(addr).storeUint(pk, 256).endCell();
        return beginCell().storeMaybeRef(prev).storeRef(newEntry).endCell();
    }
    let updated = setNodeKey(prev, addr, pk);
    return beginCell().storeMaybeRef(updated).storeRef(entryRef).endCell();
}

inline fun getNodeKey(head: Cell?, addr: Address): NodeKey {
    if (head == null) { return NodeKey { found: false, pubkey: 0 }; }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let e = slice.loadRef().beginParse();
    let a = e.loadAddress();
    let pk = e.loadUint(256);
    if (a == addr) { return NodeKey { found: true, pubkey: pk }; }
    return getNodeKey(prev, addr);
}

inline fun setNodeWeight(head: Cell?, addr: Address, weight: Int): Cell {
    if (head == null) {
        let entry = beginCell().storeAddress(addr).storeUint(weight, 256).endCell();
        return beginCell().storeMaybeRef(null).storeRef(entry).endCell();
    }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let entryRef = slice.loadRef();
    let e = entryRef.beginParse();
    let a = e.loadAddress();
    let _w = e.loadUint(256);
    if (a == addr) {
        let newEntry = beginCell().storeAddress(addr).storeUint(weight, 256).endCell();
        return beginCell().storeMaybeRef(prev).storeRef(newEntry).endCell();
    }
    let updated = setNodeWeight(prev, addr, weight);
    return beginCell().storeMaybeRef(updated).storeRef(entryRef).endCell();
}

inline fun getNodeWeight(head: Cell?, addr: Address): Int {
    if (head == null) { return 1; }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let e = slice.loadRef().beginParse();
    let a = e.loadAddress();
    let w = e.loadUint(256);
    if (a == addr) { return w; }
    return getNodeWeight(prev, addr);
}

inline fun pushChallenge(head: Cell?, qid: Int, challenger: Address, target: Address, bond: Int, evidence: Int): Cell {
    let entry = beginCell()
        .storeUint(qid, 64)
        .storeAddress(challenger)
        .storeAddress(target)
        .storeCoins(bond)
        .storeUint(evidence, 256)
        .storeUint(0, 1)
        .storeUint(0, 1)
        .endCell();
    return beginCell().storeMaybeRef(head).storeRef(entry).endCell();
}

inline fun getChallenge(head: Cell?, qid: Int): ChallengeRecord {
    if (head == null) {
        return ChallengeRecord { found: false, challenger: sender(), target: sender(), bond: 0, evidenceHash: 0, resolved: false, success: false };
    }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let entryRef = slice.loadRef();
    let e = entryRef.beginParse();
    let id = e.loadUint(64);
    let challenger = e.loadAddress();
    let target = e.loadAddress();
    let bond = e.loadCoins();
    let evidenceHash = e.loadUint(256);
    let resolved = e.loadUint(1) != 0;
    let success = e.loadUint(1) != 0;
    if (id == qid) {
        return ChallengeRecord { found: true, challenger, target, bond, evidenceHash, resolved, success };
    }
    return getChallenge(prev, qid);
}

inline fun resolveChallenge(head: Cell?, qid: Int, success: Bool): Cell? {
    if (head == null) { return null; }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let entryRef = slice.loadRef();
    let e = entryRef.beginParse();
    let id = e.loadUint(64);
    let challenger = e.loadAddress();
    let target = e.loadAddress();
    let bond = e.loadCoins();
    let evidenceHash = e.loadUint(256);
    let _resolved = e.loadUint(1);
    let _success = e.loadUint(1);
    if (id == qid) {
        let newEntry = beginCell()
            .storeUint(id, 64)
            .storeAddress(challenger)
            .storeAddress(target)
            .storeCoins(bond)
            .storeUint(evidenceHash, 256)
            .storeUint(1, 1)
            .storeUint(success ? 1 : 0, 1)
            .endCell();
        return beginCell().storeMaybeRef(prev).storeRef(newEntry).endCell();
    }
    let updated = resolveChallenge(prev, qid, success);
    return beginCell().storeMaybeRef(updated).storeRef(entryRef).endCell();
}

inline fun isNonceUsed(head: Cell?, addr: Address, nonce: Int): Bool {
    if (head == null) { return false; }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let e = slice.loadRef().beginParse();
    let a = e.loadAddress();
    let n = e.loadUint(256);
    if (a == addr && n == nonce) { return true; }
    return isNonceUsed(prev, addr, nonce);
}

inline fun pushNonce(head: Cell?, addr: Address, nonce: Int): Cell {
    let entry = beginCell().storeAddress(addr).storeUint(nonce, 256).endCell();
    return beginCell().storeMaybeRef(head).storeRef(entry).endCell();
}

inline fun nodeWon(list: Cell?, addr: Address): Bool {
    if (list == null) { return false; }
    let slice = list!!.beginParse();
    let rest = slice.loadMaybeRef();
    let a = slice.loadAddress();
    if (a == addr) { return true; }
    return nodeWon(rest, addr);
}

inline fun collectWinners(head: Cell?, qid: Int, winHash: Int, acc: Cell?, count: Int): Winners {
    if (head == null) { return Winners { count, nodes: acc }; }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let e = slice.loadRef().beginParse();
    let id = e.loadUint(64);
    let node = e.loadAddress();
    let h = e.loadUint(256);
    let _res = e.loadRef();
    let _nonce = e.loadUint(256);
    let nextAcc = acc;
    let nextCount = count;
    if (id == qid && h == winHash && !nodeWon(acc, node)) {
        let newEntry = beginCell().storeMaybeRef(acc).storeAddress(node).endCell();
        nextAcc = newEntry;
        nextCount = count + 1;
    }
    return collectWinners(prev, qid, winHash, nextAcc, nextCount);
}

inline fun weightFor(nodeWeights: Cell?, addr: Address): Int {
    let w = getNodeWeight(nodeWeights, addr);
    if (w <= 0) { return 1; }
    return w;
}

inline fun sumWeights(list: Cell?, nodeWeights: Cell?, acc: Int): Int {
    if (list == null) { return acc; }
    let slice = list!!.beginParse();
    let rest = slice.loadMaybeRef();
    let a = slice.loadAddress();
    let w = weightFor(nodeWeights, a);
    return sumWeights(rest, nodeWeights, acc + w);
}

inline fun payWeighted(list: Cell?, nodeWeights: Cell?, total: Int, totalWeight: Int, paidAcc: Int): Int {
    if (list == null) { return paidAcc; }
    let slice = list!!.beginParse();
    let rest = slice.loadMaybeRef();
    let addr = slice.loadAddress();
    let w = weightFor(nodeWeights, addr);
    let share = totalWeight > 0 ? (total * w) / totalWeight : 0;
    message(MessageParameters { to: addr, value: share, mode: SendIgnoreErrors, bounce: false, body: null });
    return payWeighted(rest, nodeWeights, total, totalWeight, paidAcc + share);
}

contract RequestManagerV2 {
    owner: Address;
    modelRegistry: Address;
    nodeRegistry: Address;
    economicsManager: Address;
    stakingPool: Address;
    insurancePool: Address;

    requests: Cell?;
    requestCount: Int as uint32;
    commits: Cell?;
    reveals: Cell?;
    nodePubKeys: Cell?;
    nodeWeights: Cell?;
    completed: Cell?;
    results: Cell?;
    modelStatuses: Cell?;
    challenges: Cell?;

    providersPct: Int as uint8;
    treasuryPct: Int as uint8;
    burnPct: Int as uint8;
    rebatePct: Int as uint8;
    insurancePct: Int as uint8;

    circuitBreaker: Bool;
    circuitBreakerReason: Int as uint32;
    rpcHealthy: Bool;
    rpcHealthReason: Int as uint32;
    usedNonces: Cell?;

    init(owner: Address, modelRegistry: Address, nodeRegistry: Address) {
        self.owner = owner;
        self.modelRegistry = modelRegistry;
        self.nodeRegistry = nodeRegistry;
        self.economicsManager = owner; // can be updated later
        self.stakingPool = owner; // can be updated later
        self.insurancePool = owner; // can be updated later
        self.requests = null;
        self.requestCount = 0;
        self.commits = null;
        self.reveals = null;
        self.nodePubKeys = null;
        self.nodeWeights = null;
        self.completed = null;
        self.results = null;
        self.modelStatuses = null;
        self.challenges = null;
        self.providersPct = 62;
        self.treasuryPct = 18;
        self.burnPct = 8;
        self.rebatePct = 10;
        self.insurancePct = 2;
        self.circuitBreaker = false;
        self.circuitBreakerReason = 0;
        self.rpcHealthy = true;
        self.rpcHealthReason = 0;
        self.usedNonces = null;
    }

    // -------- Getters --------
    get fun getLinks(): RequestManagerLinks {
        return RequestManagerLinks {
            owner: self.owner,
            modelRegistry: self.modelRegistry,
            nodeRegistry: self.nodeRegistry,
            economicsManager: self.economicsManager,
            stakingPool: self.stakingPool,
            insurancePool: self.insurancePool
        };
    }
    get fun getResult(qid: Int): ResultLookup { return findResult(self.results, qid); }
    get fun getRequestInfoView(qid: Int): RequestRecord { return getRequest(self.requests, qid); }
    get fun isFinished(qid: Int): Bool { return findCompleted(self.completed, qid); }

    // -------- External handlers --------
    receive(msg: AIRequestSLA) {
        acceptMessage();
        self.ensureNotPaused();
        let ctx = context();
        throwUnless(ERR_MIN_FEE, ctx.value > 0);
        let active = getModelStatus(self.modelStatuses, msg.sla.modelId);
        throwUnless(ERR_INACTIVE_MODEL, active);

        let rec = RequestRecord {
            found: true,
            requester: msg.requester,
            slaCell: msg.sla.toCell(),
            escrow: ctx.value,
            status: STATUS_PENDING,
            createdAt: now(),
            deadline: now() + msg.timeoutSec,
            currentModelId: msg.sla.modelId,
            fallbackIndex: 0
        };
        self.requests = pushRequest(self.requests, msg.queryId, rec);
        self.requestCount += 1;
        emit(AIRequestCreated { queryId: msg.queryId, requester: msg.requester, modelId: msg.sla.modelId }.toCell());
    }

    receive(msg: AddNodeNotify) {
        acceptMessage();
        throwUnless(ERR_NOT_REGISTRY, sender() == self.nodeRegistry);
        self.nodePubKeys = setNodeKey(self.nodePubKeys, msg.nodeAddr, msg.pubkey);
    }

    receive(msg: ModelStatusNotify) {
        acceptMessage();
        throwUnless(ERR_NOT_REGISTRY, sender() == self.modelRegistry);
        self.modelStatuses = setModelStatus(self.modelStatuses, msg.modelId, msg.active != 0);
    }

    receive(msg: Commit) {
        acceptMessage();
        self.ensureNotPaused();
        throwUnless(ERR_BAD_SENDER, sender() == msg.nodeAddr);
        let req = getRequest(self.requests, msg.queryId);
        throwUnless(ERR_UNKNOWN_Q, req.found);
        throwIf(ERR_ALREADY_FINALIZED, req.status == STATUS_FINALIZED);
        throwIf(ERR_REQUEST_EXPIRED, req.deadline < now());

        let existing = findCommit(self.commits, msg.queryId, msg.nodeAddr);
        throwUnless(ERR_ALREADY_COMMITTED, !existing.found);
        self.commits = pushCommit(self.commits, msg.queryId, msg.nodeAddr, msg.commitHash);
        emit(CommitReceived { queryId: msg.queryId, nodeAddr: msg.nodeAddr }.toCell());
    }

    receive(msg: Reveal) {
        acceptMessage();
        self.ensureNotPaused();
        throwUnless(ERR_BAD_SENDER, sender() == msg.nodeAddr);
        let req = getRequest(self.requests, msg.queryId);
        throwUnless(ERR_UNKNOWN_Q, req.found);
        throwIf(ERR_ALREADY_FINALIZED, req.status == STATUS_FINALIZED);
        throwIf(ERR_REQUEST_EXPIRED, req.deadline < now());

        let commit = findCommit(self.commits, msg.queryId, msg.nodeAddr);
        throwUnless(ERR_COMMIT_MISMATCH, commit.found);
        throwUnless(ERR_COMMIT_MISMATCH, hashCommit(msg.resultHash, msg.nonce) == commit.commitHash);

        throwUnless(ERR_NONCE_REPLAY, !isNonceUsed(self.usedNonces, msg.nodeAddr, msg.nonce));
        self.usedNonces = pushNonce(self.usedNonces, msg.nodeAddr, msg.nonce);

        let key = getNodeKey(self.nodePubKeys, msg.nodeAddr);
        throwUnless(ERR_BAD_SIG, key.found);
        throwUnless(ERR_BAD_SIG, msg.bundle.verifySignature(key.pubkey));

        // verify signedData commitment matches expected fields
        let signedHash = computeSignedHash(msg.queryId, msg.nodeAddr, msg.resultHash, msg.nonce, msg.ts);
        let providedHash = extractSignedHash(msg.bundle.signedData);
        throwUnless(ERR_BAD_SIG, signedHash == providedHash);

        self.reveals = pushReveal(self.reveals, msg.queryId, msg.nodeAddr, msg.resultHash, msg.result, msg.nonce);
        emit(RevealAccepted { queryId: msg.queryId, nodeAddr: msg.nodeAddr }.toCell());

        let slaInfo = parseSLA(req.slaCell);
        let agg = aggregateResultV2(self.reveals, msg.queryId, slaInfo.minResponses, slaInfo.minConfidence, slaInfo.aggMethod, self.nodeWeights);
        if (agg.found) {
            self.finalizeResult(req, msg.queryId, agg.resultHash, agg.result, slaInfo.aggMethod);
        }
    }

    receive(msg: ChallengeMsg) {
        acceptMessage();
        self.ensureNotPaused();
        throwUnless(ERR_BAD_BOND, msg.bond > 0);
        let req = getRequest(self.requests, msg.queryId);
        throwUnless(ERR_UNKNOWN_Q, req.found);
        throwIf(ERR_ALREADY_FINALIZED, req.status == STATUS_FINALIZED);
        self.challenges = pushChallenge(self.challenges, msg.queryId, msg.challenger, msg.targetNode, msg.bond, msg.evidenceHash);
        emit(ChallengeOpened { queryId: msg.queryId, challenger: msg.challenger, targetNode: msg.targetNode }.toCell());
    }

    receive(msg: ResolveChallenge) {
        acceptMessage();
        let ch = getChallenge(self.challenges, msg.queryId);
        throwUnless(ERR_UNKNOWN_CHALLENGE, ch.found);
        throwUnless(ERR_ALREADY_RESOLVED, !ch.resolved);
        self.challenges = resolveChallenge(self.challenges, msg.queryId, msg.success != 0);
        emit(ChallengeResolved { queryId: msg.queryId, success: msg.success }.toCell());
    }

    receive(msg: CancelRequest) {
        acceptMessage();
        let req = getRequest(self.requests, msg.queryId);
        throwUnless(ERR_UNKNOWN_Q, req.found);
        throwUnless(ERR_BAD_REQUESTER, sender() == req.requester || sender() == self.owner);
        throwIf(ERR_ALREADY_FINALIZED, req.status == STATUS_FINALIZED);
        self.markCompleted(msg.queryId);
        message(MessageParameters { to: req.requester, value: req.escrow, mode: SendIgnoreErrors, bounce: false, body: null });
    }

    receive(msg: TriggerFallback) {
        acceptMessage();
        let req = getRequest(self.requests, msg.queryId);
        throwUnless(ERR_UNKNOWN_Q, req.found);
        throwIf(ERR_ALREADY_FINALIZED, req.status == STATUS_FINALIZED);

        let slaInfo = parseSLA(req.slaCell);
        let next = getFallbackModel(slaInfo.fallbacks, req.fallbackIndex);
        if (!next.found) {
            // нет больше моделей — возвращаем escrow
            self.markCompleted(msg.queryId);
            message(MessageParameters { to: req.requester, value: req.escrow, mode: 1, bounce: false, body: null });
            emit(FallbackTriggered { queryId: msg.queryId, modelId: req.currentModelId, fallbackIndex: req.fallbackIndex }.toCell());
            return;
        }

        let updated = updateRequestModel(self.requests, msg.queryId, next.value, req.fallbackIndex + 1, now() + slaInfo.maxLatency);
        throwUnless(ERR_UNKNOWN_Q, updated.updated);
        self.requests = updated.head;
        emit(FallbackTriggered { queryId: msg.queryId, modelId: next.value, fallbackIndex: req.fallbackIndex + 1 }.toCell());
    }

    receive(msg: SlashNode) {
        acceptMessage();
        throwUnless(ERR_NOT_OWNER, sender() == self.owner);
        message(MessageParameters { to: self.nodeRegistry, value: 0, mode: SendIgnoreErrors, bounce: false, body: msg.toCell() });
        message(MessageParameters { to: self.stakingPool, value: 0, mode: SendIgnoreErrors, bounce: false, body: SlashStake { staker: msg.nodeAddr, amount: msg.amount }.toCell() });
    }

    receive(msg: SetCircuitBreaker) {
        acceptMessage();
        throwUnless(ERR_NOT_OWNER, sender() == self.owner);
        self.circuitBreaker = msg.active != 0;
        self.circuitBreakerReason = msg.reason;
    }

    receive(msg: SetRpcHealth) {
        acceptMessage();
        throwUnless(ERR_NOT_OWNER, sender() == self.owner);
        self.rpcHealthy = msg.healthy != 0;
        self.rpcHealthReason = msg.reason;
    }

    receive(msg: RpcHealthNotify) {
        acceptMessage();
        throwUnless(ERR_BAD_SENDER, sender() == self.economicsManager);
        self.rpcHealthy = msg.healthy != 0;
        self.rpcHealthReason = msg.reason;
    }

    receive(msg: SetTokenomics) {
        acceptMessage();
        throwUnless(ERR_NOT_OWNER, sender() == self.owner);
        self.applyTokenomics(msg.providersPct, msg.treasuryPct, msg.burnPct, msg.rebatePct, msg.insurancePct);
    }

    receive(msg: TokenomicsNotify) {
        acceptMessage();
        throwUnless(ERR_BAD_SENDER, sender() == self.economicsManager);
        self.applyTokenomics(msg.providersPct, msg.treasuryPct, msg.burnPct, msg.rebatePct, msg.insurancePct);
    }

    receive(msg: SetNodeWeight) {
        acceptMessage();
        throwUnless(ERR_NOT_OWNER, sender() == self.owner);
        self.nodeWeights = setNodeWeight(self.nodeWeights, msg.nodeAddr, msg.weight);
    }

    receive(msg: NodeWeightNotify) {
        acceptMessage();
        throwUnless(ERR_BAD_SENDER, sender() == self.nodeRegistry);
        self.nodeWeights = setNodeWeight(self.nodeWeights, msg.nodeAddr, msg.weight);
    }

    receive(msg: SetEconomicsManager) {
        acceptMessage();
        throwUnless(ERR_NOT_OWNER, sender() == self.owner);
        self.economicsManager = msg.econ;
    }

    receive(msg: SetStakingPool) {
        acceptMessage();
        throwUnless(ERR_NOT_OWNER, sender() == self.owner);
        self.stakingPool = msg.pool;
    }

    receive(msg: SetInsurancePool) {
        acceptMessage();
        throwUnless(ERR_NOT_OWNER, sender() == self.owner);
        self.insurancePool = msg.pool;
    }

    receive(msg: SetNodeRegistry) {
        acceptMessage();
        throwUnless(ERR_NOT_OWNER, sender() == self.owner);
        self.nodeRegistry = msg.registry;
    }

    // -------- Helpers --------
    fun ensureNotPaused() { throwUnless(ERR_PAUSED, !self.circuitBreaker && self.rpcHealthy); }

    fun markCompleted(qid: Int) {
        self.completed = beginCell().storeMaybeRef(self.completed).storeUint(qid, 64).endCell();
    }

    fun applyTokenomics(p: Int, t: Int, b: Int, r: Int, i: Int) {
        let sum = p + t + b + r + i;
        throwUnless(ERR_BAD_BOND, sum == 100);
        self.providersPct = p;
        self.treasuryPct = t;
        self.burnPct = b;
        self.rebatePct = r;
        self.insurancePct = i;
    }

    inline fun distributePayouts(req: RequestRecord, qid: Int, winHash: Int) {
        let escrow = req.escrow;
        let providersShare = (escrow * self.providersPct) / 100;
        let treasuryShare = (escrow * self.treasuryPct) / 100;
        let burnShare = (escrow * self.burnPct) / 100;
        let rebateShare = (escrow * self.rebatePct) / 100;
        let insuranceShare = (escrow * self.insurancePct) / 100;
        let remainder = escrow - providersShare - treasuryShare - burnShare - rebateShare - insuranceShare;
        let treasuryFinal = treasuryShare + (remainder > 0 ? remainder : 0);

        if (rebateShare > 0) {
            message(MessageParameters { to: req.requester, value: rebateShare, mode: SendIgnoreErrors, bounce: false, body: null });
        }
        if (burnShare > 0) {
            message(MessageParameters { to: BURN_ADDRESS, value: burnShare, mode: SendIgnoreErrors, bounce: false, body: null });
        }
        if (treasuryFinal > 0) {
            message(MessageParameters { to: self.owner, value: treasuryFinal, mode: SendIgnoreErrors, bounce: false, body: null });
        }
        if (insuranceShare > 0) {
            message(MessageParameters { to: self.insurancePool, value: insuranceShare, mode: SendIgnoreErrors, bounce: false, body: null });
        }

        let winners = collectWinners(self.reveals, qid, winHash, null, 0);
        let totalWeight = sumWeights(winners.nodes, self.nodeWeights, 0);
        let mutList = winners.nodes;
        let paid = payWeighted(mutList, self.nodeWeights, providersShare, totalWeight, 0);
        let remaining = providersShare - paid;
        if (remaining > 0) {
            message(MessageParameters { to: self.owner, value: remaining, mode: SendIgnoreErrors, bounce: false, body: null });
        }

        let ch = getChallenge(self.challenges, qid);
        if (ch.found && !ch.resolved) {
            let targetLost = !nodeWon(winners.nodes, ch.target);
            self.challenges = resolveChallenge(self.challenges, qid, targetLost);
            if (ch.bond > 0) {
                message(MessageParameters { to: ch.challenger, value: ch.bond, mode: SendIgnoreErrors, bounce: false, body: null });
            }
        }
    }

    inline fun finalizeResult(req: RequestRecord, qid: Int, resHash: Int, res: Cell, aggMethod: Int) {
        let finalRes = aggHashOnly(aggMethod) ? beginCell().endCell() : res;
        self.results = pushResult(self.results, qid, resHash, finalRes);
        self.markCompleted(qid);
        self.distributePayouts(req, qid, resHash);
        message(MessageParameters { to: req.requester, value: ton("0.01"), mode: SendIgnoreErrors, bounce: false, body: ResultReady { queryId: qid, resultHash: resHash, result: finalRes }.toCell() });
        emit(ResultFinalized { queryId: qid, modelId: req.currentModelId, nodeAddr: sender(), resultHash: resHash }.toCell());
    }

    receive() {
        acceptMessage();
    }
}



