// StakingPool.tact — on-chain staking pool with reward accrual

message(0x1b4dbd58) StakeDeposit { }
message(0x4ee4edae) StakeWithdraw { amount: Int as coins; }
message(0x094a1f7c) ClaimRewards { }
message(0xf247a673) FundRewards { }
message(0xc7f37068) SetStakingParams { apyBps: Int as uint16; maxInflationPct: Int as uint16; epochSeconds: Int as uint32; }
message(0x0e23de1a) StakingParamsNotify { apyBps: Int as uint16; maxInflationPct: Int as uint16; epochSeconds: Int as uint32; }
message(0xc66a3fbf) SlashStake { staker: Address; amount: Int as coins; }
message(0x70373fea) TransferOwnership { newOwner: Address; }
message(0xe286da87) SetEconomicsManager { econ: Address; }
message(0x6ed216f0) SetNodeRegistry { registry: Address; }
message(0x763f95f4) SetRequestManager { rm: Address; }

struct StakeInfo {
    found: Bool;
    amount: Int as coins;
    rewardDebt: Int;
}

struct StakeView {
    found: Bool;
    amount: Int as coins;
    pending: Int as coins;
}

struct PoolView {
    totalStaked: Int as coins;
    unallocatedRewards: Int as coins;
    accRewardPerShare: Int;
    lastAccrualTs: Int as uint64;
    apyBps: Int as uint16;
    maxInflationPct: Int as uint16;
    epochSeconds: Int as uint32;
}

struct StakingPoolLinks {
    owner: Address;
    economicsManager: Address;
    nodeRegistry: Address;
    requestManager: Address;
}

struct AccrualPreview {
    accRewardPerShare: Int;
    unallocated: Int as coins;
    asOfTs: Int as uint64;
}

struct AccrualEntry {
    ts: Int as uint64;
    reward: Int as coins;
    totalStaked: Int as coins;
    unallocated: Int as coins;
}

struct AccrualResult {
    head: Cell?;
    count: Int as uint16;
}

struct SlashResult { head: Cell?; found: Bool; slashed: Int as coins; }

const ACC_PRECISION: Int = 1_000_000_000;
const SECONDS_IN_YEAR: Int = 31_557_600;
const ACCRUAL_HISTORY_MAX: Int = 256;

const ERR_DEPOSIT_ZERO: Int = 8001;
const ERR_WITHDRAW_ZERO: Int = 8002;
const ERR_NO_STAKE: Int = 8003;
const ERR_FUND_ZERO: Int = 8004;
const ERR_NOT_OWNER_POOL: Int = 8005;
const ERR_BAD_PARAMS: Int = 8006;

inline fun computeReward(elapsed: Int, available: Int, total: Int, apy: Int, maxInflation: Int): Int {
    if (elapsed <= 0 || total == 0) {
        return 0;
    }
    let reward = (total * apy * elapsed) / (SECONDS_IN_YEAR * 10000);
    let cap = (total * maxInflation) / 10000;
    let bounded = reward > cap ? cap : reward;
    if (bounded > available) {
        return available;
    }
    return bounded;
}

inline fun pendingRewardWithAcc(amount: Int, rewardDebt: Int, acc: Int): Int {
    if (amount == 0) {
        return 0;
    }
    let accrued = (amount * acc) / ACC_PRECISION;
    let pending = accrued - rewardDebt;
    if (pending < 0) {
        return 0;
    }
    return pending;
}

inline fun ensureParams(apyBps: Int, maxInflationPct: Int, epochSeconds: Int) {
    throwUnless(ERR_BAD_PARAMS, apyBps >= 0 && apyBps <= 50000);
    throwUnless(ERR_BAD_PARAMS, maxInflationPct >= 0 && maxInflationPct <= 10000);
    throwUnless(ERR_BAD_PARAMS, epochSeconds > 0 && epochSeconds <= SECONDS_IN_YEAR);
}

inline fun pay(to: Address, amount: Int) {
    if (amount <= 0) {
        return;
    }
    message(MessageParameters {
        to: to,
        value: amount,
        mode: SendIgnoreErrors,
        bounce: false,
        body: null
    });
}

