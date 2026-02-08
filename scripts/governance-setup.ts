import 'dotenv/config';
import { Address, beginCell, toNano } from '@ton/core';
import { TonClient, WalletContractV4, WalletContractV5R1, SendMode, internal, type OpenedContract } from '@ton/ton';
import { mnemonicToWalletKey } from '@ton/crypto';
import { storeSetGovernanceRegistry } from '../build/DaionRegistry_DaionRegistry';

type WalletContract = WalletContractV4 | WalletContractV5R1;

type SetupContext = {
    client: TonClient;
    wallet: OpenedContract<WalletContract>;
    secretKey: Buffer;
};

async function main() {
    const enabled = !process.argv.includes('--disable');
    const registryArg = getArg('--registry');
    const registry =
        registryArg ??
        process.env.GOVERNANCE_REGISTRY_ADDRESS?.trim() ??
        process.env.DAION_REGISTRY_ADDRESS?.trim();
    if (!registry) {
        throw new Error('Provide --registry or set GOVERNANCE_REGISTRY_ADDRESS/DAION_REGISTRY_ADDRESS');
    }

    const ctx = await createContext();
    const daionRegistry = requireEnv('DAION_REGISTRY_ADDRESS');

    const body = beginCell()
        .store(
            storeSetGovernanceRegistry({
                $$type: 'SetGovernanceRegistry',
                registry: Address.parse(registry),
                enabled: BigInt(enabled ? 1 : 0),
            }),
        )
        .endCell();

    await send(ctx, Address.parse(daionRegistry), body);
    console.log('Governance registry update sent');
    console.log('  target:', daionRegistry);
    console.log('  registry:', registry);
    console.log('  enabled:', enabled ? '1' : '0');
}

async function createContext(): Promise<SetupContext> {
    const mnemonicSource = process.env.REQUEST_MNEMONIC ?? process.env.MNEMONIC;
    if (!mnemonicSource) {
        throw new Error('Set REQUEST_MNEMONIC or MNEMONIC in .env');
    }
    const mnemonic = mnemonicSource.split(' ').map((w) => w.trim()).filter(Boolean);
    const keyPair = await mnemonicToWalletKey(mnemonic);
    const endpoint = requireEnv('TON_ENDPOINT');
    const client = new TonClient({ endpoint, apiKey: process.env.TON_API_KEY?.trim() });
    const walletContract = createWalletContract(keyPair.publicKey);
    const wallet = client.open(walletContract);
    return { client, wallet, secretKey: keyPair.secretKey };
}

async function send(ctx: SetupContext, to: Address, body: any) {
    const seqno = await ctx.wallet.getSeqno();
    await ctx.wallet.sendTransfer({
        seqno,
        secretKey: ctx.secretKey,
        sendMode: SendMode.PAY_GAS_SEPARATELY,
        messages: [
            internal({
                to,
                value: toNano('0.1'),
                bounce: true,
                body,
            }),
        ],
    });
    await waitForSeqno(ctx.wallet, seqno);
}

async function waitForSeqno(wallet: OpenedContract<WalletContract>, prevSeqno: number) {
    while (true) {
        const current = await wallet.getSeqno();
        if (current > prevSeqno) {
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

function requireEnv(name: string): string {
    const value = process.env[name];
    if (!value || value.trim().length === 0) {
        throw new Error(`Missing required env var ${name}`);
    }
    return value.trim();
}

void main().catch((err) => {
    console.error('Failed to update governance registry', err);
    process.exit(1);
});
