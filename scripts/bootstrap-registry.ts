import 'dotenv/config';
import { randomBytes } from 'crypto';
import fs from 'fs';
import path from 'path';
import { beginCell, toNano, Address, Cell } from '@ton/core';
import { TonClient, WalletContractV4, WalletContractV5R1, SendMode, internal, type OpenedContract } from '@ton/ton';
import { mnemonicToWalletKey } from '@ton/crypto';
import { storeRegisterModel } from '../build/ModelRegistry_ModelRegistry';
import { storeRegisterNode } from '../build/NodeRegistryV2_NodeRegistryV2';

const configPath = path.resolve(process.cwd(), 'registry.config.json');

type WalletContract = WalletContractV4 | WalletContractV5R1;

type ModelConfig = {
    name?: string;
    ipfs?: string;
    modelHash?: string;
    baselineHash?: string;
    priceTon?: number;
    valueTon?: number;
};

type NodeConfig = {
    alias?: string;
    pubkey: string;
    stakeTon?: number;
};

async function main() {
    if (!fs.existsSync(configPath)) {
        throw new Error(`Missing ${configPath}.`);
    }
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as { models?: ModelConfig[]; nodes?: NodeConfig[] };
    const models = raw.models ?? [];
    const nodes = raw.nodes ?? [];

    if (models.length === 0 && nodes.length === 0) {
        console.log('Nothing to register; config arrays are empty.');
        return;
    }

    const endpoint = requireEnv('TON_ENDPOINT');
    const modelRegistry = requireEnv('MODEL_REGISTRY_ADDRESS');
    const nodeRegistry = requireEnv('NODE_REGISTRY_ADDRESS');
    const mnemonicSource = process.env.REQUEST_MNEMONIC ?? process.env.MNEMONIC;
    if (!mnemonicSource) {
        throw new Error('Set REQUEST_MNEMONIC or MNEMONIC in .env');
    }
    const mnemonic = mnemonicSource.split(' ').map((w) => w.trim()).filter(Boolean);

    const client = new TonClient({ endpoint, apiKey: process.env.TON_API_KEY?.trim() });
    const keyPair = await mnemonicToWalletKey(mnemonic);
    const walletContract = createWalletContract(keyPair.publicKey);
    const wallet = client.open(walletContract) as OpenedContract<WalletContract>;

    for (const model of models) {
        await registerModel(wallet, keyPair.secretKey, modelRegistry, model);
    }

    for (const node of nodes) {
        await registerNode(wallet, keyPair.secretKey, nodeRegistry, node);
    }

    console.log('Bootstrap completed.');
}

async function registerModel(
    wallet: OpenedContract<WalletContract>,
    secretKey: Buffer,
    registryAddr: string,
    model: ModelConfig,
) {
    const modelHash = parseUint256(model.modelHash ?? randomUint256());
    const baselineHash = parseUint256(model.baselineHash ?? randomUint256());
    const ipfsCell = buildIpfsCell(model.ipfs);
    const priceTon = model.priceTon ?? 0.1;
    const valueTon = model.valueTon ?? priceTon * 2;

    const body = beginCell()
        .store(
            storeRegisterModel({
                $$type: 'RegisterModel',
                modelHash,
                ipfsUri: ipfsCell,
                pricePerInference: toNano(priceTon),
                baselineHash,
            }),
        )
        .endCell();

    await send(wallet, secretKey, Address.parse(registryAddr), valueTon, body);
    console.log('Model registered:', model.name ?? modelHash.toString(16));
}

async function registerNode(
    wallet: OpenedContract<WalletContract>,
    secretKey: Buffer,
    registryAddr: string,
    node: NodeConfig,
) {
    const stake = node.stakeTon ?? parseFloat(process.env.NODE_MIN_STAKE_TON ?? '1');
    const body = beginCell()
        .store(
            storeRegisterNode({
                $$type: 'RegisterNode',
                pubkey: parseUint256(node.pubkey),
            }),
        )
        .endCell();
    await send(wallet, secretKey, Address.parse(registryAddr), stake, body);
    console.log('Node registered:', node.alias ?? node.pubkey);
}

async function send(
    wallet: OpenedContract<WalletContract>,
    secretKey: Buffer,
    to: Address,
    valueTon: number,
    body: Cell,
) {
    const seqno = await wallet.getSeqno();
    await wallet.sendTransfer({
        seqno,
        secretKey,
        sendMode: SendMode.PAY_GAS_SEPARATELY,
        messages: [
            internal({
                to,
                value: toNano(valueTon),
                bounce: true,
                body,
            }),
        ],
    });
    await waitSeqno(wallet, seqno);
}

async function waitSeqno(wallet: OpenedContract<WalletContract>, oldSeqno: number) {
    while (true) {
        const current = await wallet.getSeqno();
        if (current > oldSeqno) {
            return;
        }
        await new Promise((resolve) => setTimeout(resolve, 1000));
    }
}

function createWalletContract(publicKey: Buffer): WalletContract {
    const version = (process.env.TON_WALLET_VERSION ?? 'v5r1').toLowerCase();
    if (version === 'v4') {
        return WalletContractV4.create({ workchain: 0, publicKey });
    }
    if (version === 'v5r1') {
        const networkGlobalId = getNetworkGlobalId();
        const subwallet = Number(process.env.TON_SUBWALLET_NUMBER ?? '0');
        return WalletContractV5R1.create({
            publicKey,
            walletId: {
                networkGlobalId,
                context: {
                    workchain: 0,
                    walletVersion: 'v5r1',
                    subwalletNumber: subwallet,
                },
            },
        });
    }
    throw new Error(`Unsupported TON_WALLET_VERSION "${version}"`);
}

function getNetworkGlobalId() {
    if (process.env.TON_NETWORK_GLOBAL_ID) {
        return Number(process.env.TON_NETWORK_GLOBAL_ID);
    }
    const endpoint = requireEnv('TON_ENDPOINT').toLowerCase();
    if (endpoint.includes('testnet') || endpoint.includes('sandbox')) {
        return -3;
    }
    return -239;
}

function parseUint256(value: string): bigint {
    const normalized = value.startsWith('0x') ? value.slice(2) : value;
    if (!/^[0-9a-fA-F]+$/.test(normalized)) {
        throw new Error(`Invalid hex uint256: ${value}`);
    }
    return BigInt('0x' + normalized.padStart(64, '0'));
}

function randomUint256(): string {
    return randomBytes(32).toString('hex');
}

function buildIpfsCell(uri?: string): Cell | null {
    if (!uri) {
        return null;
    }
    return beginCell().storeBuffer(Buffer.from(uri)).endCell();
}

function requireEnv(name: string): string {
    const value = process.env[name];
    if (!value || value.trim().length === 0) {
        throw new Error(`Missing required env var ${name}`);
    }
    return value.trim();
}

void main().catch((err) => {
    console.error('Bootstrap failed', err);
    process.exit(1);
});

