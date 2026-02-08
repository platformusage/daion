// EconomicsManager.tact - Расширенная экономическая модель для DAION

// TODO закрыты: интеграция stake/reputation/performance, страховой пул, health/oracle обновления
message(0x38131d9e) UpdateDistributionParams {
    providersPct: Int as uint16;
    treasuryPct: Int as uint16;
    burnPct: Int as uint16;
    rebatePct: Int as uint16;
    insurancePct: Int as uint16;
}

message(0x0dd48eac) SetDynamicFee {
    baseFee: Int as coins;
    priorityMultiplier: Int as uint16; // 10000 = 1.0x
    networkLoadMultiplier: Int as uint16; // 10000 = 1.0x
}

message(0xdb235684) SetReputationWeights {
    stakeWeight: Int as uint16; // 10000 = 100%
    reputationWeight: Int as uint16; // 10000 = 100%
    performanceWeight: Int as uint16; // 10000 = 100%
}

message(0xeb6b5ab1) SetPriorityFee {
    priorityLevel: Int as uint8; // 0-255
    feeMultiplier: Int as uint16; // 10000 = 1.0x
}

message(0xc7f37068) SetStakingParams {
    apyBps: Int as uint16; // 10000 = 100%
    maxInflationPct: Int as uint16; // cap per accrual window, 10000 = 100%
    epochSeconds: Int as uint32;
}

message(0x9da24c2e) UpdateNetworkStats {
    activeNodes: Int as uint32;
    networkLoad: Int as uint16; // 0-10000 (0-100%)
}
message(0xc9604513) HealthOracleNotify {
    networkLoad: Int as uint16;
    priorityMultiplier: Int as uint16; // 10000 = 1.0x
}
message(0xdc783a2c) TokenomicsNotify { providersPct: Int as uint8; treasuryPct: Int as uint8; burnPct: Int as uint8; rebatePct: Int as uint8; insurancePct: Int as uint8; }
message(0x0e23de1a) StakingParamsNotify { apyBps: Int as uint16; maxInflationPct: Int as uint16; epochSeconds: Int as uint32; }
message(0x6fcf2a32) NodeWeightNotify { nodeAddr: Address; weight: Int as uint256; }
message(0xf5efe154) SetRequestManager { newRequestManager: Address; }
message(0x3a702f90) SetStakingPool { newStakingPool: Address; }
message(0xc8ff78bb) SetInsurancePool { newInsurancePool: Address; }
message(0x63fce87b) InsurancePayout { to: Address; amount: Int as coins; reason: Int as uint32; evidence: Int as uint256; }
message(0xbc5c551a) UpdateWeightsFromRegistry { nodeAddr: Address; stake: Int as coins; reputation: Int as uint16; performance: Int as uint16; }
message(0x6ed216f0) SetNodeRegistry { registry: Address; }
message(0x4317d558) SetHealthOracle { oracle: Address; }
message(0xb0bf42ec) RpcHealthNotify { healthy: Int as uint8; reason: Int as uint32; }

message(0xa4396333) DistributionParamsUpdated {
    providersPct: Int as uint16;
    treasuryPct: Int as uint16;
    burnPct: Int as uint16;
    rebatePct: Int as uint16;
    insurancePct: Int as uint16;
}

message(0x034fdafd) DynamicFeeUpdated {
    baseFee: Int as coins;
    priorityMultiplier: Int as uint16;
    networkLoadMultiplier: Int as uint16
}

struct DistributionParams {
    providersPct: Int as uint16;
    treasuryPct: Int as uint16;
    burnPct: Int as uint16;
    rebatePct: Int as uint16;
    insurancePct: Int as uint16;
}

struct DynamicFeeConfig {
    baseFee: Int as coins;
    priorityMultiplier: Int as uint16;
    networkLoadMultiplier: Int as uint16;
}

struct EconomicsLinks {
    owner: Address;
    requestManager: Address;
    stakingPool: Address;
    insurancePool: Address;
    nodeRegistry: Address;
    healthOracle: Address;
}

struct ReputationWeights {
    stakeWeight: Int as uint16;
    reputationWeight: Int as uint16;
    performanceWeight: Int as uint16;
}

struct StakingParams {
    apyBps: Int as uint16;
    maxInflationPct: Int as uint16;
    epochSeconds: Int as uint32;
}

struct NodeRewardShare {
    nodeAddr: Address;
    weight: Int as uint256;
    reward: Int as coins;
}

