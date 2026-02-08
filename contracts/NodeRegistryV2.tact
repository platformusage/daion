// 🔹 PR6 — Events + SDK-обёртки (контракты + TypeScript SDK)
// NodeRegistryV2.tact
message(0xee567eeb) RegisterNode { pubkey: Int as uint256; }
message(0xa598808d) AddNodeNotify { nodeAddr: Address; pubkey: Int as uint256; }
message(0x9b40c839) SlashNode { nodeAddr: Address; amount: Int as coins; reason: Int as uint32; }
message(0xbf802e22) TopupStake { amount: Int as coins; }
message(0xab1cb50c) WithdrawStake { amount: Int as coins; }
message(0x798779b4) Heartbeat { ts: Int as uint64; }
message(0xf8d682ba) UpdateReputation { nodeAddr: Address; reputation: Int as uint16; }
message(0x81384ea3) UpdatePerformance { nodeAddr: Address; success: Bool; }
message(0x76f46c09) SetWeightCoefficients { stakeWeightPct: Int as uint16; reputationWeightPct: Int as uint16; performanceWeightPct: Int as uint16; stakeScale: Int as coins; }
message(0x6fcf2a32) NodeWeightNotify { nodeAddr: Address; weight: Int as uint256; }
message(0xe6842e9f) SetModerationConfig { maxSlashPct: Int as uint16; maxReputationChange: Int as uint16; heartbeatGraceSec: Int as uint32; healthOracle: Address; }
message(0x2ef1b356) SetGovernanceRegistry { registry: Address; enabled: Int as uint8; }
message(0x7a4d3f21) SetRequestManager { rm: Address; }
message(0x4bdd0804) HealthOracleNotify { nodeAddr: Address; healthy: Bool; uptimeBps: Int as uint16; reason: Int as uint32; }
message(0x0d90ecaf) NodeRegistered { nodeAddr: Address; pubkey: Int as uint256; }
message(0xfb0c5b16) StakeUpdated { nodeAddr: Address; stake: Int as coins; lockedStake: Int as coins; }
message(0x608f027d) NodeSlashed { nodeAddr: Address; amount: Int as coins; reason: Int as uint32; }
message(0xa544a26b) HeartbeatReceived { nodeAddr: Address; ts: Int as uint64; }
message(0xa5abc563) ReputationUpdated { nodeAddr: Address; reputation: Int as uint16; }
message(0x233528e8) PerformanceUpdated { nodeAddr: Address; performance: Int as uint16; }

// Moderation, health-oracle integration, and audit logs implemented
struct NodeSlashResult {
    head: Cell?;
    found: Bool;
    slashed: Int as coins;
}

struct NodeUpdateResult {
    head: Cell?;
    found: Bool;
}

struct NodeInfo {
    found: Bool;
    pubkey: Int as uint256;
    stake: Int as coins;
    lockedStake: Int as coins;
    lastHeartbeat: Int as uint64;
    suspended: Bool;
    reputation: Int as uint16; // 0-10000 (0-100%)
    performance: Int as uint16; // 0-10000 (0-100%)
    totalRequests: Int as uint32;
    successfulRequests: Int as uint32;
    slashedCount: Int as uint16;
}

struct SlashLogEntry { ts: Int as uint64; addr: Address; amount: Int as coins; reason: Int as uint32; }
struct ReputationLogEntry { ts: Int as uint64; addr: Address; reputation: Int as uint16; delta: Int as int32; source: Int as uint8; }
struct NodeRegistryLinks {
    owner: Address;
    requestManager: Address;
    governanceRegistry: Address;
    healthOracle: Address;
    governanceEnabled: Int as uint8;
}

inline fun pushList(current: Cell?, entry: Cell): Cell {
    return beginCell().storeMaybeRef(current).storeRef(entry).endCell();
}

