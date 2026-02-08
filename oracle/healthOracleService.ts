import { promises as fs } from 'fs';
import { dirname } from 'path';
import { Address, beginCell, SendMode, toNano, internal } from '@ton/core';
import { TonClient, WalletContractV4, OpenedContract } from '@ton/ton';
import { mnemonicToWalletKey, KeyPair } from '@ton/crypto';
import pino from 'pino';
import { storeHealthOracleNotify as storeHealthOracleNotifyEcon } from '../build/EconomicsManager_EconomicsManager';
import { storeHealthOracleNotify as storeHealthOracleNotifyNode } from '../build/NodeRegistryV2_NodeRegistryV2';
import { HealthOracleConfig } from './healthConfig';
import { AlertSink } from './alerts';

type WalletContract = WalletContractV4;

type HealthOracleState = {
    lastReportTs?: number;
    lastNetworkLoad?: number;
    lastPriorityMultiplier?: number;
    lastRpcHealthy?: boolean;
    lastNodeSyncTs?: number;
    nodeCursor?: number;
};

type NodeHealthEntry = {
    address: string;
    healthy: boolean;
    uptimeBps: number;
    reason?: number;
};

export class HealthOracleService {
    private readonly log = pino({ name: 'health-oracle' });
    private readonly alerts: AlertSink;
    private lastReportTs?: number;
    private lastNetworkLoad?: number;
    private lastPriorityMultiplier?: number;
    private lastRpcHealthy?: boolean;
    private lastNodeSyncTs?: number;
    private nodeCursor = 0;
    private consecutiveFailures = 0;
    private circuitOpenUntil?: number;

    private constructor(
        private readonly cfg: HealthOracleConfig,
        private readonly client: TonClient,
        private readonly wallet: OpenedContract<WalletContract>,
        private readonly walletKey: KeyPair,
        private readonly economicsManager: Address,
        private readonly nodeRegistry?: Address,
    ) {
        this.alerts = new AlertSink({
            alertWebhookUrl: cfg.alertWebhookUrl,
            alertCooldownMs: cfg.alertCooldownMs,
            serviceName: 'health-oracle',
        });
    }

    static async create(cfg: HealthOracleConfig) {
        const client = new TonClient({ endpoint: cfg.tonEndpoint, apiKey: cfg.tonApiKey });
        const walletKey = await mnemonicToWalletKey(cfg.walletMnemonic);
        const wallet = WalletContractV4.create({ workchain: 0, publicKey: walletKey.publicKey });
        const openedWallet = client.open(wallet);
        const economicsManager = Address.parse(cfg.economicsManagerAddress);
        const nodeRegistry = cfg.nodeRegistryAddress ? Address.parse(cfg.nodeRegistryAddress) : undefined;
        const service = new HealthOracleService(cfg, client, openedWallet, walletKey, economicsManager, nodeRegistry);
        await service.restoreState();
        return service;
    }

    async start() {
        this.log.info(
            {
                economicsManager: this.economicsManager.toString(),
                nodeRegistry: this.nodeRegistry?.toString(),
                wallet: this.wallet.address.toString(),
            },
            'Health oracle started',
        );

        while (true) {
            const now = Date.now();
            if (this.circuitOpenUntil && now < this.circuitOpenUntil) {
                const retryIn = this.circuitOpenUntil - now;
                this.log.warn({ retryInMs: retryIn }, 'RPC circuit open, waiting before next poll');
                await delay(Math.min(retryIn, this.cfg.pollIntervalMs));
                continue;
            }

            try {
                await this.tick();
                this.consecutiveFailures = 0;
                this.circuitOpenUntil = undefined;
            } catch (err) {
                this.consecutiveFailures += 1;
                this.log.error({ err, consecutiveFailures: this.consecutiveFailures }, 'health poll failed');
                if (this.consecutiveFailures >= this.cfg.rpcFailureThreshold) {
                    this.circuitOpenUntil = Date.now() + this.cfg.rpcCooldownMs;
                    this.consecutiveFailures = 0;
                    this.log.warn({ coolDownMs: this.cfg.rpcCooldownMs }, 'opened RPC circuit breaker');
                    await this.alerts.notify('rpc_circuit_open', {
                        cooldownMs: this.cfg.rpcCooldownMs,
                        endpoint: this.cfg.tonEndpoint,
                    });
                }
            }
            await delay(this.cfg.pollIntervalMs);
        }
    }

