// 🔹 PR6 — Events + SDK-обёртки (контракты + TypeScript SDK)
// ModelRegistry.tact
message(0xc3183730) RegisterModel {
    modelHash: Int as uint256;
    ipfsUri: Cell?;
    pricePerInference: Int as coins;
    baselineHash: Int as uint256;
}

message(0x993db40f) RegisterModelV2 {
    modelHash: Int as uint256;
    ipfsUri: Cell?;
    pricePerInference: Int as coins;
    baselineHash: Int as uint256;
    version: Int as uint32;
    weightsHash: Int as uint256;
    licenseUri: Cell?;
}

message(0x01348c9a) AddModelEvent { modelId: Int as uint32; owner: Address; modelHash: Int as uint256; }
message(0x3daa42ba) ModelStatusNotify { modelId: Int as uint32; active: Int as uint8; }
message(0x6ca30e93) UpdateModelStatus { modelId: Int as uint32; active: Int as uint8; }
message(0x8dc6a329) UpdateModelStatusSigned { modelId: Int as uint32; active: Int as uint8; signedData: Slice; }
message(0x5aa999b1) UpdateModelMetadata {
    modelId: Int as uint32;
    modelHash: Int as uint256;
    ipfsUri: Cell?;
    pricePerInference: Int as coins;
    baselineHash: Int as uint256;
    version: Int as uint32;
    weightsHash: Int as uint256;
    licenseUri: Cell?;
    signedData: Slice;
}
message(0x99d22582) ModelRegistered { modelId: Int as uint32; owner: Address; }
message(0x896673c4) ModelUpdated { modelId: Int as uint32; active: Int as uint8; }
message(0x86d59e68) ModelAuditLogged { modelId: Int as uint32; active: Int as uint8; ts: Int as uint64; actor: Address; }

struct ModelInfo {
    found: Bool;
    owner: Address;
    modelHash: Int as uint256;
    price: Int as coins;
    baselineHash: Int as uint256;
    ipfsUri: Cell?;
    active: Bool;
    version: Int as uint32;
    weightsHash: Int as uint256;
    licenseUri: Cell?;
}

struct ModelUpdateResult {
    head: Cell?;
    found: Bool;
}

struct AuditEntry { ts: Int as uint64; modelId: Int as uint32; active: Int as uint8; actor: Address; }

inline fun findModel(cursor: Cell?, target: Int, ownerDefault: Address): ModelInfo {
    if (cursor == null) {
        return ModelInfo { found: false, owner: ownerDefault, modelHash: 0, price: 0, baselineHash: 0, ipfsUri: null, active: false, version: 0, weightsHash: 0, licenseUri: null };
    }
    let slice = cursor!!.beginParse();
    let prev = slice.loadMaybeRef();
    let entryRef = slice.loadRef();
    let entry = entryRef.beginParse();
    let idx = entry.loadUint(32);
    let owner = entry.loadAddress();
    let mh = entry.loadUint(256);
    let ipfs = entry.loadMaybeRef();
    let price = entry.loadCoins();
    let baseline = entry.loadUint(256);
    let status = entry.loadUint(1);
    let hasExt = entry.bits() >= 32;
    let version = hasExt ? entry.loadUint(32) : 1;
    let weights = hasExt && entry.bits() >= 256 ? entry.loadUint(256) : baseline;
    let license = hasExt ? entry.loadMaybeRef() : null;
    if (idx == target) {
        return ModelInfo { found: true, owner, modelHash: mh, price, baselineHash: baseline, ipfsUri: ipfs, active: status != 0, version: version, weightsHash: weights, licenseUri: license };
    }
    return findModel(prev, target, ownerDefault);
}

inline fun updateModelStatus(cursor: Cell?, target: Int, active: Int): ModelUpdateResult {
    if (cursor == null) {
        return ModelUpdateResult { head: null, found: false };
    }
    let slice = cursor!!.beginParse();
    let prev = slice.loadMaybeRef();
    let entryRef = slice.loadRef();
    let prevRes = updateModelStatus(prev, target, active);
    let entry = entryRef.beginParse();
    let idx = entry.loadUint(32);
    let owner = entry.loadAddress();
    let mh = entry.loadUint(256);
    let ipfs = entry.loadMaybeRef();
    let price = entry.loadCoins();
    let baseline = entry.loadUint(256);
    let status = entry.loadUint(1);
    let hasExt = entry.bits() >= 32;
    let version = hasExt ? entry.loadUint(32) : 1;
    let weights = hasExt && entry.bits() >= 256 ? entry.loadUint(256) : baseline;
    let license = hasExt ? entry.loadMaybeRef() : null;
    if (idx == target) {
        let newEntry = beginCell()
            .storeUint(idx, 32)
            .storeAddress(owner)
            .storeUint(mh, 256)
            .storeMaybeRef(ipfs)
            .storeCoins(price)
            .storeUint(baseline, 256)
            .storeUint(active, 1)
            .storeUint(version, 32)
            .storeUint(weights, 256)
            .storeMaybeRef(license)
            .endCell();
        let newNode = beginCell().storeMaybeRef(prevRes.head).storeRef(newEntry).endCell();
        return ModelUpdateResult { head: newNode, found: true };
    }
    let rebuilt = beginCell().storeMaybeRef(prevRes.head).storeRef(entryRef).endCell();
    return ModelUpdateResult { head: rebuilt, found: prevRes.found };
}

