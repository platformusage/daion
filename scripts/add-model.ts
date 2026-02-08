import 'dotenv/config';
import { beginCell, toNano, Address, Cell } from '@ton/core';
import { TonClient, WalletContractV4, WalletContractV5R1, SendMode, internal } from '@ton/ton';
import { mnemonicToWalletKey } from '@ton/crypto';
import { storeRegisterModel } from '../build/ModelRegistry_ModelRegistry';
import { randomBytes } from 'crypto';

type WalletContract = WalletContractV4 | WalletContractV5R1;

async function main() {
    const endpoint = requireEnv('TON_ENDPOINT');
    const registryAddress = requireEnv('MODEL_REGISTRY_ADDRESS');

    const mnemonicSource = process.env.REQUEST_MNEMONIC ?? process.env.MNEMONIC;
    if (!mnemonicSource) {
        throw new Error('Set REQUEST_MNEMONIC or MNEMONIC in .env');
    }
    const mnemonic = mnemonicSource.split(' ').map((w) => w.trim()).filter(Boolean);

    const modelHashArg = getArg('--model-hash') ?? randomUint256();
    const baselineHashArg = getArg('--baseline-hash') ?? randomUint256();
    const modelHash = parseUint256(modelHashArg);
    const baselineHash = parseUint256(baselineHashArg);
    const ipfs = getArg('--ipfs');
    const ipfsCell = buildIpfsCell(ipfs);
    const priceTonArg = getArg('--price') ?? '0.1';
    const priceTon = parseFloat(priceTonArg);
    if (Number.isNaN(priceTon) || priceTon < 0) {
        throw new Error(`Invalid --price: ${priceTonArg}`);
    }
    const sendValueTonArg = getArg('--value') ?? '0.2';
    const sendValueTon = parseFloat(sendValueTonArg);
    if (Number.isNaN(sendValueTon) || sendValueTon <= 0) {
        throw new Error(`Invalid --value: ${sendValueTonArg}`);
    }

    const client = new TonClient({ endpoint, apiKey: process.env.TON_API_KEY?.trim() });
    const keyPair = await mnemonicToWalletKey(mnemonic);
    const wallet = client.open(createWalletContract(keyPair.publicKey));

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

    const seqno = await wallet.getSeqno();
    await wallet.sendTransfer({
        seqno,
        secretKey: keyPair.secretKey,
        sendMode: SendMode.PAY_GAS_SEPARATELY,
        messages: [
            internal({
                to: Address.parse(registryAddress),
                value: toNano(sendValueTon),
                bounce: true,
                body,
            }),
        ],
    });

    console.log('Model registration submitted');
    console.log('  modelHash:', '0x' + modelHash.toString(16));
    console.log('  baselineHash:', '0x' + baselineHash.toString(16));
    if (ipfs) {
        console.log('  ipfs:', ipfs);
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

function getArg(name: string): string | undefined {
    const idx = process.argv.indexOf(name);
    if (idx === -1) {
        return undefined;
    }
    const value = process.argv[idx + 1];
    if (!value || value.startsWith('--')) {
        throw new Error(`Flag ${name} requires a value`);
    }
    return value;
}

function parseUint256(value: string): bigint {
    const normalized = value.startsWith('0x') ? value.slice(2) : value;
    if (!/^[0-9a-fA-F]+$/.test(normalized)) {
        throw new Error('Expected hex uint256');
    }
    return BigInt('0x' + normalized);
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
    console.error('Failed to register model', err);
    process.exit(1);
});
