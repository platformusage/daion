// DaionRegistry.tact - governance registry for DAION

message(0x8d94f5ba) SetRegistries { requestManager: Address; modelRegistry: Address; nodeRegistry: Address; reqVersion: Int as uint16; modelVersion: Int as uint16; }
message(0x4563ab77) RegistriesMigrated { requestManager: Address; modelRegistry: Address; nodeRegistry: Address; reqVersion: Int as uint16; modelVersion: Int as uint16; ts: Int as uint64; }
message(0xe97e6159) VersionMismatch { kind: Int as uint8; expected: Int as uint16; got: Int as uint16; }
message(0xe3692645) EventLogged { kind: Int as uint8; addr: Address; ts: Int as uint64; }

message(0xee567eeb) RegisterNode { pubkey: Int as uint256; }
message(0x7f92314c) RegisterModel { modelHash: Int as uint256; }
message(0xa598808d) AddNodeNotify { nodeAddr: Address; pubkey: Int as uint256; }
message(0xa073bb43) ModelNotify { modelId: Int as uint32; owner: Address; }
message(0x01348c9a) AddModelEvent { modelId: Int as uint32; owner: Address; modelHash: Int as uint256; }

message(0x370508e2) CreateProposal { kind: Int as uint8; payload: Cell; deadline: Int as uint64; }
message(0x6a7bc1f1) VoteProposal { id: Int as uint64; support: Int as uint8; }
message(0xb089a90a) ExecuteProposal { id: Int as uint64; }
message(0x2ef1b356) SetGovernanceRegistry { registry: Address; enabled: Int as uint8; }
message(0x8f5e7c10) SetNodeRegistry { registry: Address; }
message(0x7a4d3f21) SetRequestManager { rm: Address; }
message(0xe286da87) SetEconomicsManager { econ: Address; }
message(0x4f4bf4fd) SetStakingPool { pool: Address; }
message(0xc426e58b) SetInsurancePool { pool: Address; }
message(0xe6842e9f) SetModerationConfig { maxSlashPct: Int as uint16; maxReputationChange: Int as uint16; heartbeatGraceSec: Int as uint32; healthOracle: Address; }

message(0x29288052) ProposalCreated { id: Int as uint64; kind: Int as uint8; proposer: Address; deadline: Int as uint64; }
message(0x1db76c81) ProposalExecuted { id: Int as uint64; kind: Int as uint8; }
message(0x7f15a7b2) VoteCast { id: Int as uint64; voter: Address; support: Int as uint8; weight: Int as uint16; }

// RequestManager control
message(0x3fde93a4) SetTokenomics { providersPct: Int as uint8; treasuryPct: Int as uint8; burnPct: Int as uint8; rebatePct: Int as uint8; insurancePct: Int as uint8; }

struct MigEntry { ts: Int as uint64; req: Address; model: Address; node: Address; reqVer: Int as uint16; modelVer: Int as uint16; }
struct LogEntry { ts: Int as uint64; kind: Int as uint8; addr: Address; }

struct Config {
    providersPct: Int as uint16;
    treasuryPct: Int as uint16;
    burnPct: Int as uint16;
    rebatePct: Int as uint16;
    insurancePct: Int as uint16;
    minResponses: Int as uint8;
    minConfidence: Int as uint8;
    maxLatencySec: Int as uint32;
    minStake: Int as coins;
    quorumBps: Int as uint16;
    approvalBps: Int as uint16;
    votingPeriodSec: Int as uint32;
}

struct RegistryLinks {
    owner: Address;
    requestManager: Address;
    modelRegistry: Address;
    nodeRegistry: Address;
    reqVersion: Int as uint16;
    modelVersion: Int as uint16;
}

struct ProposalView { found: Bool; proposer: Address; kind: Int as uint8; payload: Cell; deadline: Int as uint64; yes: Int as uint32; no: Int as uint32; executed: Bool; }
struct ProposalUpdateResult { head: Cell?; found: Bool; }

const KIND_NODE: Int = 1;
const KIND_MODEL: Int = 2;