    private async tick() {
        const { healthy, latencyMs } = await this.measureRpc();
        const networkLoad = this.computeNetworkLoad(healthy, latencyMs);
        const priorityMultiplier = this.computePriorityMultiplier(networkLoad);

        await this.maybeSendEconomicsUpdate(healthy, networkLoad, priorityMultiplier);
        await this.maybeSyncNodeHealth();
    }

    private async measureRpc(): Promise<{ healthy: boolean; latencyMs: number }> {
        const start = Date.now();
        try {
            await this.client.getMasterchainInfo();
            const latency = Date.now() - start;
            const healthy = latency <= this.cfg.maxLatencyMs;
            if (!healthy) {
                await this.alerts.notify('rpc_latency_high', { latencyMs: latency, maxLatencyMs: this.cfg.maxLatencyMs });
            }
            return { healthy, latencyMs: latency };
        } catch (err) {
            await this.alerts.notify('rpc_error', { error: err instanceof Error ? err.message : String(err) });
            return { healthy: false, latencyMs: this.cfg.maxLatencyMs };
        }
    }

    private computeNetworkLoad(healthy: boolean, latencyMs: number): number {
        if (!healthy) {
            return 10000;
        }
        const load = Math.round((latencyMs / this.cfg.maxLatencyMs) * 10000);
        return Math.max(0, Math.min(10000, load));
    }

    private computePriorityMultiplier(networkLoad: number): number {
        const span = this.cfg.maxPriorityMultiplierBps - this.cfg.minPriorityMultiplierBps;
        const extra = Math.round((span * networkLoad) / 10000);
        return this.cfg.minPriorityMultiplierBps + extra;
    }

    private async maybeSendEconomicsUpdate(healthy: boolean, networkLoad: number, priorityMultiplier: number) {
        const now = Date.now();
        const lastTs = this.lastReportTs ?? 0;
        const changed =
            this.lastNetworkLoad === undefined ||
            this.lastPriorityMultiplier === undefined ||
            this.lastRpcHealthy === undefined ||
            Math.abs(this.lastNetworkLoad - networkLoad) >= 50 ||
            Math.abs(this.lastPriorityMultiplier - priorityMultiplier) >= 50 ||
            this.lastRpcHealthy !== healthy;
        const timeElapsed = now - lastTs > this.cfg.pollIntervalMs * 5;

        if (!changed && !timeElapsed) {
            return;
        }

        const body = beginCell()
            .store(
                storeHealthOracleNotifyEcon({
                    $$type: 'HealthOracleNotify',
                    networkLoad: BigInt(networkLoad),
                    priorityMultiplier: BigInt(priorityMultiplier),
                }),
            )
            .endCell();

        await this.sendInternal(this.economicsManager, body, '0.05');
        this.lastReportTs = now;
        this.lastNetworkLoad = networkLoad;
        this.lastPriorityMultiplier = priorityMultiplier;
        this.lastRpcHealthy = healthy;
        await this.persistState();

        if (!healthy) {
            await this.alerts.notify('rpc_unhealthy', {
                networkLoad,
                priorityMultiplier,
                maxLatencyMs: this.cfg.maxLatencyMs,
            });
        }

        this.log.info({ networkLoad, priorityMultiplier, healthy }, 'sent economics health update');
    }