struct RewardDistribution {
    totalWeight: Int as uint256;
    shares: Cell?;
}

struct DistributionBreakdown {
    providers: Int as coins;
    treasury: Int as coins;
    burn: Int as coins;
    rebate: Int as coins;
    insurance: Int as coins;
}

struct FoldResult {
    count: Int;
    totalWeight: Int;
}

struct BaseFracResult {
    sumBase: Int;
    maxFrac: Int;
    maxFracCount: Int;
    maxFracBestWeight: Int;
    maxFracBestCount: Int;
}

const MAX_NODES: Int = 512;
const SECONDS_IN_YEAR: Int = 31_557_600; // average year in seconds

inline fun ensurePctValid(p: Int, t: Int, b: Int, r: Int, i: Int) {
    throwUnless(7007, p >= 0 && t >= 0 && b >= 0 && r >= 0 && i >= 0);
    throwUnless(7007, p <= 10000 && t <= 10000 && b <= 10000 && r <= 10000 && i <= 10000);
    throwUnless(7007, p + t + b + r + i == 10000);
}

inline fun ensureApyValid(apyBps: Int, maxInflationPct: Int) {
    throwUnless(7014, apyBps >= 0 && apyBps <= 50000); // <= 500% APR
    throwUnless(7015, maxInflationPct >= 0 && maxInflationPct <= 10000);
}

inline fun ensureLoadValid(load: Int) {
    throwUnless(7008, load >= 0 && load <= 10000);
}

inline fun ensureMultiplierValid(multiplier: Int) {
    // Допустимый диапазон: 0.1x - 2.0x
    throwUnless(7009, multiplier >= 1000 && multiplier <= 20000);
}

inline fun ensureNodeCount(count: Int) {
    throwUnless(7010, count <= MAX_NODES);
}

inline fun setPriorityFee(cursor: Cell?, level: Int, multiplier: Int): Cell {
    if (cursor == null) {
        let entry = beginCell()
            .storeUint(level, 8)
            .storeUint(multiplier, 16)
            .endCell();
        return beginCell().storeMaybeRef(null).storeRef(entry).endCell();
    }
    let slice = cursor!!.beginParse();
    let prev = slice.loadMaybeRef();
    let entryRef = slice.loadRef();
    let entry = entryRef.beginParse();
    let lvl = entry.loadUint(8);
    let mult = entry.loadUint(16);
    if (lvl == level) {
        let newEntry = beginCell()
            .storeUint(level, 8)
            .storeUint(multiplier, 16)
            .endCell();
        return beginCell().storeMaybeRef(prev).storeRef(newEntry).endCell();
    }
    let updated = setPriorityFee(prev, level, multiplier);
    return beginCell().storeMaybeRef(updated).storeRef(entryRef).endCell();
}

inline fun foldShares(shares: Cell?): FoldResult {
    if (shares == null) {
        return FoldResult { count: 0, totalWeight: 0 };
    }
    let slice = shares!!.beginParse();
    let prev = slice.loadMaybeRef();
    let entryRef = slice.loadRef();
    let entry = entryRef.beginParse();
    let _addr = entry.loadAddress();
    let weight = entry.loadUint(256);
    let prevRes = foldShares(prev);
    return FoldResult { count: prevRes.count + 1, totalWeight: prevRes.totalWeight + weight };
}

inline fun computeBaseAndFrac(shares: Cell?, totalReward: Int, totalWeight: Int): BaseFracResult {
    if (shares == null || totalWeight == 0) {
        return BaseFracResult { sumBase: 0, maxFrac: 0, maxFracCount: 0, maxFracBestWeight: 0, maxFracBestCount: 0 };
    }
    let slice = shares!!.beginParse();
    let prev = slice.loadMaybeRef();
    let entryRef = slice.loadRef();
    let entry = entryRef.beginParse();
    let _addr = entry.loadAddress();
    let weight = entry.loadUint(256);
    let prevRes = computeBaseAndFrac(prev, totalReward, totalWeight);
    let numer = totalReward * weight;
    let baseReward = numer / totalWeight;
    let frac = numer - (baseReward * totalWeight);
    let sumBase = prevRes.sumBase + baseReward;
    let maxFrac = prevRes.maxFrac;
    let maxCount = prevRes.maxFracCount;
    let bestWeight = prevRes.maxFracBestWeight;
    let bestCount = prevRes.maxFracBestCount;
    if (frac > prevRes.maxFrac) {
        maxFrac = frac;
        maxCount = 1;
        bestWeight = weight;
        bestCount = 1;
    } else if (frac == prevRes.maxFrac && frac > 0) {
        maxCount = prevRes.maxFracCount + 1;
        if (weight > prevRes.maxFracBestWeight) {
            bestWeight = weight;
            bestCount = 1;
        } else if (weight == prevRes.maxFracBestWeight) {
            bestCount = prevRes.maxFracBestCount + 1;
        }
    }
    return BaseFracResult {
        sumBase: sumBase,
        maxFrac: maxFrac,
        maxFracCount: maxCount,
        maxFracBestWeight: bestWeight,
        maxFracBestCount: bestCount
    };
}