inline fun findNode(head: Cell?, target: Address): NodeInfo {
    if (head == null) {
        return NodeInfo { found: false, pubkey: 0, stake: 0, lockedStake: 0, lastHeartbeat: 0, suspended: false, reputation: 10000, performance: 10000, totalRequests: 0, successfulRequests: 0, slashedCount: 0 };
    }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let entryRef = slice.loadRef();
    let entry = entryRef.beginParse();
    let addr = entry.loadAddress();
    let pk = entry.loadUint(256);
    let stake = entry.loadCoins();
    let locked = entry.loadCoins();
    let _perf = entry.loadInt(32);
    let _status = entry.loadUint(8);
    let heartbeat = entry.loadUint(64);
    let suspended = entry.loadUint(1);
    
    // Р§РёС‚Р°РµРј РЅРѕРІС‹Рµ РїРѕР»СЏ, РµСЃР»Рё РѕРЅРё РµСЃС‚СЊ (РѕР±СЂР°С‚РЅР°СЏ СЃРѕРІРјРµСЃС‚РёРјРѕСЃС‚СЊ)
    let hasNewFields = entry.bits() >= 16;
    let reputation = hasNewFields ? entry.loadUint(16) : 10000;
    let performance = hasNewFields ? entry.loadUint(16) : 10000;
    let totalRequests = hasNewFields && entry.bits() >= 32 ? entry.loadUint(32) : 0;
    let successfulRequests = hasNewFields && entry.bits() >= 32 ? entry.loadUint(32) : 0;
    let slashedCount = hasNewFields && entry.bits() >= 16 ? entry.loadUint(16) : 0;
    
    if (addr == target) {
        return NodeInfo { found: true, pubkey: pk, stake, lockedStake: locked, lastHeartbeat: heartbeat, suspended: suspended != 0, reputation, performance, totalRequests, successfulRequests, slashedCount };
    }
    return findNode(prev, target);
}

inline fun nodeExists(head: Cell?, target: Address): Bool {
    if (head == null) { return false; }
    let info = findNode(head, target);
    return info.found;
}