    private async maybeSyncNodeHealth() {
        if (!this.cfg.nodeFeedPath || !this.nodeRegistry) {
            return;
        }
        const now = Date.now();
        const lastSync = this.lastNodeSyncTs ?? 0;
        if (this.cfg.nodeMinIntervalMs > 0 && now - lastSync < this.cfg.nodeMinIntervalMs) {
            return;
        }

        let raw: string;
        try {
            raw = await fs.readFile(this.cfg.nodeFeedPath, 'utf-8');
        } catch (err) {
            this.log.warn({ err, path: this.cfg.nodeFeedPath }, 'failed to read node health feed');
            return;
        }
        let entries: NodeHealthEntry[] = [];
        try {
            const parsed = JSON.parse(raw);
            entries = Array.isArray(parsed) ? parsed : parsed?.nodes ?? [];
        } catch (err) {
            this.log.warn({ err }, 'invalid node health feed JSON');
            return;
        }

        if (entries.length === 0) {
            return;
        }

        const startIdx = this.nodeCursor % entries.length;
        const batch = [];
        for (let i = 0; i < Math.min(entries.length, this.cfg.nodeBatchSize); i += 1) {
            batch.push(entries[(startIdx + i) % entries.length]);
        }

        for (const entry of batch) {
            const addr = Address.parse(entry.address);
            const uptimeBps = Math.max(0, Math.min(10000, Math.round(entry.uptimeBps)));
            const reason = entry.reason ?? (entry.healthy ? 0 : 1);
            const body = beginCell()
                .store(
                    storeHealthOracleNotifyNode({
                        $$type: 'HealthOracleNotify',
                        nodeAddr: addr,
                        healthy: entry.healthy,
                        uptimeBps: BigInt(uptimeBps),
                        reason: BigInt(reason),
                    }),
                )
                .endCell();
            await this.sendInternal(this.nodeRegistry, body, '0.05');
        }

        this.nodeCursor = (startIdx + batch.length) % entries.length;
        this.lastNodeSyncTs = now;
        await this.persistState();
        this.log.info({ count: batch.length }, 'sent node health updates');
    }

    private async sendInternal(to: Address, body: any, tonAmount: string) {
        const seqno = await this.wallet.getSeqno();
        await this.wallet.sendTransfer({
            seqno,
            secretKey: this.walletKey.secretKey,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            messages: [
                internal({
                    to,
                    value: toNano(tonAmount),
                    bounce: true,
                    body,
                }),
            ],
        });
        await this.waitForSeqno(seqno);
    }

    private async waitForSeqno(prevSeqno: number, timeoutMs: number = 30000) {
        const startTime = Date.now();
        while (Date.now() - startTime < timeoutMs) {
            const current = await this.wallet.getSeqno();
            if (current > prevSeqno) {
                return;
            }
            await delay(1000);
        }
        throw new Error(`Timeout waiting for seqno to increase from ${prevSeqno} after ${timeoutMs}ms`);
    }

    private async restoreState() {
        try {
            const raw = await fs.readFile(this.cfg.statePath, 'utf-8');
            const parsed: HealthOracleState = JSON.parse(raw);
            this.lastReportTs = parsed.lastReportTs;
            this.lastNetworkLoad = parsed.lastNetworkLoad;
            this.lastPriorityMultiplier = parsed.lastPriorityMultiplier;
            this.lastRpcHealthy = parsed.lastRpcHealthy;
            this.lastNodeSyncTs = parsed.lastNodeSyncTs;
            this.nodeCursor = parsed.nodeCursor ?? 0;
            this.log.info({ statePath: this.cfg.statePath }, 'restored health oracle state');
        } catch (err) {
            const code = (err as NodeJS.ErrnoException).code;
            if (code !== 'ENOENT') {
                this.log.warn({ err }, 'failed to restore health oracle state');
            }
        }
    }

    private async persistState() {
        const state: HealthOracleState = {
            lastReportTs: this.lastReportTs,
            lastNetworkLoad: this.lastNetworkLoad,
            lastPriorityMultiplier: this.lastPriorityMultiplier,
            lastRpcHealthy: this.lastRpcHealthy,
            lastNodeSyncTs: this.lastNodeSyncTs,
            nodeCursor: this.nodeCursor,
        };
        try {
            await fs.mkdir(dirname(this.cfg.statePath), { recursive: true });
            await fs.writeFile(this.cfg.statePath, JSON.stringify(state, null, 2), 'utf-8');
        } catch (err) {
            this.log.warn({ err }, 'failed to persist health oracle state');
        }
    }
}

function delay(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