inline fun updateMetadata(cursor: Cell?, target: Int, msg: UpdateModelMetadata): ModelUpdateResult {
    if (cursor == null) {
        return ModelUpdateResult { head: null, found: false };
    }
    let slice = cursor!!.beginParse();
    let prev = slice.loadMaybeRef();
    let entryRef = slice.loadRef();
    let prevRes = updateMetadata(prev, target, msg);
    let entry = entryRef.beginParse();
    let idx = entry.loadUint(32);
    let owner = entry.loadAddress();
    let _mh = entry.loadUint(256);
    let _ipfs = entry.loadMaybeRef();
    let _price = entry.loadCoins();
    let _baseline = entry.loadUint(256);
    let status = entry.loadUint(1);
    let hasExt = entry.bits() >= 32;
    let _version = hasExt ? entry.loadUint(32) : 1;
    let _weights = hasExt && entry.bits() >= 256 ? entry.loadUint(256) : _baseline;
    let _license = hasExt ? entry.loadMaybeRef() : null;
    if (idx == target) {
        let newEntry = beginCell()
            .storeUint(idx, 32)
            .storeAddress(owner)
            .storeUint(msg.modelHash, 256)
            .storeMaybeRef(msg.ipfsUri)
            .storeCoins(msg.pricePerInference)
            .storeUint(msg.baselineHash, 256)
            .storeUint(status, 1)
            .storeUint(msg.version, 32)
            .storeUint(msg.weightsHash, 256)
            .storeMaybeRef(msg.licenseUri)
            .endCell();
        let newNode = beginCell().storeMaybeRef(prevRes.head).storeRef(newEntry).endCell();
        return ModelUpdateResult { head: newNode, found: true };
    }
    let rebuilt = beginCell().storeMaybeRef(prevRes.head).storeRef(entryRef).endCell();
    return ModelUpdateResult { head: rebuilt, found: prevRes.found };
}

inline fun computeMetadataHash(modelId: Int, owner: Address, mh: Int, price: Int, baseline: Int, version: Int, weights: Int, ipfs: Cell?, license: Cell?): Int {
    let ipHash = hashMaybeRef(ipfs);
    let licHash = hashMaybeRef(license);
    return beginCell()
        .storeUint(modelId, 32)
        .storeAddress(owner)
        .storeUint(mh, 256)
        .storeCoins(price)
        .storeUint(baseline, 256)
        .storeUint(version, 32)
        .storeUint(weights, 256)
        .storeUint(ipHash, 256)
        .storeUint(licHash, 256)
        .endCell()
        .hash();
}

inline fun computeStatusHash(modelId: Int, active: Int, owner: Address): Int {
    return beginCell()
        .storeUint(modelId, 32)
        .storeUint(active, 1)
        .storeAddress(owner)
        .endCell()
        .hash();
}

inline fun hashMaybeRef(c: Cell?): Int {
    if (c == null) {
        return 0;
    }
    return c!!.hash();
}

inline fun extractSignedHash(data: Slice): Int {
    let s = data;
    return s.loadUint(256);
}

inline fun trimAudit(head: Cell?, max: Int): Cell? {
    if (head == null || max == 0) {
        return null;
    }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let entryRef = slice.loadRef();
    let trimmedPrev = trimAudit(prev, max - 1);
    return beginCell().storeMaybeRef(trimmedPrev).storeRef(entryRef).endCell();
}

inline fun takeAudit(head: Cell?, limit: Int): Cell? {
    if (head == null || limit == 0) {
        return null;
    }
    let slice = head!!.beginParse();
    let prev = slice.loadMaybeRef();
    let entryRef = slice.loadRef();
    let rest = takeAudit(prev, limit - 1);
    return beginCell().storeMaybeRef(rest).storeRef(entryRef).endCell();
}