inline fun calculateShares(
    shares: Cell?,
    totalReward: Int,
    totalWeight: Int,
    shareBase: Int,
    remLeft: Int,
    maxRemainder: Int,
    maxCount: Int,
    bestWeight: Int,
    bestCount: Int
): Cell? {
    if (shares == null || totalWeight == 0) {
        return null;
    }
    let slice = shares!!.beginParse();
    let prev = slice.loadMaybeRef();
    let entryRef = slice.loadRef();
    let entry = entryRef.beginParse();
    let addr = entry.loadAddress();
    let weight = entry.loadUint(256);
    let baseReward = (totalReward * weight) / totalWeight;
    let remainderForThis = 0;
    let remainderForRest = remLeft;
    let numer = totalReward * weight;
    let frac = numer - (baseReward * totalWeight);
    let nextMaxCount = maxCount;
    let nextBestCount = bestCount;
    if (shareBase > 0 && maxCount > 0 && frac == maxRemainder && weight == bestWeight) {
        remainderForThis = shareBase;
        remainderForRest = remLeft;
        if (remLeft > 0 && bestCount > 0) {
            let hashVal = entryRef.hash();
            let hashMod = hashVal - (hashVal / bestCount) * bestCount;
            if (hashMod < remLeft) {
                remainderForThis += 1;
                remainderForRest = remLeft - 1;
            }
        }
    }
    let rest = calculateShares(prev, totalReward, totalWeight, shareBase, remainderForRest, maxRemainder, nextMaxCount, bestWeight, nextBestCount);
    let reward = baseReward + remainderForThis;
    let newEntry = beginCell()
        .storeAddress(addr)
        .storeUint(weight, 256)
        .storeCoins(reward)
        .endCell();
    return beginCell().storeMaybeRef(rest).storeRef(newEntry).endCell();
}

