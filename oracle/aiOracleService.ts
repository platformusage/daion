import { promises as fs } from 'fs';
import { dirname } from 'path';
import { Address, beginCell, Cell, SendMode, toNano, internal } from '@ton/core';
import { TonClient, WalletContractV4, OpenedContract } from '@ton/ton';
import { KeyPair, mnemonicToWalletKey, sha256_sync, sign } from '@ton/crypto';
import { randomBytes } from 'crypto';
import OpenAI from 'openai';
import pino from 'pino';
import {
    AIRequestSLA,
    loadAIRequestSLA,
    storeCommit,
    storeReveal,
    SignedBundle,
} from '../build/RequestManagerV2_RequestManagerV2';
import { OracleConfig } from './config';
import { AlertSink } from './alerts';

type InferenceResult = {
    output: string;
};

type OracleState = {
    lastTx?: { lt: string; hash: string };
    processed?: string[];
};

export class AIOracleService {
    private readonly log = pino({ name: 'ai-oracle' });
    private readonly processed = new Set<string>();
    private lastTx?: { lt: string; hash: string };
    private consecutiveFailures = 0;
    private circuitOpenUntil?: number;
    private readonly alerts: AlertSink;

    private constructor(
        private readonly cfg: OracleConfig,
        private readonly client: TonClient,
        private readonly wallet: OpenedContract<WalletContractV4>,
        private readonly walletKey: KeyPair,
        private readonly requestManager: Address,
        private readonly openai: OpenAI,
    ) {
        this.alerts = new AlertSink({
            alertWebhookUrl: cfg.alertWebhookUrl,
            alertCooldownMs: cfg.alertCooldownMs,
            serviceName: 'ai-oracle',
        });
    }

    static async create(cfg: OracleConfig) {
        const client = new TonClient({ endpoint: cfg.tonEndpoint, apiKey: cfg.tonApiKey });
        const walletKey = await mnemonicToWalletKey(cfg.walletMnemonic);
        const wallet = WalletContractV4.create({ workchain: 0, publicKey: walletKey.publicKey });
        const openedWallet = client.open(wallet);
        const openai = new OpenAI({ apiKey: cfg.openAIApiKey });
        const requestManager = Address.parse(cfg.requestManagerAddress);
        const service = new AIOracleService(cfg, client, openedWallet, walletKey, requestManager, openai);
        await service.restoreState();
        return service;
    }

