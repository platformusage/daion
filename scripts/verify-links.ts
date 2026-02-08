import 'dotenv/config';
import { Address } from '@ton/core';
import { TonClient } from '@ton/ton';
import { DaionRegistry } from '../build/DaionRegistry_DaionRegistry';
import { RequestManagerV2 } from '../build/RequestManagerV2_RequestManagerV2';
import { NodeRegistryV2 } from '../build/NodeRegistryV2_NodeRegistryV2';
import { EconomicsManager } from '../build/EconomicsManager_EconomicsManager';
import { StakingPool } from '../build/StakingPool_StakingPool';
import { InsurancePool } from '../build/InsurancePool_InsurancePool';

async function main() {
    const endpoint = requireEnv('TON_ENDPOINT');
    const client = new TonClient({ endpoint, apiKey: process.env.TON_API_KEY?.trim() });

    const daion = client.open(DaionRegistry.fromAddress(Address.parse(requireEnv('DAION_REGISTRY_ADDRESS'))));
    const requestManager = client.open(RequestManagerV2.fromAddress(Address.parse(requireEnv('REQUEST_MANAGER_ADDRESS'))));
    const nodeRegistry = client.open(NodeRegistryV2.fromAddress(Address.parse(requireEnv('NODE_REGISTRY_ADDRESS'))));
    const economicsManager = client.open(EconomicsManager.fromAddress(Address.parse(requireEnv('ECONOMICS_MANAGER_ADDRESS'))));
    const stakingPool = client.open(StakingPool.fromAddress(Address.parse(requireEnv('STAKING_POOL_ADDRESS'))));
    const insurancePool = client.open(InsurancePool.fromAddress(Address.parse(requireEnv('INSURANCE_POOL_ADDRESS'))));

    const [
        daionLinks,
        requestLinks,
        nodeLinks,
        economicsLinks,
        stakingLinks,
        insuranceLinks,
    ] = await Promise.all([
        daion.getGetLinks(),
        requestManager.getGetLinks(),
        nodeRegistry.getGetLinks(),
        economicsManager.getGetLinks(),
        stakingPool.getGetLinks(),
        insurancePool.getGetLinks(),
    ]);

    printLinks('DaionRegistry', daionLinks);
    printLinks('RequestManagerV2', requestLinks);
    printLinks('NodeRegistryV2', nodeLinks);
    printLinks('EconomicsManager', economicsLinks);
    printLinks('StakingPool', stakingLinks);
    printLinks('InsurancePool', insuranceLinks);
}

function printLinks(label: string, links: Record<string, unknown>) {
    console.log(`${label} links:`);
    for (const [key, value] of Object.entries(links)) {
        if (key === '$$type') {
            continue;
        }
        console.log(`  ${key}: ${formatValue(value)}`);
    }
}

function formatValue(value: unknown): string {
    if (typeof value === 'bigint') {
        return value.toString();
    }
    if (value instanceof Address) {
        return value.toString();
    }
    if (typeof value === 'boolean') {
        return value ? 'true' : 'false';
    }
    if (value === null || value === undefined) {
        return 'null';
    }
    return String(value);
}

function requireEnv(name: string): string {
    const value = process.env[name];
    if (!value || value.trim().length === 0) {
        throw new Error(`Missing required env var ${name}`);
    }
    return value.trim();
}

void main().catch((err) => {
    console.error('Verify links failed', err);
    process.exit(1);
});