contract EconomicsManager {
    owner: Address;
    requestManager: Address;
    stakingPool: Address;
    insurancePool: Address;
    nodeRegistry: Address;
    healthOracle: Address;
    
    // Распределение средств
    providersPct: Int as uint16;
    treasuryPct: Int as uint16;
    burnPct: Int as uint16;
    rebatePct: Int as uint16;
    insurancePct: Int as uint16;
    stakingApyBps: Int as uint16;
    maxInflationPct: Int as uint16;
    stakingEpochSeconds: Int as uint32;

    // Динамические комиссии
    baseFee: Int as coins;
    priorityMultiplier: Int as uint16;
    networkLoadMultiplier: Int as uint16;
    priorityFees: Cell?; // Map priority level -> multiplier
    
    // Веса для распределения вознаграждений
    stakeWeight: Int as uint16;
    reputationWeight: Int as uint16;
    performanceWeight: Int as uint16;
    
    // Статистика сети для динамического ценообразования
    activeNodes: Int as uint32;
    networkLoad: Int as uint16; // 0-10000 (0-100%)
    
    init(owner: Address, requestManager: Address, stakingPool: Address) {
        self.owner = owner;
        self.requestManager = requestManager;
        self.stakingPool = stakingPool;
        self.insurancePool = owner;
        self.nodeRegistry = owner;
        self.healthOracle = owner;
        
        // Значения по умолчанию
        self.providersPct = 6200; // 62%
        self.treasuryPct = 1800;  // 18%
        self.burnPct = 800;       // 8%
        self.rebatePct = 800;     // 8%
        self.insurancePct = 400;  // 4%
        self.stakingApyBps = 1200; // 12% APR
        self.maxInflationPct = 5000; // cap 50% per accrual window
        self.stakingEpochSeconds = 86_400; // 1 day epochs
        
        self.baseFee = ton("0.05");
        self.priorityMultiplier = 10000; // 1.0x
        self.networkLoadMultiplier = 10000; // 1.0x
        
        self.stakeWeight = 4000;  // 40%
        self.reputationWeight = 4000; // 40%
        self.performanceWeight = 2000; // 20%
        
        self.activeNodes = 0;
        self.networkLoad = 0;
    }

    get fun getLinks(): EconomicsLinks {
        return EconomicsLinks {
            owner: self.owner,
            requestManager: self.requestManager,
            stakingPool: self.stakingPool,
            insurancePool: self.insurancePool,
            nodeRegistry: self.nodeRegistry,
            healthOracle: self.healthOracle
        };
    }
    
    receive(msg: UpdateDistributionParams) {
        acceptMessage();
        throwUnless(7001, sender() == self.owner);
        ensurePctValid(msg.providersPct, msg.treasuryPct, msg.burnPct, msg.rebatePct, msg.insurancePct);
        self.providersPct = msg.providersPct;
        self.treasuryPct = msg.treasuryPct;
        self.burnPct = msg.burnPct;
        self.rebatePct = msg.rebatePct;
        self.insurancePct = msg.insurancePct;
        emit(DistributionParamsUpdated {
            providersPct: msg.providersPct,
            treasuryPct: msg.treasuryPct,
            burnPct: msg.burnPct,
            rebatePct: msg.rebatePct,
            insurancePct: msg.insurancePct
        }.toCell());
        self.pushTokenomics();
    }
    
    receive(msg: SetDynamicFee) {
        acceptMessage();
        throwUnless(7002, sender() == self.owner);
        ensureMultiplierValid(msg.priorityMultiplier);
        ensureMultiplierValid(msg.networkLoadMultiplier);
        self.baseFee = msg.baseFee;
        self.priorityMultiplier = msg.priorityMultiplier;
        self.networkLoadMultiplier = msg.networkLoadMultiplier;
        emit(DynamicFeeUpdated {
            baseFee: msg.baseFee,
            priorityMultiplier: msg.priorityMultiplier,
            networkLoadMultiplier: msg.networkLoadMultiplier
        }.toCell());
    }

    receive(msg: InsurancePayout) {
        acceptMessage();
        throwUnless(7021, sender() == self.owner || sender() == self.requestManager);
        message(MessageParameters {
            to: self.insurancePool,
            value: 0,
            mode: SendIgnoreErrors,
            bounce: false,
            body: msg.toCell()
        });
    }
    
    receive(msg: SetReputationWeights) {
        acceptMessage();
        throwUnless(7003, sender() == self.owner);
        throwUnless(7004, msg.stakeWeight + msg.reputationWeight + msg.performanceWeight == 10000);
        self.stakeWeight = msg.stakeWeight;
        self.reputationWeight = msg.reputationWeight;
        self.performanceWeight = msg.performanceWeight;
    }
    
    receive(msg: SetPriorityFee) {
        acceptMessage();
        throwUnless(7005, sender() == self.owner || sender() == self.requestManager);
        ensureMultiplierValid(msg.feeMultiplier);
        self.priorityFees = setPriorityFee(self.priorityFees, msg.priorityLevel, msg.feeMultiplier);
    }

    receive(msg: SetStakingParams) {
        acceptMessage();
        throwUnless(7011, sender() == self.owner);
        ensureApyValid(msg.apyBps, msg.maxInflationPct);
        throwUnless(7012, msg.epochSeconds > 0 && msg.epochSeconds <= SECONDS_IN_YEAR);
        self.stakingApyBps = msg.apyBps;
        self.maxInflationPct = msg.maxInflationPct;
        self.stakingEpochSeconds = msg.epochSeconds;
        self.pushStakingParams();
    }

    receive(msg: UpdateNetworkStats) {
        acceptMessage();
        throwUnless(7006, sender() == self.owner || sender() == self.requestManager);
        ensureLoadValid(msg.networkLoad);
        self.activeNodes = msg.activeNodes;
        self.networkLoad = msg.networkLoad;
    }

    receive(msg: HealthOracleNotify) {
        acceptMessage();
        throwUnless(7019, sender() == self.healthOracle);
        ensureLoadValid(msg.networkLoad);
        ensureMultiplierValid(msg.priorityMultiplier);
        self.networkLoad = msg.networkLoad;
        self.priorityMultiplier = msg.priorityMultiplier;
        // propagate RPC health if load too high
        let unhealthy = msg.networkLoad > 9000 ? 1 : 0;
        let reason = unhealthy == 1 ? 9001 : 0;
        message(MessageParameters {
            to: self.requestManager,
            value: ton("0.01"),
            mode: SendIgnoreErrors,
            bounce: false,
            body: RpcHealthNotify { healthy: unhealthy == 0 ? 1 : 0, reason: reason }.toCell()
        });
    }

    receive(msg: SetRequestManager) {
        acceptMessage();
        throwUnless(7016, sender() == self.owner);
        self.requestManager = msg.newRequestManager;
    }

    receive(msg: SetStakingPool) {
        acceptMessage();
        throwUnless(7017, sender() == self.owner);
        self.stakingPool = msg.newStakingPool;
    }

    receive(msg: SetInsurancePool) {
        acceptMessage();
        throwUnless(7018, sender() == self.owner);
        self.insurancePool = msg.newInsurancePool;
    }

    receive(msg: SetNodeRegistry) {
        acceptMessage();
        throwUnless(7023, sender() == self.owner);
        self.nodeRegistry = msg.registry;
    }

    receive(msg: SetHealthOracle) {
        acceptMessage();
        throwUnless(7024, sender() == self.owner);
        self.healthOracle = msg.oracle;
    }
    
    // Вычисляет динамическую комиссию на основе приоритета и нагрузки сети
    get fun calculateDynamicFee(priorityLevel: Int, baseEscrow: Int): Int {
        let priorityFee = self.getPriorityFee(self.priorityFees, priorityLevel);
        let fee = self.baseFee;
        fee = (fee * priorityFee) / 10000;
        let loadFactor = 10000 + self.networkLoad; // 10000 = 1.0x, 15000 = 1.5x
        // Усредняем нагрузку на ноду из текущего networkLoad и используем её вместо второго умножения
        // networkLoad already expressed as 0-10000 (0-100%), no need to divide by node count
        let nodeLoad = self.networkLoad;
        if (nodeLoad > 10000) {
            nodeLoad = 10000;
        }
        let nodeFactor = 10000 + nodeLoad; // 1.0x..2.0x
        fee = (fee * self.networkLoadMultiplier) / 10000;
        // Один раз умножаем на агрегированную нагрузку (loadFactor включает общую нагрузку и нормализацию на ноду)
        fee = (fee * ((loadFactor + nodeFactor) / 2)) / 10000;
        if (fee > baseEscrow / 10) {
            fee = baseEscrow / 10; // Максимум 10% от escrow
        }
        return fee;
    }
    
    // Вычисляет веса нод для распределения вознаграждений
    get fun calculateNodeWeight(stake: Int, reputation: Int, performance: Int): Int {
        let stakeScore = (stake * self.stakeWeight) / 10000;
        let repScore = (reputation * self.reputationWeight) / 10000;
        let perfScore = (performance * self.performanceWeight) / 10000;
        return stakeScore + repScore + perfScore;
    }

    receive(msg: UpdateWeightsFromRegistry) {
        acceptMessage();
        throwUnless(7020, sender() == self.nodeRegistry);
        let w = self.calculateNodeWeight(msg.stake, msg.reputation, msg.performance);
        message(MessageParameters {
            to: self.requestManager,
            value: 0,
            mode: SendIgnoreErrors,
            bounce: false,
            body: NodeWeightNotify { nodeAddr: msg.nodeAddr, weight: w }.toCell()
        });
    }
    
    // Распределяет вознаграждения между нодами на основе весов
    get fun distributeRewards(escrow: Int, nodeShares: Cell?): RewardDistribution {
        let providersShare = (escrow * self.providersPct) / 10000;
        let resFold = foldShares(nodeShares);
        ensureNodeCount(resFold.count);
        if (resFold.totalWeight == 0) {
            return RewardDistribution { totalWeight: 0, shares: null };
        }
        let resBase = computeBaseAndFrac(nodeShares, providersShare, resFold.totalWeight);
        let remainder = providersShare - resBase.sumBase;
        if (remainder < 0) {
            remainder = 0;
        }
        let shareBase = 0;
        let remLeft = 0;
        if (resBase.maxFracBestCount > 0) {
            shareBase = remainder / resBase.maxFracBestCount;
            remLeft = remainder - (shareBase * resBase.maxFracBestCount);
        }
        let shares = calculateShares(nodeShares, providersShare, resFold.totalWeight, shareBase, remLeft, resBase.maxFrac, resBase.maxFracCount, resBase.maxFracBestWeight, resBase.maxFracBestCount);
        return RewardDistribution { totalWeight: resFold.totalWeight, shares };
    }
    
    // Вычисляет распределение средств
    get fun calculateDistribution(escrow: Int): DistributionBreakdown {
        ensurePctValid(self.providersPct, self.treasuryPct, self.burnPct, self.rebatePct, self.insurancePct);
        let providersShare = (escrow * self.providersPct) / 10000;
        let treasuryShare = (escrow * self.treasuryPct) / 10000;
        let burnShare = (escrow * self.burnPct) / 10000;
        let rebateShare = (escrow * self.rebatePct) / 10000;
        let insuranceShare = (escrow * self.insurancePct) / 10000;
        // Компенсируем округление, добавляя остаток в казначейство
        let remainder = escrow - providersShare - treasuryShare - burnShare - rebateShare - insuranceShare;
        let adjustedTreasury = treasuryShare + remainder;
        return DistributionBreakdown {
            providers: providersShare,
            treasury: adjustedTreasury,
            burn: burnShare,
            rebate: rebateShare,
            insurance: insuranceShare
        };
    }
    
    get fun getDistributionParams(): DistributionParams {
        return DistributionParams {
            providersPct: self.providersPct,
            treasuryPct: self.treasuryPct,
            burnPct: self.burnPct,
            rebatePct: self.rebatePct,
            insurancePct: self.insurancePct
        };
    }
    
    get fun getReputationWeights(): ReputationWeights {
        return ReputationWeights {
            stakeWeight: self.stakeWeight,
            reputationWeight: self.reputationWeight,
            performanceWeight: self.performanceWeight
        };
    }

    get fun getStakingParams(): StakingParams {
        return StakingParams {
            apyBps: self.stakingApyBps,
            maxInflationPct: self.maxInflationPct,
            epochSeconds: self.stakingEpochSeconds
        };
    }

    get fun calculateStakingReward(stakeAmount: Int, elapsedSeconds: Int): Int {
        throwUnless(7013, stakeAmount >= 0 && elapsedSeconds >= 0);
        let apy = self.stakingApyBps;
        let reward = (stakeAmount * apy * elapsedSeconds) / (SECONDS_IN_YEAR * 10000);
        let cap = (stakeAmount * self.maxInflationPct) / 10000;
        if (reward > cap) {
            reward = cap;
        }
        return reward;
    }
    
    receive() { cashback(sender()); }
    
    inline fun pushTokenomics() {
        // Convert bps to whole percents with floor, remainder to treasury
        let p = self.providersPct / 100;
        let t = self.treasuryPct / 100;
        let b = self.burnPct / 100;
        let r = self.rebatePct / 100;
        let i = self.insurancePct / 100;
        let sum = p + t + b + r + i;
        let adjust = 100 - sum;
        let treasuryAdj = t + adjust;
        message(MessageParameters {
            to: self.requestManager,
            value: 0,
            mode: SendIgnoreErrors,
            bounce: false,
            body: TokenomicsNotify {
                providersPct: p,
                treasuryPct: treasuryAdj,
                burnPct: b,
                rebatePct: r,
                insurancePct: i
            }.toCell()
        });
    }

    inline fun pushStakingParams() {
        message(MessageParameters {
            to: self.stakingPool,
            value: 0,
            mode: SendIgnoreErrors,
            bounce: false,
            body: StakingParamsNotify {
                apyBps: self.stakingApyBps,
                maxInflationPct: self.maxInflationPct,
                epochSeconds: self.stakingEpochSeconds
            }.toCell()
        });
    }
    
    inline fun getPriorityFee(cursor: Cell?, level: Int): Int {
        if (cursor == null) {
            return self.priorityMultiplier;
        }
        let slice = cursor!!.beginParse();
        let prev = slice.loadMaybeRef();
        let entryRef = slice.loadRef();
        let entry = entryRef.beginParse();
        let lvl = entry.loadUint(8);
        let mult = entry.loadUint(16);
        if (lvl == level) {
            return mult;
        }
        return self.getPriorityFee(prev, level);
    }
    
}