contract ModelRegistry {
    dao: Address;
    owner: Address;
    requestManager: Address;
    models: Cell?;
    modelCount: Int as uint32;
    auditLog: Cell?;
    const AUDIT_MAX: Int = 256;

    init(dao: Address, owner: Address, requestManager: Address) {
        self.dao = dao;
        self.owner = owner;
        self.requestManager = requestManager;
        self.modelCount = 0;
        self.auditLog = null;
    }

    external(msg: RegisterModel) {
        acceptMessage();
        let who = sender();
        let mh = msg.modelHash;
        let ip = msg.ipfsUri;
        let price = msg.pricePerInference;
        let baseline = msg.baselineHash;
        let version = 1;
        let weights = baseline;
        let license: Cell? = null;
        self.modelCount += 1;

        let entry = beginCell()
            .storeUint(self.modelCount, 32)
            .storeAddress(who)
            .storeUint(mh, 256)
            .storeMaybeRef(ip)
            .storeCoins(price)
            .storeUint(baseline, 256)
            .storeUint(1, 1)
            .storeUint(version, 32)
            .storeUint(weights, 256)
            .storeMaybeRef(license)
            .endCell();

        self.models = beginCell().storeMaybeRef(self.models).storeRef(entry).endCell();

        message(MessageParameters {
            to: self.dao,
            value: 0,
            mode: SendIgnoreErrors,
            bounce: false,
            body: AddModelEvent { modelId: self.modelCount, owner: who, modelHash: mh }.toCell()
        });
        self.notifyStatus(self.modelCount, true);
        emit(ModelRegistered { modelId: self.modelCount, owner: who }.toCell());
    }

    external(msg: RegisterModelV2) {
        acceptMessage();
        let who = sender();
        let mh = msg.modelHash;
        let ip = msg.ipfsUri;
        let price = msg.pricePerInference;
        let baseline = msg.baselineHash;
        let version = msg.version;
        let weights = msg.weightsHash;
        let license = msg.licenseUri;
        self.modelCount += 1;

        let entry = beginCell()
            .storeUint(self.modelCount, 32)
            .storeAddress(who)
            .storeUint(mh, 256)
            .storeMaybeRef(ip)
            .storeCoins(price)
            .storeUint(baseline, 256)
            .storeUint(1, 1)
            .storeUint(version, 32)
            .storeUint(weights, 256)
            .storeMaybeRef(license)
            .endCell();

        self.models = beginCell().storeMaybeRef(self.models).storeRef(entry).endCell();

        message(MessageParameters {
            to: self.dao,
            value: 0,
            mode: SendIgnoreErrors,
            bounce: false,
            body: AddModelEvent { modelId: self.modelCount, owner: who, modelHash: mh }.toCell()
        });
        self.notifyStatus(self.modelCount, true);
        emit(ModelRegistered { modelId: self.modelCount, owner: who }.toCell());
    }

    external(msg: UpdateModelStatus) {
        acceptMessage();
        throwUnless(4003, sender() == self.owner || sender() == self.dao);
        let res = updateModelStatus(self.models, msg.modelId, msg.active);
        throwUnless(4004, res.found);
        self.models = res.head;
        self.notifyStatus(msg.modelId, msg.active != 0);
        emit(ModelUpdated { modelId: msg.modelId, active: msg.active }.toCell());
        self.appendAudit(msg.modelId, msg.active, sender());
    }

    external(msg: UpdateModelStatusSigned) {
        acceptMessage();
        let model = findModel(self.models, msg.modelId, self.owner);
        throwUnless(4005, model.found);
        let expected = computeStatusHash(msg.modelId, msg.active, model.owner);
        let provided = extractSignedHash(msg.signedData);
        throwUnless(4006, expected == provided);
        let res = updateModelStatus(self.models, msg.modelId, msg.active);
        throwUnless(4004, res.found);
        self.models = res.head;
        self.notifyStatus(msg.modelId, msg.active != 0);
        emit(ModelUpdated { modelId: msg.modelId, active: msg.active }.toCell());
        self.appendAudit(msg.modelId, msg.active, model.owner);
    }

    external(msg: UpdateModelMetadata) {
        acceptMessage();
        let model = findModel(self.models, msg.modelId, self.owner);
        throwUnless(4005, model.found);
        let expected = computeMetadataHash(msg.modelId, model.owner, msg.modelHash, msg.pricePerInference, msg.baselineHash, msg.version, msg.weightsHash, msg.ipfsUri, msg.licenseUri);
        let provided = extractSignedHash(msg.signedData);
        throwUnless(4006, expected == provided);
        let updated = updateMetadata(self.models, msg.modelId, msg);
        throwUnless(4004, updated.found);
        self.models = updated.head;
    }

    get fun getModelCount(): Int {
        return self.modelCount;
    }

    get fun getModel(modelId: Int): ModelInfo {
        return findModel(self.models, modelId, self.owner);
    }

    get fun getAuditLog(limit: Int): Cell? {
        return takeAudit(self.auditLog, limit);
    }

    receive() { cashback(sender()); }

    fun notifyStatus(modelId: Int, active: Bool) {
        message(MessageParameters {
            to: self.requestManager,
            value: 0,
            mode: SendIgnoreErrors,
            bounce: false,
            body: ModelStatusNotify { modelId: modelId, active: active ? 1 : 0 }.toCell()
        });
    }

    fun appendAudit(modelId: Int, active: Int, actor: Address) {
        let entry = beginCell()
            .storeUint(now(), 64)
            .storeUint(modelId, 32)
            .storeUint(active, 1)
            .storeAddress(actor)
            .endCell();
        let head = beginCell().storeMaybeRef(self.auditLog).storeRef(entry).endCell();
        self.auditLog = trimAudit(head, self.AUDIT_MAX);
        emit(ModelAuditLogged { modelId: modelId, active: active, ts: now(), actor: actor }.toCell());
    }

}