inline fun pushAccrual(head: Cell?, ts: Int, reward: Int, total: Int, unalloc: Int): Cell {
    let entry = beginCell()
        .storeUint(ts, 64)
        .storeCoins(reward)
        .storeCoins(total)
        .storeCoins(unalloc)
        .endCell();
    return beginCell().storeMaybeRef(head).storeRef(entry).endCell();
}

inline fun takeAccruals(head: Cell?, limit: Int): Cell? {
    if (head == null || limit == 0) {
        return null;
    }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let entryRef = slice.loadRef();
    let rest = takeAccruals(prev, limit - 1);
    return beginCell().storeMaybeRef(rest).storeRef(entryRef).endCell();
}

inline fun trimAccruals(head: Cell?, max: Int): Cell? {
    if (head == null || max <= 0) {
        return null;
    }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let entryRef = slice.loadRef();
    let trimmedPrev = trimAccruals(prev, max - 1);
    return beginCell().storeMaybeRef(trimmedPrev).storeRef(entryRef).endCell();
}

contract StakingPool {
    owner: Address;
    economicsManager: Address;
    nodeRegistry: Address;
    requestManager: Address;
    accRewardPerShare: Int;
    totalStaked: Int as coins;
    unallocatedRewards: Int as coins;
    lastAccrualTs: Int as uint64;
    apyBps: Int as uint16;
    maxInflationPct: Int as uint16;
    epochSeconds: Int as uint32;
    stakes: Cell?;
    accrualHistory: Cell?;

    init(owner: Address, economicsManager: Address, nodeRegistry: Address, requestManager: Address) {
        self.owner = owner;
        self.economicsManager = economicsManager;
        self.nodeRegistry = nodeRegistry;
        self.requestManager = requestManager;
        self.accRewardPerShare = 0;
        self.totalStaked = 0;
        self.unallocatedRewards = 0;
        self.lastAccrualTs = now();
        self.apyBps = 1200; // 12% APR by default
        self.maxInflationPct = 5000; // cap per accrual window
        self.epochSeconds = 86_400;
        self.stakes = null;
        self.accrualHistory = null;
    }

    receive(msg: StakeDeposit) {
        acceptMessage();
        let amount = context().value;
        throwUnless(ERR_DEPOSIT_ZERO, amount > 0);
        self.accrueRewards();
        let who = sender();
        let info = self.getStakeInternal(self.stakes, who);
        let pending = pendingRewardWithAcc(info.amount, info.rewardDebt, self.accRewardPerShare);
        self.stakes = self.setStake(self.stakes, who, info.amount + amount, self.accRewardPerShare);
        self.totalStaked += amount;
        pay(who, pending);
    }

    receive(msg: StakeWithdraw) {
        acceptMessage();
        throwUnless(ERR_WITHDRAW_ZERO, msg.amount > 0);
        self.accrueRewards();
        let who = sender();
        let info = self.getStakeInternal(self.stakes, who);
        throwUnless(ERR_NO_STAKE, info.found && info.amount >= msg.amount);
        let pending = pendingRewardWithAcc(info.amount, info.rewardDebt, self.accRewardPerShare);
        let newAmount = info.amount - msg.amount;
        self.stakes = self.setStake(self.stakes, who, newAmount, self.accRewardPerShare);
        self.totalStaked -= msg.amount;
        pay(who, pending + msg.amount);
    }

    receive(msg: ClaimRewards) {
        acceptMessage();
        self.accrueRewards();
        let who = sender();
        let info = self.getStakeInternal(self.stakes, who);
        throwUnless(ERR_NO_STAKE, info.found);
        let pending = pendingRewardWithAcc(info.amount, info.rewardDebt, self.accRewardPerShare);
        self.stakes = self.setStake(self.stakes, who, info.amount, self.accRewardPerShare);
        pay(who, pending);
    }

    receive(msg: FundRewards) {
        acceptMessage();
        let delta = context().value;
        throwUnless(ERR_FUND_ZERO, delta > 0);
        self.unallocatedRewards += delta;
    }

    receive(msg: SetStakingParams) {
        acceptMessage();
        throwUnless(ERR_NOT_OWNER_POOL, sender() == self.owner);
        ensureParams(msg.apyBps, msg.maxInflationPct, msg.epochSeconds);
        self.apyBps = msg.apyBps;
        self.maxInflationPct = msg.maxInflationPct;
        self.epochSeconds = msg.epochSeconds;
    }

    receive(msg: StakingParamsNotify) {
        acceptMessage();
        throwUnless(ERR_NOT_OWNER_POOL, sender() == self.economicsManager);
        ensureParams(msg.apyBps, msg.maxInflationPct, msg.epochSeconds);
        self.apyBps = msg.apyBps;
        self.maxInflationPct = msg.maxInflationPct;
        self.epochSeconds = msg.epochSeconds;
    }

    receive(msg: TransferOwnership) {
        acceptMessage();
        throwUnless(ERR_NOT_OWNER_POOL, sender() == self.owner);
        self.owner = msg.newOwner;
    }

    receive(msg: SetEconomicsManager) {
        acceptMessage();
        throwUnless(ERR_NOT_OWNER_POOL, sender() == self.owner);
        self.economicsManager = msg.econ;
    }

    receive(msg: SetNodeRegistry) {
        acceptMessage();
        throwUnless(ERR_NOT_OWNER_POOL, sender() == self.owner);
        self.nodeRegistry = msg.registry;
    }

    receive(msg: SetRequestManager) {
        acceptMessage();
        throwUnless(ERR_NOT_OWNER_POOL, sender() == self.owner);
        self.requestManager = msg.rm;
    }

    receive(msg: SlashStake) {
        acceptMessage();
        throwUnless(ERR_NOT_OWNER_POOL, sender() == self.nodeRegistry || sender() == self.owner || sender() == self.requestManager);
        self.accrueRewards();
        let who = msg.staker;
        let res = self.slashStakeInternal(self.stakes, who, msg.amount);
        throwUnless(ERR_NO_STAKE, res.found);
        self.stakes = res.head;
        self.totalStaked -= res.slashed;
    }

    receive() {
        let delta = context().value;
        if (delta > 0) {
            acceptMessage();
            self.accrueRewards();
            self.unallocatedRewards += delta;
        }
    }

    get fun getLinks(): StakingPoolLinks {
        return StakingPoolLinks {
            owner: self.owner,
            economicsManager: self.economicsManager,
            nodeRegistry: self.nodeRegistry,
            requestManager: self.requestManager
        };
    }

    get fun getStake(addr: Address): StakeView {
        let preview = self.previewAccrual();
        let info = self.getStakeInternal(self.stakes, addr);
        let pending = pendingRewardWithAcc(info.amount, info.rewardDebt, preview.accRewardPerShare);
        return StakeView { found: info.found, amount: info.amount, pending };
    }

    get fun getPoolState(): PoolView {
        let preview = self.previewAccrual();
        return PoolView {
            totalStaked: self.totalStaked,
            unallocatedRewards: preview.unallocated,
            accRewardPerShare: preview.accRewardPerShare,
            lastAccrualTs: preview.asOfTs,
            apyBps: self.apyBps,
            maxInflationPct: self.maxInflationPct,
            epochSeconds: self.epochSeconds
        };
    }

    get fun getAccruals(limit: Int): Cell? {
        return takeAccruals(self.accrualHistory, limit);
    }

    fun accrueRewards() {
        if (self.totalStaked == 0) {
            self.lastAccrualTs = now();
            return;
        }
        let ts = now();
        let elapsed = ts - self.lastAccrualTs;
        if (elapsed <= 0) {
            return;
        }
        let reward = computeReward(elapsed, self.unallocatedRewards, self.totalStaked, self.apyBps, self.maxInflationPct);
        if (reward > 0) {
            self.accRewardPerShare += (reward * ACC_PRECISION) / self.totalStaked;
            self.unallocatedRewards -= reward;
            self.accrualHistory = pushAccrual(self.accrualHistory, ts, reward, self.totalStaked, self.unallocatedRewards);
            self.accrualHistory = trimAccruals(self.accrualHistory, ACCRUAL_HISTORY_MAX);
        }
        self.lastAccrualTs = ts;
    }

    fun previewAccrual(): AccrualPreview {
        if (self.totalStaked == 0) {
            return AccrualPreview { accRewardPerShare: self.accRewardPerShare, unallocated: self.unallocatedRewards, asOfTs: now() };
        }
        let ts = now();
        let elapsed = ts - self.lastAccrualTs;
        if (elapsed <= 0) {
            return AccrualPreview { accRewardPerShare: self.accRewardPerShare, unallocated: self.unallocatedRewards, asOfTs: self.lastAccrualTs };
        }
        let reward = computeReward(elapsed, self.unallocatedRewards, self.totalStaked, self.apyBps, self.maxInflationPct);
        if (reward == 0) {
            return AccrualPreview { accRewardPerShare: self.accRewardPerShare, unallocated: self.unallocatedRewards, asOfTs: ts };
        }
        let acc = self.accRewardPerShare + (reward * ACC_PRECISION) / self.totalStaked;
        let remaining = self.unallocatedRewards - reward;
        return AccrualPreview { accRewardPerShare: acc, unallocated: remaining, asOfTs: ts };
    }


    fun getStakeInternal(head: Cell?, target: Address): StakeInfo {
        if (head == null) {
            return StakeInfo { found: false, amount: 0, rewardDebt: 0 };
        }
        let slice = head!!.beginParse();
        let prev = slice.loadMaybeRef();
        let entryRef = slice.loadRef();
        let entry = entryRef.beginParse();
        let addr = entry.loadAddress();
        let amount = entry.loadCoins();
        let rewardDebt = entry.loadInt(128);
        if (addr == target) {
            return StakeInfo { found: true, amount, rewardDebt };
        }
        return self.getStakeInternal(prev, target);
    }

    fun setStake(cursor: Cell?, target: Address, amount: Int, acc: Int): Cell? {
        let rewardDebt = (amount * acc) / ACC_PRECISION;
        if (cursor == null) {
            if (amount == 0) {
                return null;
            }
            let entry = beginCell()
                .storeAddress(target)
                .storeCoins(amount)
                .storeInt(rewardDebt, 128)
                .endCell();
            return beginCell().storeMaybeRef(null).storeRef(entry).endCell();
        }
        let slice = cursor!!.beginParse();
        let prev = slice.loadMaybeRef();
        let entryRef = slice.loadRef();
        let entry = entryRef.beginParse();
        let addr = entry.loadAddress();
        let _amount = entry.loadCoins();
        let _rewardDebt = entry.loadInt(128);
        if (addr == target) {
            if (amount == 0) {
                return prev;
            }
            let newEntry = beginCell()
                .storeAddress(addr)
                .storeCoins(amount)
                .storeInt(rewardDebt, 128)
                .endCell();
            return beginCell().storeMaybeRef(prev).storeRef(newEntry).endCell();
        }
        let updatedPrev = self.setStake(prev, target, amount, acc);
        return beginCell().storeMaybeRef(updatedPrev).storeRef(entryRef).endCell();
    }


    fun slashStakeInternal(cursor: Cell?, target: Address, amount: Int): SlashResult {
        if (cursor == null) {
            return SlashResult { head: null, found: false, slashed: 0 };
        }
        let slice = cursor!!.beginParse();
        let prev = slice.loadMaybeRef();
        let entryRef = slice.loadRef();
        let entry = entryRef.beginParse();
        let addr = entry.loadAddress();
        let staked = entry.loadCoins();
        let rewardDebt = entry.loadInt(128);
        if (addr == target) {
            let slashAmount = amount > staked ? staked : amount;
            let newAmount = staked - slashAmount;
            let newRewardDebt = (newAmount * self.accRewardPerShare) / ACC_PRECISION;
            let newEntry = beginCell()
                .storeAddress(addr)
                .storeCoins(newAmount)
                .storeInt(newRewardDebt, 128)
                .endCell();
            return SlashResult { head: beginCell().storeMaybeRef(prev).storeRef(newEntry).endCell(), found: true, slashed: slashAmount };
        }
        let res = self.slashStakeInternal(prev, target, amount);
        if (!res.found) {
            return SlashResult { head: cursor, found: false, slashed: 0 };
        }
        let rebuilt = beginCell().storeMaybeRef(res.head).storeRef(entryRef).endCell();
        return SlashResult { head: rebuilt, found: true, slashed: res.slashed };
    }

}
