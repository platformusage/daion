import 'dotenv/config';
import { beginCell, toNano, Address } from '@ton/core';
import { TonClient, WalletContractV4, WalletContractV5R1, SendMode, internal } from '@ton/ton';
import { mnemonicToWalletKey } from '@ton/crypto';
import { storeRegisterNode } from '../build/NodeRegistryV2_NodeRegistryV2';

type WalletContract = WalletContractV4 | WalletContractV5R1;

async function main() {
    const pubkeyHex = getArg('--pubkey');
    if (!pubkeyHex) {
        throw new Error('Usage: npm run add-node -- --pubkey <hex> [--stake 1]');
    }
    const registryAddress = requireEnv('NODE_REGISTRY_ADDRESS');
    const endpoint = requireEnv('TON_ENDPOINT');

    const mnemonicSource = process.env.REQUEST_MNEMONIC ?? process.env.MNEMONIC;
    if (!mnemonicSource) {
        throw new Error('Set REQUEST_MNEMONIC or MNEMONIC in .env');
    }
    const mnemonic = mnemonicSource.split(' ').map((w) => w.trim()).filter(Boolean);

    const stakeArg = getArg('--stake') ?? process.env.NODE_MIN_STAKE_TON ?? '1';
    const stake = parseFloat(stakeArg);
    if (Number.isNaN(stake) || stake <= 0) {
        throw new Error(`Invalid stake amount: ${stakeArg}`);
    }

    const pubkey = parseUint256(pubkeyHex);

    const client = new TonClient({ endpoint, apiKey: process.env.TON_API_KEY?.trim() });
    const keyPair = await mnemonicToWalletKey(mnemonic);
    const wallet = client.open(createWalletContract(keyPair.publicKey));

    const body = beginCell()
        .store(
            storeRegisterNode({
                $$type: 'RegisterNode',
                pubkey,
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
                value: toNano(stake),
                bounce: true,
                body,
            }),
        ],
    });

    console.log('Node registration submitted');
    console.log('  pubkey:', '0x' + pubkey.toString(16));
    console.log('  stake TON:', stake);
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
        throw new Error(`pubkey must be hex, got: ${value}`);
    }
    if (normalized.length > 64) {
        throw new Error(`pubkey too long: expected max 64 hex chars, got ${normalized.length}`);
    }
    return BigInt('0x' + normalized);
}

function requireEnv(name: string): string {
    const value = process.env[name];
    if (!value || value.trim().length === 0) {
        throw new Error(`Missing required env var ${name}`);
    }
    return value.trim();
}

void main().catch((err) => {
    console.error('Failed to register node', err);
    process.exit(1);
});