inline fun minAmount(left: Int, right: Int): Int {
    if (left > right) {
        return right;
    }
    return left;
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

inline fun pushSlashLog(head: Cell?, addr: Address, amount: Int, reason: Int): Cell? {
    let entry = beginCell()
        .storeUint(now(), 64)
        .storeAddress(addr)
        .storeCoins(amount)
        .storeUint(reason, 32)
        .endCell();
    let newHead = beginCell().storeMaybeRef(head).storeRef(entry).endCell();
    return trimLog(newHead, 256);
}

inline fun pushReputationLog(head: Cell?, addr: Address, rep: Int, delta: Int, source: Int): Cell? {
    let entry = beginCell()
        .storeUint(now(), 64)
        .storeAddress(addr)
        .storeUint(rep, 16)
        .storeInt(delta, 32)
        .storeUint(source, 8)
        .endCell();
    let newHead = beginCell().storeMaybeRef(head).storeRef(entry).endCell();
    return trimLog(newHead, 256);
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

contract NodeRegistryV2 {
    minStake: Int as coins;
    owner: Address;
    requestManager: Address;
    stakeWeightPct: Int as uint16;
    reputationWeightPct: Int as uint16;
    performanceWeightPct: Int as uint16;
    stakeScale: Int as coins;
    maxSlashPct: Int as uint16;
    maxReputationChange: Int as uint16;
    heartbeatGraceSec: Int as uint32;
    healthOracle: Address;
    governanceRegistry: Address;
    governanceEnabled: Bool;
    nodes: Cell?;
    nodeCount: Int as uint32;
    treasury: Int as coins;
    slashLog: Cell?;
    reputationLog: Cell?;

    init(minStake: Int as coins, owner: Address, requestManager: Address) {
        self.minStake = minStake;
        self.owner = owner;
        self.requestManager = requestManager;
        self.stakeWeightPct = 4000;       // 40%
        self.reputationWeightPct = 4000;  // 40%
        self.performanceWeightPct = 2000; // 20%
        self.stakeScale = ton("1");       // 1 TON == 1 weight unit by default
        self.maxSlashPct = 5000;          // 50% per event for non-owner senders
        self.maxReputationChange = 1000;  // +/-10% per update for non-owner
        self.heartbeatGraceSec = 900;     // 15 minutes
        self.healthOracle = owner;
        self.governanceRegistry = owner;
        self.governanceEnabled = false;
        self.nodeCount = 0;
        self.treasury = 0;
        self.slashLog = null;
        self.reputationLog = null;
    }

    external(msg: RegisterNode) {
        acceptMessage();
        let ctx = context();
        throwUnless(4001, ctx.value >= self.minStake);
        let who = sender();
        let pk = msg.pubkey;
        throwUnless(4002, !nodeExists(self.nodes, who));

        let entry = beginCell()
            .storeAddress(who)
            .storeUint(pk, 256)
            .storeCoins(ctx.value)
            .storeCoins(0)
            .storeInt(0, 32)
            .storeUint(1, 8)
            .storeUint(now(), 64)
            .storeUint(0, 1)
            .storeUint(10000, 16) // reputation: 100% по умолчанию
            .storeUint(10000, 16) // performance: 100% по умолчанию
            .storeUint(0, 32) // totalRequests
            .storeUint(0, 32) // successfulRequests
            .storeUint(0, 16) // slashedCount
            .endCell();

        self.nodes = pushList(self.nodes, entry);
        self.nodeCount += 1;

        message(MessageParameters {
            to: self.requestManager,
            value: 0,
            mode: SendIgnoreErrors,
            bounce: false,
            body: AddNodeNotify { nodeAddr: who, pubkey: pk }.toCell()
        });
        if (self.governanceEnabled) {
            message(MessageParameters {
                to: self.governanceRegistry,
                value: 0,
                mode: SendIgnoreErrors,
                bounce: false,
                body: AddNodeNotify { nodeAddr: who, pubkey: pk }.toCell()
            });
        }
        self.pushWeightUpdate(who, ctx.value, 10000, 10000);
        emit(NodeRegistered { nodeAddr: who, pubkey: pk }.toCell());
        emit(StakeUpdated { nodeAddr: who, stake: ctx.value, lockedStake: 0 }.toCell());
    }

    external(msg: TopupStake) {
        acceptMessage();
        let who = sender();
        let delta = context().value;
        throwUnless(4003, delta > 0);
        if (msg.amount > 0) {
            throwUnless(4004, delta >= msg.amount);
        }
        let res = self.addStake(self.nodes, who, delta);
        throwUnless(4005, res.found);
        self.nodes = res.head;
        let info = findNode(self.nodes, who);
        self.pushWeightUpdate(who, info.stake + info.lockedStake, info.reputation, info.performance);
    }

    external(msg: WithdrawStake) {
        acceptMessage();
        let who = sender();
        throwUnless(4006, msg.amount > 0);
        let res = self.withdrawStake(self.nodes, who, msg.amount);
        throwUnless(4007, res.found);
        self.nodes = res.head;
        message(MessageParameters {
            to: who,
            value: msg.amount,
            mode: SendIgnoreErrors,
            bounce: false,
            body: null
        });
        let info = findNode(self.nodes, who);
        self.pushWeightUpdate(who, info.stake + info.lockedStake, info.reputation, info.performance);
    }

    external(msg: Heartbeat) {
        acceptMessage();
        let who = sender();
        let res = self.updateHeartbeat(self.nodes, who, msg.ts);
        throwUnless(4008, res.found);
        self.nodes = res.head;
    }

    external(msg: SlashNode) {
        acceptMessage();
        throwUnless(4002, sender() == self.requestManager || sender() == self.owner);
        let res = self.applySlash(self.nodes, msg.nodeAddr, msg.amount, msg.reason, sender());
        self.nodes = res.head;
        if (res.found) {
            self.treasury += res.slashed;
            self.slashLog = pushSlashLog(self.slashLog, msg.nodeAddr, res.slashed, msg.reason);
            message(MessageParameters {
                to: self.owner,
                value: 0,
                mode: SendIgnoreErrors,
                bounce: false,
                body: null
            });
            let info = findNode(self.nodes, msg.nodeAddr);
            self.pushWeightUpdate(msg.nodeAddr, info.stake + info.lockedStake, info.reputation, info.performance);
        }
    }

    get fun getNodeCount(): Int {
        return self.nodeCount;
    }

    get fun getLinks(): NodeRegistryLinks {
        return NodeRegistryLinks {
            owner: self.owner,
            requestManager: self.requestManager,
            governanceRegistry: self.governanceRegistry,
            healthOracle: self.healthOracle,
            governanceEnabled: self.governanceEnabled ? 1 : 0
        };
    }

    get fun getNode(addr: Address): NodeInfo {
        return findNode(self.nodes, addr);
    }

    receive() { cashback(sender()); }

    fun applySlash(cursor: Cell?, target: Address, amount: Int, reason: Int, actor: Address): NodeSlashResult {
        if (cursor == null) {
            return NodeSlashResult { head: null, found: false, slashed: 0 };
        }
        let slice = cursor!!.beginParse();
        let prev = slice.loadMaybeRef();
        let entryRef = slice.loadRef();
        let entry = entryRef.beginParse();
        let addr = entry.loadAddress();
        let pk = entry.loadUint(256);
        let stake = entry.loadCoins();
        let locked = entry.loadCoins();
        let perf = entry.loadInt(32);
        let status = entry.loadUint(8);
        let lastHeartbeat = entry.loadUint(64);
        let suspended = entry.loadUint(1);
        let hasNewFields = entry.bits() >= 16;
        let reputation = hasNewFields ? entry.loadUint(16) : 10000;
        let performance = hasNewFields ? entry.loadUint(16) : 10000;
        let totalReqs = hasNewFields && entry.bits() >= 32 ? entry.loadUint(32) : 0;
        let successReqs = hasNewFields && entry.bits() >= 32 ? entry.loadUint(32) : 0;
        let slashedCount = hasNewFields && entry.bits() >= 16 ? entry.loadUint(16) : 0;

        if (addr == target) {
            let totalStake = stake + locked;
            if (actor != self.owner) {
                let maxSlash = (totalStake * self.maxSlashPct) / 10000;
                throwUnless(4018, amount <= maxSlash);
            }
            let fromLocked = minAmount(amount, locked);
            let rem = amount - fromLocked;
            let fromStake = minAmount(rem, stake);
            let newLocked = locked - fromLocked;
            let newStake = stake - fromStake;
            let total = newStake + newLocked;
            let suspendedFlag = (total < self.minStake) ? 1 : suspended;
            let newEntry = beginCell()
                .storeAddress(addr)
                .storeUint(pk, 256)
                .storeCoins(newStake)
                .storeCoins(newLocked)
                .storeInt(perf, 32)
                .storeUint(status, 8)
                .storeUint(lastHeartbeat, 64)
                .storeUint(suspendedFlag, 1)
                .storeUint(reputation, 16)
                .storeUint(performance, 16)
                .storeUint(totalReqs, 32)
                .storeUint(successReqs, 32)
                .storeUint(slashedCount + 1, 16)
                .endCell();
            let newHead = beginCell().storeMaybeRef(prev).storeRef(newEntry).endCell();
            emit(NodeSlashed { nodeAddr: addr, amount: fromLocked + fromStake, reason: reason }.toCell());
            emit(StakeUpdated { nodeAddr: addr, stake: newStake, lockedStake: newLocked }.toCell());
            return NodeSlashResult { head: newHead, found: true, slashed: fromLocked + fromStake };
        }

        let sub = self.applySlash(prev, target, amount, reason, actor);
        if (!sub.found) {
            return NodeSlashResult { head: cursor, found: false, slashed: 0 };
        }
        let rebuilt = beginCell().storeMaybeRef(sub.head).storeRef(entryRef).endCell();
        return NodeSlashResult { head: rebuilt, found: true, slashed: sub.slashed };
    }

    fun addStake(cursor: Cell?, target: Address, delta: Int): NodeUpdateResult {
        if (cursor == null) {
            return NodeUpdateResult { head: null, found: false };
        }
        let slice = cursor!!.beginParse();
        let prev = slice.loadMaybeRef();
        let entryRef = slice.loadRef();
        let entry = entryRef.beginParse();
        let addr = entry.loadAddress();
        let pk = entry.loadUint(256);
        let stake = entry.loadCoins();
        let locked = entry.loadCoins();
        let perf = entry.loadInt(32);
        let status = entry.loadUint(8);
        let lastHeartbeat = entry.loadUint(64);
        let suspended = entry.loadUint(1);
        let hasNewFields = entry.bits() >= 16;
        let reputation = hasNewFields ? entry.loadUint(16) : 10000;
        let performance = hasNewFields ? entry.loadUint(16) : 10000;
        let totalReqs = hasNewFields && entry.bits() >= 32 ? entry.loadUint(32) : 0;
        let successReqs = hasNewFields && entry.bits() >= 32 ? entry.loadUint(32) : 0;
        let slashedCount = hasNewFields && entry.bits() >= 16 ? entry.loadUint(16) : 0;
        if (addr == target) {
            let newStake = stake + delta;
            let suspendedFlag = newStake + locked >= self.minStake ? 0 : suspended;
            let newEntry = beginCell()
                .storeAddress(addr)
                .storeUint(pk, 256)
                .storeCoins(newStake)
                .storeCoins(locked)
                .storeInt(perf, 32)
                .storeUint(status, 8)
                .storeUint(lastHeartbeat, 64)
                .storeUint(suspendedFlag, 1)
                .storeUint(reputation, 16)
                .storeUint(performance, 16)
                .storeUint(totalReqs, 32)
                .storeUint(successReqs, 32)
                .storeUint(slashedCount, 16)
                .endCell();
            emit(StakeUpdated { nodeAddr: addr, stake: newStake, lockedStake: locked }.toCell());
            return NodeUpdateResult { head: beginCell().storeMaybeRef(prev).storeRef(newEntry).endCell(), found: true };
        }
        let res = self.addStake(prev, target, delta);
        if (!res.found) {
            return NodeUpdateResult { head: cursor, found: false };
        }
        let rebuilt = beginCell().storeMaybeRef(res.head).storeRef(entryRef).endCell();
        return NodeUpdateResult { head: rebuilt, found: true };
    }

    fun withdrawStake(cursor: Cell?, target: Address, amount: Int): NodeUpdateResult {
        if (cursor == null) {
            return NodeUpdateResult { head: null, found: false };
        }
        let slice = cursor!!.beginParse();
        let prev = slice.loadMaybeRef();
        let entryRef = slice.loadRef();
        let entry = entryRef.beginParse();
        let addr = entry.loadAddress();
        let pk = entry.loadUint(256);
        let stake = entry.loadCoins();
        let locked = entry.loadCoins();
        let perf = entry.loadInt(32);
        let status = entry.loadUint(8);
        let lastHeartbeat = entry.loadUint(64);
        let suspended = entry.loadUint(1);
        let hasNewFields = entry.bits() >= 16;
        let reputation = hasNewFields ? entry.loadUint(16) : 10000;
        let performance = hasNewFields ? entry.loadUint(16) : 10000;
        let totalReqs = hasNewFields && entry.bits() >= 32 ? entry.loadUint(32) : 0;
        let successReqs = hasNewFields && entry.bits() >= 32 ? entry.loadUint(32) : 0;
        let slashedCount = hasNewFields && entry.bits() >= 16 ? entry.loadUint(16) : 0;
        if (addr == target) {
            let available = stake - locked;
            throwUnless(4009, available >= amount);
            let newStake = stake - amount;
            let suspendedFlag = newStake >= self.minStake ? suspended : 1;
            let newEntry = beginCell()
                .storeAddress(addr)
                .storeUint(pk, 256)
                .storeCoins(newStake)
                .storeCoins(locked)
                .storeInt(perf, 32)
                .storeUint(status, 8)
                .storeUint(lastHeartbeat, 64)
                .storeUint(suspendedFlag, 1)
                .storeUint(reputation, 16)
                .storeUint(performance, 16)
                .storeUint(totalReqs, 32)
                .storeUint(successReqs, 32)
                .storeUint(slashedCount, 16)
                .endCell();
            emit(StakeUpdated { nodeAddr: addr, stake: newStake, lockedStake: locked }.toCell());
            return NodeUpdateResult { head: beginCell().storeMaybeRef(prev).storeRef(newEntry).endCell(), found: true };
        }
        let res = self.withdrawStake(prev, target, amount);
        if (!res.found) {
            return NodeUpdateResult { head: cursor, found: false };
        }
        let rebuilt = beginCell().storeMaybeRef(res.head).storeRef(entryRef).endCell();
        return NodeUpdateResult { head: rebuilt, found: true };
    }

    fun updateHeartbeat(cursor: Cell?, target: Address, ts: Int): NodeUpdateResult {
        if (cursor == null) {
            return NodeUpdateResult { head: null, found: false };
        }
        let slice = cursor!!.beginParse();
        let prev = slice.loadMaybeRef();
        let entryRef = slice.loadRef();
        let entry = entryRef.beginParse();
        let addr = entry.loadAddress();
        let pk = entry.loadUint(256);
        let stake = entry.loadCoins();
        let locked = entry.loadCoins();
        let perf = entry.loadInt(32);
        let status = entry.loadUint(8);
        let lastHeartbeat = entry.loadUint(64);
        let suspended = entry.loadUint(1);
        let hasNewFields = entry.bits() >= 16;
        let reputation = hasNewFields ? entry.loadUint(16) : 10000;
        let performance = hasNewFields ? entry.loadUint(16) : 10000;
        let totalReqs = hasNewFields && entry.bits() >= 32 ? entry.loadUint(32) : 0;
        let successReqs = hasNewFields && entry.bits() >= 32 ? entry.loadUint(32) : 0;
        let slashedCount = hasNewFields && entry.bits() >= 16 ? entry.loadUint(16) : 0;
        if (addr == target) {
            let heartbeat = ts > 0 ? ts : now();
            let isStale = (now() - heartbeat) > self.heartbeatGraceSec;
            let suspendedFlag = (suspended != 0 || isStale || (stake + locked < self.minStake)) ? 1 : 0;
            let newEntry = beginCell()
                .storeAddress(addr)
                .storeUint(pk, 256)
                .storeCoins(stake)
                .storeCoins(locked)
                .storeInt(perf, 32)
                .storeUint(status, 8)
                .storeUint(heartbeat, 64)
                .storeUint(suspendedFlag, 1)
                .storeUint(reputation, 16)
                .storeUint(performance, 16)
                .storeUint(totalReqs, 32)
                .storeUint(successReqs, 32)
                .storeUint(slashedCount, 16)
                .endCell();
            emit(HeartbeatReceived { nodeAddr: addr, ts: heartbeat }.toCell());
            return NodeUpdateResult { head: beginCell().storeMaybeRef(prev).storeRef(newEntry).endCell(), found: true };
        }
        let res = self.updateHeartbeat(prev, target, ts);
        if (!res.found) {
            return NodeUpdateResult { head: cursor, found: false };
        }
        let rebuilt = beginCell().storeMaybeRef(res.head).storeRef(entryRef).endCell();
        return NodeUpdateResult { head: rebuilt, found: true };
    }

    external(msg: UpdateReputation) {
        acceptMessage();
        throwUnless(4010, sender() == self.requestManager || sender() == self.owner);
        let res = self.updateReputation(self.nodes, msg.nodeAddr, msg.reputation, sender());
        throwUnless(4011, res.found);
        self.nodes = res.head;
        emit(ReputationUpdated { nodeAddr: msg.nodeAddr, reputation: msg.reputation }.toCell());
        let info = findNode(self.nodes, msg.nodeAddr);
        self.pushWeightUpdate(msg.nodeAddr, info.stake + info.lockedStake, msg.reputation, info.performance);
    }

    external(msg: UpdatePerformance) {
        acceptMessage();
        throwUnless(4012, sender() == self.requestManager || sender() == self.owner);
        let res = self.updatePerformance(self.nodes, msg.nodeAddr, msg.success);
        throwUnless(4013, res.found);
        self.nodes = res.head;
        let info = findNode(self.nodes, msg.nodeAddr);
        self.pushWeightUpdate(msg.nodeAddr, info.stake + info.lockedStake, info.reputation, info.performance);
    }

    external(msg: SetWeightCoefficients) {
        acceptMessage();
        throwUnless(4014, sender() == self.owner);
        throwUnless(4015, msg.stakeWeightPct + msg.reputationWeightPct + msg.performanceWeightPct == 10000);
        throwUnless(4016, msg.stakeWeightPct >= 0 && msg.reputationWeightPct >= 0 && msg.performanceWeightPct >= 0);
        throwUnless(4017, msg.stakeScale > 0);
        self.stakeWeightPct = msg.stakeWeightPct;
        self.reputationWeightPct = msg.reputationWeightPct;
        self.performanceWeightPct = msg.performanceWeightPct;
        self.stakeScale = msg.stakeScale;
    }

    receive(msg: SetModerationConfig) {
        acceptMessage();
        throwUnless(4021, sender() == self.owner);
        throwUnless(4022, msg.maxSlashPct <= 10000 && msg.maxReputationChange <= 10000);
        throwUnless(4023, msg.heartbeatGraceSec > 0 && msg.heartbeatGraceSec <= 86_400);
        self.maxSlashPct = msg.maxSlashPct;
        self.maxReputationChange = msg.maxReputationChange;
        self.heartbeatGraceSec = msg.heartbeatGraceSec;
        self.healthOracle = msg.healthOracle;
    }

    receive(msg: SetRequestManager) {
        acceptMessage();
        throwUnless(4026, sender() == self.owner);
        self.requestManager = msg.rm;
    }

    receive(msg: SetGovernanceRegistry) {
        acceptMessage();
        throwUnless(4025, sender() == self.owner);
        self.governanceRegistry = msg.registry;
        self.governanceEnabled = msg.enabled != 0;
    }

    external(msg: HealthOracleNotify) {
        acceptMessage();
        throwUnless(4020, sender() == self.healthOracle);
        let res = self.updateHealth(self.nodes, msg.nodeAddr, msg.healthy, msg.uptimeBps, msg.reason);
        throwUnless(4024, res.found);
        self.nodes = res.head;
        let info = findNode(self.nodes, msg.nodeAddr);
        self.pushWeightUpdate(msg.nodeAddr, info.stake + info.lockedStake, info.reputation, info.performance);
    }

    fun pushWeightUpdate(addr: Address, stakeTotal: Int, reputation: Int, performance: Int) {
        let weight = self.computeWeight(stakeTotal, reputation, performance);
        message(MessageParameters {
            to: self.requestManager,
            value: 0,
            mode: SendIgnoreErrors,
            bounce: false,
            body: NodeWeightNotify { nodeAddr: addr, weight: weight }.toCell()
        });
    }

    inline fun computeWeight(stakeTotal: Int, reputation: Int, performance: Int): Int {
        let stakeUnit = self.stakeScale > 0 ? stakeTotal / self.stakeScale : 0;
        let wStake = (stakeUnit * self.stakeWeightPct) / 10000;
        let wRep = (reputation * self.reputationWeightPct) / 10000;
        let wPerf = (performance * self.performanceWeightPct) / 10000;
        let sum = wStake + wRep + wPerf;
        if (sum <= 0) {
            return 1;
        }
        return sum;
    }

    get fun getSlashHistory(limit: Int): Cell? {
        return takeLog(self.slashLog, limit);
    }

    get fun getReputationHistory(limit: Int): Cell? {
        return takeLog(self.reputationLog, limit);
    }

    fun updateReputation(cursor: Cell?, target: Address, newReputation: Int, actor: Address): NodeUpdateResult {
        if (cursor == null) {
            return NodeUpdateResult { head: null, found: false };
        }
        let slice = cursor!!.beginParse();
        let prev = slice.loadMaybeRef();
        let entryRef = slice.loadRef();
        let entry = entryRef.beginParse();
        let addr = entry.loadAddress();
        let pk = entry.loadUint(256);
        let stake = entry.loadCoins();
        let locked = entry.loadCoins();
        let perf = entry.loadInt(32);
        let status = entry.loadUint(8);
        let lastHeartbeat = entry.loadUint(64);
        let suspended = entry.loadUint(1);
        let hasNewFields = entry.bits() >= 16;
        let _oldRep = hasNewFields ? entry.loadUint(16) : 10000;
        let oldPerf = hasNewFields ? entry.loadUint(16) : 10000;
        let totalReqs = hasNewFields && entry.bits() >= 32 ? entry.loadUint(32) : 0;
        let successReqs = hasNewFields && entry.bits() >= 32 ? entry.loadUint(32) : 0;
        let slashed = hasNewFields && entry.bits() >= 16 ? entry.loadUint(16) : 0;
        
        if (addr == target) {
            let delta = newReputation - _oldRep;
            if (actor != self.owner) {
                throwUnless(4019, delta <= self.maxReputationChange && delta >= 0 - self.maxReputationChange);
            }
            let newEntry = beginCell()
                .storeAddress(addr)
                .storeUint(pk, 256)
                .storeCoins(stake)
                .storeCoins(locked)
                .storeInt(perf, 32)
                .storeUint(status, 8)
                .storeUint(lastHeartbeat, 64)
                .storeUint(suspended, 1)
                .storeUint(newReputation, 16)
                .storeUint(oldPerf, 16)
                .storeUint(totalReqs, 32)
                .storeUint(successReqs, 32)
                .storeUint(slashed, 16)
                .endCell();
            self.reputationLog = pushReputationLog(self.reputationLog, addr, newReputation, delta, actor == self.owner ? 1 : 2);
            return NodeUpdateResult { head: beginCell().storeMaybeRef(prev).storeRef(newEntry).endCell(), found: true };
        }
        let res = self.updateReputation(prev, target, newReputation, actor);
        if (!res.found) {
            return NodeUpdateResult { head: cursor, found: false };
        }
        let rebuilt = beginCell().storeMaybeRef(res.head).storeRef(entryRef).endCell();
        return NodeUpdateResult { head: rebuilt, found: true };
    }
    
    fun updatePerformance(cursor: Cell?, target: Address, success: Bool): NodeUpdateResult {
        if (cursor == null) {
            return NodeUpdateResult { head: null, found: false };
        }
        let slice = cursor!!.beginParse();
        let prev = slice.loadMaybeRef();
        let entryRef = slice.loadRef();
        let entry = entryRef.beginParse();
        let addr = entry.loadAddress();
        let pk = entry.loadUint(256);
        let stake = entry.loadCoins();
        let locked = entry.loadCoins();
        let perf = entry.loadInt(32);
        let status = entry.loadUint(8);
        let lastHeartbeat = entry.loadUint(64);
        let suspended = entry.loadUint(1);
        let hasNewFields = entry.bits() >= 16;
        let reputation = hasNewFields ? entry.loadUint(16) : 10000;
        let oldPerf = hasNewFields ? entry.loadUint(16) : 10000;
        let totalReqs = hasNewFields && entry.bits() >= 32 ? entry.loadUint(32) : 0;
        let successReqs = hasNewFields && entry.bits() >= 32 ? entry.loadUint(32) : 0;
        let slashed = hasNewFields && entry.bits() >= 16 ? entry.loadUint(16) : 0;

        if (addr == target) {
            let newTotalReqs = totalReqs + 1;
            let newSuccessReqs = success ? successReqs + 1 : successReqs;
            let newPerformance = newTotalReqs > 0 ? (newSuccessReqs * 10000) / newTotalReqs : 10000;
            let newEntry = beginCell()
                .storeAddress(addr)
                .storeUint(pk, 256)
                .storeCoins(stake)
                .storeCoins(locked)
                .storeInt(perf, 32)
                .storeUint(status, 8)
                .storeUint(lastHeartbeat, 64)
                .storeUint(suspended, 1)
                .storeUint(reputation, 16)
                .storeUint(newPerformance, 16)
                .storeUint(newTotalReqs, 32)
                .storeUint(newSuccessReqs, 32)
                .storeUint(slashed, 16)
                .endCell();
            emit(PerformanceUpdated { nodeAddr: addr, performance: newPerformance }.toCell());
            return NodeUpdateResult { head: beginCell().storeMaybeRef(prev).storeRef(newEntry).endCell(), found: true };
        }
        let res = self.updatePerformance(prev, target, success);
        if (!res.found) {
            return NodeUpdateResult { head: cursor, found: false };
        }
        let rebuilt = beginCell().storeMaybeRef(res.head).storeRef(entryRef).endCell();
        return NodeUpdateResult { head: rebuilt, found: true };
    }

    fun updateHealth(cursor: Cell?, target: Address, healthy: Bool, uptime: Int, reason: Int): NodeUpdateResult {
        if (cursor == null) {
            return NodeUpdateResult { head: null, found: false };
        }
        let slice = cursor!!.beginParse();
        let prev = slice.loadMaybeRef();
        let entryRef = slice.loadRef();
        let entry = entryRef.beginParse();
        let addr = entry.loadAddress();
        let pk = entry.loadUint(256);
        let stake = entry.loadCoins();
        let locked = entry.loadCoins();
        let perf = entry.loadInt(32);
        let status = entry.loadUint(8);
        let lastHeartbeat = entry.loadUint(64);
        let suspended = entry.loadUint(1);
        let hasNewFields = entry.bits() >= 16;
        let reputation = hasNewFields ? entry.loadUint(16) : 10000;
        let performance = hasNewFields ? entry.loadUint(16) : 10000;
        let totalReqs = hasNewFields && entry.bits() >= 32 ? entry.loadUint(32) : 0;
        let successReqs = hasNewFields && entry.bits() >= 32 ? entry.loadUint(32) : 0;
        let slashed = hasNewFields && entry.bits() >= 16 ? entry.loadUint(16) : 0;

        if (addr == target) {
            let susp = healthy ? 0 : 1;
            let newPerf = performance;
            if (!healthy && uptime < 9000) { // drop perf if uptime <90%
                newPerf = (performance * uptime) / 10000;
            }
            let newEntry = beginCell()
                .storeAddress(addr)
                .storeUint(pk, 256)
                .storeCoins(stake)
                .storeCoins(locked)
                .storeInt(perf, 32)
                .storeUint(status, 8)
                .storeUint(lastHeartbeat, 64)
                .storeUint(susp, 1)
                .storeUint(reputation, 16)
                .storeUint(newPerf, 16)
                .storeUint(totalReqs, 32)
                .storeUint(successReqs, 32)
                .storeUint(slashed, 16)
                .endCell();
            return NodeUpdateResult { head: beginCell().storeMaybeRef(prev).storeRef(newEntry).endCell(), found: true };
        }
        let res = self.updateHealth(prev, target, healthy, uptime, reason);
        if (!res.found) {
            return NodeUpdateResult { head: cursor, found: false };
        }
        let rebuilt = beginCell().storeMaybeRef(res.head).storeRef(entryRef).endCell();
        return NodeUpdateResult { head: rebuilt, found: true };
    }

}


