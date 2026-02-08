// InsurancePool.tact — simple capped insurance fund

message(0xa45b492b) FundInsurance { }
message(0x63fce87b) InsurancePayout { to: Address; amount: Int as coins; reason: Int as uint32; evidence: Int as uint256; }
message(0xe286da87) SetEconomicsManager { econ: Address; }
message(0x57242f50) SetParams { maxPayoutBps: Int as uint16; epochSeconds: Int as uint32; }
message(0x70373fea) TransferOwnership { newOwner: Address; }

struct InsurancePoolLinks {
    owner: Address;
    economicsManager: Address;
}

struct PoolState {
    balance: Int as coins;
    maxPayoutBps: Int as uint16;
    epochSeconds: Int as uint32;
    epochStart: Int as uint64;
    paidThisEpoch: Int as coins;
}

const ERR_NOT_OWNER: Int = 9001;
const ERR_NOT_AUTH: Int = 9002;
const ERR_BAD_AMOUNT: Int = 9003;
const ERR_CAP: Int = 9004;
const ERR_BAD_PARAMS: Int = 9005;

contract InsurancePool {
    owner: Address;
    economicsManager: Address;
    maxPayoutBps: Int as uint16;
    epochSeconds: Int as uint32;
    epochStart: Int as uint64;
    paidThisEpoch: Int as coins;
    poolBalance: Int as coins;

    init(owner: Address, economicsManager: Address) {
        self.owner = owner;
        self.economicsManager = economicsManager;
        self.maxPayoutBps = 2000; // 20% per epoch
        self.epochSeconds = 86_400; // 1 day
        self.epochStart = now();
        self.paidThisEpoch = 0;
        self.poolBalance = 0;
    }

    receive(msg: FundInsurance) {
        acceptMessage();
        let delta = context().value;
        throwUnless(ERR_BAD_AMOUNT, delta > 0);
        self.poolBalance += delta;
    }

    receive(msg: InsurancePayout) {
        acceptMessage();
        throwUnless(ERR_NOT_AUTH, sender() == self.economicsManager || sender() == self.owner);
        throwUnless(ERR_BAD_AMOUNT, msg.amount > 0);
        self.rollEpoch();
        throwUnless(ERR_BAD_AMOUNT, msg.amount <= self.poolBalance);
        let cap = (self.poolBalance * self.maxPayoutBps) / 10000;
        throwUnless(ERR_CAP, self.paidThisEpoch + msg.amount <= cap);
        self.poolBalance -= msg.amount;
        self.paidThisEpoch += msg.amount;
        message(MessageParameters {
            to: msg.to,
            value: msg.amount,
            mode: SendIgnoreErrors,
            bounce: false,
            body: null
        });
    }

    receive(msg: SetEconomicsManager) {
        acceptMessage();
        throwUnless(ERR_NOT_OWNER, sender() == self.owner);
        self.economicsManager = msg.econ;
    }

    receive(msg: SetParams) {
        acceptMessage();
        throwUnless(ERR_NOT_OWNER, sender() == self.owner);
        throwUnless(ERR_BAD_PARAMS, msg.maxPayoutBps <= 10000);
        throwUnless(ERR_BAD_PARAMS, msg.epochSeconds > 0);
        self.maxPayoutBps = msg.maxPayoutBps;
        self.epochSeconds = msg.epochSeconds;
    }

    receive(msg: TransferOwnership) {
        acceptMessage();
        throwUnless(ERR_NOT_OWNER, sender() == self.owner);
        self.owner = msg.newOwner;
    }

    receive() {
        let delta = context().value;
        if (delta > 0) {
            acceptMessage();
            self.poolBalance += delta;
        }
    }

    get fun getLinks(): InsurancePoolLinks {
        return InsurancePoolLinks {
            owner: self.owner,
            economicsManager: self.economicsManager
        };
    }

    get fun getState(): PoolState {
        return PoolState {
            balance: self.poolBalance,
            maxPayoutBps: self.maxPayoutBps,
            epochSeconds: self.epochSeconds,
            epochStart: self.epochStart,
            paidThisEpoch: self.paidThisEpoch
        };
    }

    inline fun rollEpoch() {
        let ts = now();
        if (ts - self.epochStart >= self.epochSeconds) {
            self.epochStart = ts;
            self.paidThisEpoch = 0;
        }
    }
}