const PROP_SET_TOKENOMICS: Int = 1;
const PROP_SET_SLA_DEFAULTS: Int = 2;
const PROP_SET_MIN_STAKE: Int = 3;
const PROP_SET_REGISTRIES: Int = 4;
const PROP_SET_GOV_PARAMS: Int = 5;
const PROP_SET_OWNER: Int = 6;

inline fun ensureSender(addr: Address) {
    throwUnless(6002, sender() == addr);
}

inline fun ensurePctValid(p: Int, t: Int, b: Int, r: Int, i: Int) {
    throwUnless(6101, p >= 0 && t >= 0 && b >= 0 && r >= 0 && i >= 0);
    throwUnless(6101, p <= 100 && t <= 100 && b <= 100 && r <= 100 && i <= 100);
    throwUnless(6101, p + t + b + r + i == 100);
}

inline fun ensureGovParams(quorum: Int, approval: Int, votingPeriod: Int) {
    throwUnless(6102, quorum >= 0 && quorum <= 10000);
    throwUnless(6102, approval >= 0 && approval <= 10000);
    throwUnless(6102, votingPeriod > 0 && votingPeriod <= 31_557_600);
}

inline fun trimLog(head: Cell?, max: Int): Cell? {
    if (head == null || max == 0) {
        return null;
    }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let entryRef = slice.loadRef();
    let trimmedPrev = trimLog(prev, max - 1);
    return beginCell().storeMaybeRef(trimmedPrev).storeRef(entryRef).endCell();
}

inline fun takeLog(head: Cell?, limit: Int): Cell? {
    if (head == null || limit == 0) {
        return null;
    }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let entryRef = slice.loadRef();
    let rest = takeLog(prev, limit - 1);
    return beginCell().storeMaybeRef(rest).storeRef(entryRef).endCell();
}

inline fun hasMember(head: Cell?, addr: Address): Bool {
    if (head == null) { return false; }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let entry = slice.loadAddress();
    if (entry == addr) { return true; }
    return hasMember(prev, addr);
}

inline fun pushMember(head: Cell?, addr: Address): Cell? {
    let entry = beginCell().storeAddress(addr).endCell();
    return beginCell().storeMaybeRef(head).storeRef(entry).endCell();
}

inline fun hasVoted(head: Cell?, id: Int, voter: Address): Bool {
    if (head == null) { return false; }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let entryRef = slice.loadRef();
    let entry = entryRef.beginParse();
    let pid = entry.loadUint(64);
    let addr = entry.loadAddress();
    if (pid == id && addr == voter) { return true; }
    return hasVoted(prev, id, voter);
}

inline fun pushVote(head: Cell?, id: Int, voter: Address): Cell? {
    let entry = beginCell().storeUint(id, 64).storeAddress(voter).endCell();
    return beginCell().storeMaybeRef(head).storeRef(entry).endCell();
}

inline fun pushProposal(head: Cell?, id: Int, proposer: Address, kind: Int, payload: Cell, deadline: Int): Cell? {
    let entry = beginCell()
        .storeUint(id, 64)
        .storeAddress(proposer)
        .storeUint(kind, 8)
        .storeRef(payload)
        .storeUint(deadline, 64)
        .storeUint(0, 32)
        .storeUint(0, 32)
        .storeUint(0, 1)
        .endCell();
    return beginCell().storeMaybeRef(head).storeRef(entry).endCell();
}

inline fun findProposal(head: Cell?, target: Int): ProposalView {
    if (head == null) {
        return ProposalView { found: false, proposer: sender(), kind: 0, payload: beginCell().endCell(), deadline: 0, yes: 0, no: 0, executed: false };
    }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let entryRef = slice.loadRef();
    let entry = entryRef.beginParse();
    let id = entry.loadUint(64);
    let proposer = entry.loadAddress();
    let kind = entry.loadUint(8);
    let payload = entry.loadRef();
    let deadline = entry.loadUint(64);
    let yes = entry.loadUint(32);
    let no = entry.loadUint(32);
    let executed = entry.loadUint(1) != 0;
    if (id == target) {
        return ProposalView { found: true, proposer, kind, payload, deadline, yes, no, executed };
    }
    return findProposal(prev, target);
}