    async start() {
        this.log.info(
            {
                requestManager: this.requestManager.toString(),
                wallet: this.wallet.address.toString(),
                model: this.cfg.openAIModel,
            },
            'AI Oracle service started',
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
                await this.pollRequests();
                this.consecutiveFailures = 0;
                this.circuitOpenUntil = undefined;
            }
            catch (err) {
                this.consecutiveFailures += 1;
                this.log.error({ err, consecutiveFailures: this.consecutiveFailures }, 'polling failed');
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

    private async pollRequests() {
        const txs = await this.client.getTransactions(this.requestManager, {
            limit: 20,
            lt: this.lastTx?.lt,
            hash: this.lastTx?.hash,
            inclusive: false,
        });

        if (txs.length === 0) {
            return;
        }

        const chronological = [...txs].reverse();
        let stateDirty = false;
        for (const tx of chronological) {
            const nextLastTx = { lt: tx.lt.toString(), hash: tx.hash().toString('base64') };
            const body = tx.inMessage?.body;
            if (!body) {
                this.lastTx = nextLastTx;
                stateDirty = true;
                continue;
            }
            let request: AIRequestSLA;
            try {
                request = loadAIRequestSLA(body.beginParse());
            } catch (err) {
                this.log.debug({ err: err instanceof Error ? err.message : String(err) }, 'skipping non-AIRequestSLA message');
                this.lastTx = nextLastTx;
                stateDirty = true;
                continue;
            }

            try {
                await this.processRequest(request);
                this.lastTx = nextLastTx;
                stateDirty = true;
            } catch (err) {
                this.log.error({ err, queryId: request.queryId.toString() }, 'failed to process request');
                throw err;
            }
        }

        if (stateDirty) {
            await this.persistState();
        }
    }

    private async processRequest(request: AIRequestSLA) {
        const key = request.queryId.toString();
        if (this.processed.has(key)) {
            this.log.debug({ queryId: key }, 'request already processed, skipping');
            return;
        }
        this.processed.add(key);
        this.log.info({ queryId: key }, 'processing new request');

        try {
            const inference = await this.runInference(request);
            const resultHash = bufferToBigInt(sha256_sync(Buffer.from(inference.output, 'utf-8')));
            const nonce = bufferToBigInt(randomBytes(32));
            const commitHash = this.computeCommitHash(resultHash, nonce);

            await this.sendCommit(request, commitHash);
            await delay(this.cfg.revealDelayMs);
            await this.sendReveal(request, resultHash, nonce, inference.output);
        } catch (err) {
            this.log.error({ err, queryId: key }, 'failed to process request');
            // Remove from processed set to allow retry
            this.processed.delete(key);
            throw err;
        }
    }

    private async runInference(request: AIRequestSLA): Promise<InferenceResult> {
        const prompt = [
            `You are a DAION oracle node.`,
            `Request ID: ${request.queryId.toString()}`,
            `Original requester: ${request.requester.toString()}`,
            `Model ID: ${request.sla.modelId.toString()}`,
            `Please provide a concise JSON payload describing the inference result.`,
        ].join('\n');

        try {
            const completion = await this.openai.chat.completions.create({
                model: this.cfg.openAIModel,
                temperature: 0.2,
                messages: [
                    { role: 'system', content: 'Respond with valid JSON only.' },
                    { role: 'user', content: prompt },
                ],
            });

            const output = completion.choices[0]?.message?.content?.trim();
            if (!output) {
                this.log.warn({ queryId: request.queryId.toString() }, 'empty inference result');
                return { output: '{"error":"empty"}' };
            }
            return { output };
        } catch (err) {
            this.log.error({ err, queryId: request.queryId.toString() }, 'inference failed');
            throw new Error(`Inference failed: ${err instanceof Error ? err.message : String(err)}`);
        }
    }

    private computeCommitHash(resultHash: bigint, nonce: bigint): bigint {
        const payload = Buffer.concat([bigIntToBuffer(resultHash, 32), bigIntToBuffer(nonce, 32)]);
        return bufferToBigInt(sha256_sync(payload));
    }

    private async sendCommit(request: AIRequestSLA, commitHash: bigint) {
        const body = beginCell()
            .store(
                storeCommit({
                    $$type: 'Commit',
                    queryId: request.queryId,
                    nodeAddr: this.wallet.address,
                    commitHash,
                }),
            )
            .endCell();

        await this.sendInternal(body, this.cfg.commitTonValue);
        this.log.info({ queryId: request.queryId.toString() }, 'commit sent');
    }

    private async sendReveal(request: AIRequestSLA, resultHash: bigint, nonce: bigint, output: string) {
        const ts = BigInt(Math.floor(Date.now() / 1000));
        const resultCell = beginCell().storeBuffer(Buffer.from(output, 'utf-8')).endCell();
        const signedFieldsCell = beginCell()
            .storeUint(request.queryId, 64)
            .storeAddress(this.wallet.address)
            .storeUint(resultHash, 256)
            .storeUint(nonce, 256)
            .storeUint(ts, 64)
            .endCell();
        const signedFieldsHash = bufferToBigInt(signedFieldsCell.hash());
        const signedDataCell = beginCell().storeUint(signedFieldsHash, 256).endCell();

        const signature = sign(signedDataCell.hash(), this.walletKey.secretKey);
        const bundle: SignedBundle = {
            $$type: 'SignedBundle',
            signature,
            signedData: signedDataCell.beginParse(),
        };

        const body = beginCell()
            .store(
                storeReveal({
                    $$type: 'Reveal',
                    bundle,
                    queryId: request.queryId,
                    nodeAddr: this.wallet.address,
                    resultHash,
                    result: resultCell,
                    nonce,
                    ts,
                }),
            )
            .endCell();

        await this.sendInternal(body, this.cfg.revealTonValue);
        this.log.info({ queryId: request.queryId.toString(), preview: output.slice(0, 80) }, 'reveal sent');
    }

    private async sendInternal(body: Cell, tonAmount: string) {
        try {
            const seqno = await this.wallet.getSeqno();
            await this.wallet.sendTransfer({
                seqno,
                secretKey: this.walletKey.secretKey,
                sendMode: SendMode.PAY_GAS_SEPARATELY,
                messages: [
                    internal({
                        to: this.requestManager,
                        value: toNano(tonAmount),
                        bounce: true,
                        body,
                    }),
                ],
            });
            await this.waitForSeqno(seqno);
        } catch (err) {
            this.log.error({ err, tonAmount }, 'failed to send internal message');
            throw err;
        }
    }

    private async waitForSeqno(prevSeqno: number, timeoutMs: number = 30000): Promise<void> {
        const startTime = Date.now();
        while (Date.now() - startTime < timeoutMs) {
            try {
                const current = await this.wallet.getSeqno();
                if (current > prevSeqno) {
                    return;
                }
            } catch (err) {
                this.log.warn({ err, prevSeqno }, 'Error checking seqno');
            }
            await delay(1000);
        }
        throw new Error(`Timeout waiting for seqno to increase from ${prevSeqno} after ${timeoutMs}ms`);
    }

    private async restoreState() {
        try {
            const raw = await fs.readFile(this.cfg.statePath, 'utf-8');
            const parsed: OracleState = JSON.parse(raw);
            if (parsed.lastTx?.lt && parsed.lastTx?.hash) {
                this.lastTx = parsed.lastTx;
            }
            if (Array.isArray(parsed.processed)) {
                parsed.processed.forEach((key) => this.processed.add(String(key)));
            }
            this.log.info(
                {
                    statePath: this.cfg.statePath,
                    processedCount: this.processed.size,
                    lastTx: this.lastTx,
                },
                'restored oracle state',
            );
        } catch (err) {
            const code = (err as NodeJS.ErrnoException).code;
            if (code !== 'ENOENT') {
                this.log.warn({ err }, 'failed to restore oracle state');
            }
        }
    }

    private async persistState() {
        const state: OracleState = {
            lastTx: this.lastTx,
            processed: Array.from(this.processed),
        };
        try {
            await fs.mkdir(dirname(this.cfg.statePath), { recursive: true });
            await fs.writeFile(this.cfg.statePath, JSON.stringify(state, null, 2), 'utf-8');
        } catch (err) {
            this.log.warn({ err }, 'failed to persist oracle state');
        }
    }
}

function bufferToBigInt(src: Buffer): bigint {
    return BigInt('0x' + src.toString('hex'));
}

function bigIntToBuffer(value: bigint, bytes: number): Buffer {
    const hex = value.toString(16).padStart(bytes * 2, '0');
    return Buffer.from(hex, 'hex');
}

function delay(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