inline fun updateProposalVotes(head: Cell?, target: Int, support: Bool): ProposalUpdateResult {
    if (head == null) {
        return ProposalUpdateResult { head: null, found: false };
    }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let entryRef = slice.loadRef();
    let prevRes = updateProposalVotes(prev, target, support);
    let entry = entryRef.beginParse();
    let id = entry.loadUint(64);
    let proposer = entry.loadAddress();
    let kind = entry.loadUint(8);
    let payload = entry.loadRef();
    let deadline = entry.loadUint(64);
    let yes = entry.loadUint(32);
    let no = entry.loadUint(32);
    let executed = entry.loadUint(1);
    if (id == target) {
        let newYes = support ? yes + 1 : yes;
        let newNo = support ? no : no + 1;
        let newEntry = beginCell()
            .storeUint(id, 64)
            .storeAddress(proposer)
            .storeUint(kind, 8)
            .storeRef(payload)
            .storeUint(deadline, 64)
            .storeUint(newYes, 32)
            .storeUint(newNo, 32)
            .storeUint(executed, 1)
            .endCell();
        let newHead = beginCell().storeMaybeRef(prevRes.head).storeRef(newEntry).endCell();
        return ProposalUpdateResult { head: newHead, found: true };
    }
    let rebuilt = beginCell().storeMaybeRef(prevRes.head).storeRef(entryRef).endCell();
    return ProposalUpdateResult { head: rebuilt, found: prevRes.found };
}

inline fun markProposalExecuted(head: Cell?, target: Int): ProposalUpdateResult {
    if (head == null) {
        return ProposalUpdateResult { head: null, found: false };
    }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let entryRef = slice.loadRef();
    let prevRes = markProposalExecuted(prev, target);
    let entry = entryRef.beginParse();
    let id = entry.loadUint(64);
    let proposer = entry.loadAddress();
    let kind = entry.loadUint(8);
    let payload = entry.loadRef();
    let deadline = entry.loadUint(64);
    let yes = entry.loadUint(32);
    let no = entry.loadUint(32);
    let executed = entry.loadUint(1);
    if (id == target) {
        let newEntry = beginCell()
            .storeUint(id, 64)
            .storeAddress(proposer)
            .storeUint(kind, 8)
            .storeRef(payload)
            .storeUint(deadline, 64)
            .storeUint(yes, 32)
            .storeUint(no, 32)
            .storeUint(1, 1)
            .endCell();
        let newHead = beginCell().storeMaybeRef(prevRes.head).storeRef(newEntry).endCell();
        return ProposalUpdateResult { head: newHead, found: true };
    }
    let rebuilt = beginCell().storeMaybeRef(prevRes.head).storeRef(entryRef).endCell();
    return ProposalUpdateResult { head: rebuilt, found: prevRes.found };
}

contract DaionRegistry {
    owner: Address;
    nodeCount: Int as uint32;
    modelCount: Int as uint32;
    requestManager: Address;
    modelRegistry: Address;
    nodeRegistry: Address;
    allowedRequestVersion: Int as uint16;
    allowedModelVersion: Int as uint16;

    providersPct: Int as uint16;
    treasuryPct: Int as uint16;
    burnPct: Int as uint16;
    rebatePct: Int as uint16;
    insurancePct: Int as uint16;
    minResponses: Int as uint8;
    minConfidence: Int as uint8;
    maxLatencySec: Int as uint32;
    minStake: Int as coins;
    quorumBps: Int as uint16;
    approvalBps: Int as uint16;
    votingPeriodSec: Int as uint32;

    migrationLog: Cell?;
    eventLog: Cell?;
    proposals: Cell?;
    proposalCount: Int as uint64;
    votes: Cell?;
    members: Cell?;
    const LOG_MAX: Int = 512;

    init(owner: Address, requestManager: Address, modelRegistry: Address, nodeRegistry: Address, reqVersion: Int as uint16, modelVersion: Int as uint16) {
        self.owner = owner;
        self.nodeCount = 0;
        self.modelCount = 0;
        self.requestManager = requestManager;
        self.modelRegistry = modelRegistry;
        self.nodeRegistry = nodeRegistry;
        self.allowedRequestVersion = reqVersion;
        self.allowedModelVersion = modelVersion;
        self.migrationLog = null;
        self.eventLog = null;
        self.proposals = null;
        self.proposalCount = 0;
        self.votes = null;
        self.members = null;

        self.providersPct = 62;
        self.treasuryPct = 18;
        self.burnPct = 8;
        self.rebatePct = 8;
        self.insurancePct = 4;
        self.minResponses = 1;
        self.minConfidence = 60;
        self.maxLatencySec = 600;
        self.minStake = ton("1");
        self.quorumBps = 2000; // 20%
        self.approvalBps = 6000; // 60%
        self.votingPeriodSec = 86_400; // 1 day
    }

    external(msg: RegisterNode) {
        acceptMessage();
        ensureSender(self.nodeRegistry);
        self.addMemberIfNeeded(sender());
    }

    external(msg: RegisterModel) {
        acceptMessage();
        ensureSender(self.modelRegistry);
        self.modelCount += 1;
    }

    external(msg: AddNodeNotify) {
        acceptMessage();
        ensureSender(self.nodeRegistry);
        self.addMemberIfNeeded(msg.nodeAddr);
        self.logEvent(KIND_NODE, msg.nodeAddr);
    }

    external(msg: ModelNotify) {
        acceptMessage();
        ensureSender(self.modelRegistry);
        self.modelCount += 1;
        self.logEvent(KIND_MODEL, msg.owner);
    }

    external(msg: AddModelEvent) {
        acceptMessage();
        ensureSender(self.modelRegistry);
        self.modelCount += 1;
        self.logEvent(KIND_MODEL, msg.owner);
    }

    external(msg: CreateProposal) {
        acceptMessage();
        let proposer = sender();
        throwUnless(6201, proposer == self.owner || hasMember(self.members, proposer));
        let deadline = msg.deadline > 0 ? msg.deadline : now() + self.votingPeriodSec;
        self.proposalCount += 1;
        self.proposals = pushProposal(self.proposals, self.proposalCount, proposer, msg.kind, msg.payload, deadline);
        emit(ProposalCreated { id: self.proposalCount, kind: msg.kind, proposer: proposer, deadline: deadline }.toCell());
    }

    external(msg: VoteProposal) {
        acceptMessage();
        let voter = sender();
        throwUnless(6202, voter == self.owner || hasMember(self.members, voter));
        let proposal = findProposal(self.proposals, msg.id);
        throwUnless(6203, proposal.found);
        throwUnless(6204, !proposal.executed);
        throwUnless(6205, now() <= proposal.deadline);
        throwUnless(6206, !hasVoted(self.votes, msg.id, voter));
        self.votes = pushVote(self.votes, msg.id, voter);
        let updated = updateProposalVotes(self.proposals, msg.id, msg.support != 0);
        throwUnless(6207, updated.found);
        self.proposals = updated.head;
        emit(VoteCast { id: msg.id, voter: voter, support: msg.support, weight: 1 }.toCell());
    }

    external(msg: ExecuteProposal) {
        acceptMessage();
        let proposal = findProposal(self.proposals, msg.id);
        throwUnless(6210, proposal.found);
        throwUnless(6211, !proposal.executed);
        throwUnless(6212, now() >= proposal.deadline);

        let totalVotes = proposal.yes + proposal.no;
        if (self.nodeCount == 0 && sender() == self.owner) {
            // owner fallback if no members yet
        } else {
            throwUnless(6213, totalVotes > 0);
            let quorum = (totalVotes * 10000) / self.nodeCount;
            let approval = (proposal.yes * 10000) / totalVotes;
            throwUnless(6214, quorum >= self.quorumBps);
            throwUnless(6215, approval >= self.approvalBps);
        }

        self.applyProposal(proposal.kind, proposal.payload);
        let updated = markProposalExecuted(self.proposals, msg.id);
        throwUnless(6216, updated.found);
        self.proposals = updated.head;
        emit(ProposalExecuted { id: msg.id, kind: proposal.kind }.toCell());
    }

    receive(msg: SetRegistries) {
        acceptMessage();
        throwUnless(6001, sender() == self.owner);
        self.requestManager = msg.requestManager;
        self.modelRegistry = msg.modelRegistry;
        self.nodeRegistry = msg.nodeRegistry;
        self.allowedRequestVersion = msg.reqVersion;
        self.allowedModelVersion = msg.modelVersion;
        self.appendMigration(msg.requestManager, msg.modelRegistry, msg.nodeRegistry, msg.reqVersion, msg.modelVersion);
        emit(RegistriesMigrated { requestManager: msg.requestManager, modelRegistry: msg.modelRegistry, nodeRegistry: msg.nodeRegistry, reqVersion: msg.reqVersion, modelVersion: msg.modelVersion, ts: now() }.toCell());
    }

    receive(msg: SetNodeRegistry) {
        acceptMessage();
        throwUnless(6221, sender() == self.owner);
        message(MessageParameters {
            to: self.requestManager,
            value: ton("0.02"),
            mode: SendIgnoreErrors,
            bounce: false,
            body: msg.toCell()
        });
    }

    receive(msg: SetRequestManager) {
        acceptMessage();
        throwUnless(6222, sender() == self.owner);
        message(MessageParameters {
            to: self.nodeRegistry,
            value: ton("0.02"),
            mode: SendIgnoreErrors,
            bounce: false,
            body: msg.toCell()
        });
    }

    receive(msg: SetEconomicsManager) {
        acceptMessage();
        throwUnless(6223, sender() == self.owner);
        message(MessageParameters {
            to: self.requestManager,
            value: ton("0.02"),
            mode: SendIgnoreErrors,
            bounce: false,
            body: msg.toCell()
        });
    }

    receive(msg: SetStakingPool) {
        acceptMessage();
        throwUnless(6224, sender() == self.owner);
        message(MessageParameters {
            to: self.requestManager,
            value: ton("0.02"),
            mode: SendIgnoreErrors,
            bounce: false,
            body: msg.toCell()
        });
    }

    receive(msg: SetInsurancePool) {
        acceptMessage();
        throwUnless(6225, sender() == self.owner);
        message(MessageParameters {
            to: self.requestManager,
            value: ton("0.02"),
            mode: SendIgnoreErrors,
            bounce: false,
            body: msg.toCell()
        });
    }

    receive(msg: SetGovernanceRegistry) {
        acceptMessage();
        throwUnless(6220, sender() == self.owner);
        message(MessageParameters {
            to: self.nodeRegistry,
            value: ton("0.02"),
            mode: SendIgnoreErrors,
            bounce: false,
            body: msg.toCell()
        });
    }

    receive(msg: SetModerationConfig) {
        acceptMessage();
        throwUnless(6226, sender() == self.owner);
        message(MessageParameters {
            to: self.nodeRegistry,
            value: ton("0.02"),
            mode: SendIgnoreErrors,
            bounce: false,
            body: msg.toCell()
        });
    }

    get fun totalCount(): Int {
        return self.nodeCount + self.modelCount;
    }

    get fun getLinks(): RegistryLinks {
        return RegistryLinks {
            owner: self.owner,
            requestManager: self.requestManager,
            modelRegistry: self.modelRegistry,
            nodeRegistry: self.nodeRegistry,
            reqVersion: self.allowedRequestVersion,
            modelVersion: self.allowedModelVersion
        };
    }

    get fun getMigrationLog(limit: Int): Cell? {
        return takeLog(self.migrationLog, limit);
    }

    get fun getEventLog(limit: Int): Cell? {
        return takeLog(self.eventLog, limit);
    }

    get fun getProposal(id: Int): ProposalView {
        return findProposal(self.proposals, id);
    }

    get fun getConfig(): Config {
        return Config {
            providersPct: self.providersPct,
            treasuryPct: self.treasuryPct,
            burnPct: self.burnPct,
            rebatePct: self.rebatePct,
            insurancePct: self.insurancePct,
            minResponses: self.minResponses,
            minConfidence: self.minConfidence,
            maxLatencySec: self.maxLatencySec,
            minStake: self.minStake,
            quorumBps: self.quorumBps,
            approvalBps: self.approvalBps,
            votingPeriodSec: self.votingPeriodSec
        };
    }

    receive() {
        message(MessageParameters {
            to: self.owner,
            value: 0,
            mode: SendIgnoreErrors,
            bounce: false,
            body: null
        });
    }

    inline fun appendMigration(req: Address, model: Address, node: Address, reqVer: Int, modelVer: Int) {
        let entry = beginCell()
            .storeUint(now(), 64)
            .storeAddress(req)
            .storeAddress(model)
            .storeAddress(node)
            .storeUint(reqVer, 16)
            .storeUint(modelVer, 16)
            .endCell();
        let head = beginCell().storeMaybeRef(self.migrationLog).storeRef(entry).endCell();
        self.migrationLog = trimLog(head, self.LOG_MAX);
    }

    fun logEvent(kind: Int, addr: Address) {
        let entry = beginCell()
            .storeUint(now(), 64)
            .storeUint(kind, 8)
            .storeAddress(addr)
            .endCell();
        let head = beginCell().storeMaybeRef(self.eventLog).storeRef(entry).endCell();
        self.eventLog = trimLog(head, self.LOG_MAX);
        emit(EventLogged { kind: kind, addr: addr, ts: now() }.toCell());
    }

    fun addMemberIfNeeded(addr: Address) {
        if (!hasMember(self.members, addr)) {
            self.members = pushMember(self.members, addr);
            self.nodeCount += 1;
        }
    }

    fun applyProposal(kind: Int, payload: Cell) {
        if (kind == PROP_SET_TOKENOMICS) {
            let s = payload.beginParse();
            let p = s.loadUint(16);
            let t = s.loadUint(16);
            let b = s.loadUint(16);
            let r = s.loadUint(16);
            let i = s.loadUint(16);
            ensurePctValid(p, t, b, r, i);
            self.providersPct = p;
            self.treasuryPct = t;
            self.burnPct = b;
            self.rebatePct = r;
            self.insurancePct = i;
            message(MessageParameters {
                to: self.requestManager,
                value: 0,
                mode: SendIgnoreErrors,
                bounce: false,
                body: SetTokenomics {
                    providersPct: p,
                    treasuryPct: t,
                    burnPct: b,
                    rebatePct: r,
                    insurancePct: i
                }.toCell()
            });
            return;
        }

        if (kind == PROP_SET_SLA_DEFAULTS) {
            let s = payload.beginParse();
            self.minResponses = s.loadUint(8);
            self.minConfidence = s.loadUint(8);
            self.maxLatencySec = s.loadUint(32);
            return;
        }

        if (kind == PROP_SET_MIN_STAKE) {
            let s = payload.beginParse();
            self.minStake = s.loadCoins();
            return;
        }

        if (kind == PROP_SET_REGISTRIES) {
            let s = payload.beginParse();
            let req = s.loadAddress();
            let model = s.loadAddress();
            let node = s.loadAddress();
            let reqVer = s.loadUint(16);
            let modelVer = s.loadUint(16);
            self.requestManager = req;
            self.modelRegistry = model;
            self.nodeRegistry = node;
            self.allowedRequestVersion = reqVer;
            self.allowedModelVersion = modelVer;
            self.appendMigration(req, model, node, reqVer, modelVer);
            emit(RegistriesMigrated { requestManager: req, modelRegistry: model, nodeRegistry: node, reqVersion: reqVer, modelVersion: modelVer, ts: now() }.toCell());
            return;
        }

        if (kind == PROP_SET_GOV_PARAMS) {
            let s = payload.beginParse();
            let quorum = s.loadUint(16);
            let approval = s.loadUint(16);
            let votingPeriod = s.loadUint(32);
            ensureGovParams(quorum, approval, votingPeriod);
            self.quorumBps = quorum;
            self.approvalBps = approval;
            self.votingPeriodSec = votingPeriod;
            return;
        }

        if (kind == PROP_SET_OWNER) {
            let s = payload.beginParse();
            self.owner = s.loadAddress();
            return;
        }
    }
}
