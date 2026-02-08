import 'dotenv/config';
import { promises as fs } from 'fs';
import { dirname } from 'path';
import { Address, Cell } from '@ton/core';
import { TonClient } from '@ton/ton';
import {
    DaionRegistry,
    loadLogEntry,
    loadMigEntry,
    type LogEntry,
    type MigEntry,
} from '../build/DaionRegistry_DaionRegistry';

type IndexerState = {
    processedKeys?: string[];
};

type IndexerConfig = {
    endpoint: string;
    apiKey?: string;
    registryAddress: string;
    outputPath: string;
    statePath: string;
    pollIntervalMs: number;
    limit: number;
};

async function main() {
    const cfg = loadConfig();
    const client = new TonClient({ endpoint: cfg.endpoint, apiKey: cfg.apiKey });
    const registry = client.open(DaionRegistry.fromAddress(Address.parse(cfg.registryAddress)));
    const state = await loadState(cfg.statePath);

    while (true) {
        const logCell = await registry.getGetEventLog(BigInt(cfg.limit));
        const migrationCell = await registry.getGetMigrationLog(BigInt(cfg.limit));
        const events = parseLogList(logCell).map((entry) => ({
            key: `event:${entry.ts}:${entry.kind}:${entry.addr.toString()}`,
            payload: {
                type: 'event',
                ts: Number(entry.ts),
                kind: Number(entry.kind),
                addr: entry.addr.toString(),
            },
        }));
        const migrations = parseMigrationList(migrationCell).map((entry) => ({
            key: `migration:${entry.ts}:${entry.req.toString()}:${entry.model.toString()}:${entry.node.toString()}`,
            payload: {
                type: 'migration',
                ts: Number(entry.ts),
                requestManager: entry.req.toString(),
                modelRegistry: entry.model.toString(),
                nodeRegistry: entry.node.toString(),
                reqVersion: Number(entry.reqVer),
                modelVersion: Number(entry.modelVer),
            },
        }));

        const merged = [...events, ...migrations];
        const newEntries = merged.filter((entry) => !state.processedKeys?.includes(entry.key));
        if (newEntries.length > 0) {
            await appendJsonLines(cfg.outputPath, newEntries.map((e) => e.payload));
            state.processedKeys = trimKeys([...(state.processedKeys ?? []), ...newEntries.map((e) => e.key)]);
            await saveState(cfg.statePath, state);
            // eslint-disable-next-line no-console
            console.log(`Indexed ${newEntries.length} entries`);
        }

        await delay(cfg.pollIntervalMs);
    }
}

function loadConfig(): IndexerConfig {
    const endpoint = requireEnv('TON_ENDPOINT');
    const registryAddress = requireEnv('DAION_REGISTRY_ADDRESS');
    const outputPath = (process.env.INDEXER_OUTPUT_PATH ?? './reports/indexer.jsonl').trim();
    const statePath = (process.env.INDEXER_STATE_PATH ?? './indexer-state.json').trim();
    const pollIntervalMs = parseNumber('INDEXER_POLL_INTERVAL_MS', 15000);
    const limit = parseNumber('INDEXER_LIMIT', 200);

    if (pollIntervalMs <= 0) {
        throw new Error('INDEXER_POLL_INTERVAL_MS must be > 0');
    }
    if (limit <= 0) {
        throw new Error('INDEXER_LIMIT must be > 0');
    }

    return {
        endpoint,
        apiKey: process.env.TON_API_KEY?.trim(),
        registryAddress,
        outputPath,
        statePath,
        pollIntervalMs,
        limit,
    };
}

function parseLogList(head?: Cell | null): LogEntry[] {
    const entries: LogEntry[] = [];
    let current = head ?? null;
    while (current) {
        const slice = current.beginParse();
        const prev = slice.loadMaybeRef();
        const entryRef = slice.loadRef();
        entries.push(loadLogEntry(entryRef.beginParse()));
        current = prev ?? null;
    }
    return entries.reverse();
}

function parseMigrationList(head?: Cell | null): MigEntry[] {
    const entries: MigEntry[] = [];
    let current = head ?? null;
    while (current) {
        const slice = current.beginParse();
        const prev = slice.loadMaybeRef();
        const entryRef = slice.loadRef();
        entries.push(loadMigEntry(entryRef.beginParse()));
        current = prev ?? null;
    }
    return entries.reverse();
}

async function appendJsonLines(path: string, entries: Record<string, unknown>[]) {
    await fs.mkdir(dirname(path), { recursive: true });
    const lines = entries.map((entry) => JSON.stringify(entry)).join('\n') + '\n';
    await fs.appendFile(path, lines, 'utf-8');
}

async function loadState(path: string): Promise<IndexerState> {
    try {
        const raw = await fs.readFile(path, 'utf-8');
        return JSON.parse(raw) as IndexerState;
    } catch (err) {
        return { processedKeys: [] };
    }
}

async function saveState(path: string, state: IndexerState) {
    await fs.mkdir(dirname(path), { recursive: true });
    await fs.writeFile(path, JSON.stringify(state, null, 2), 'utf-8');
}

function trimKeys(keys: string[], max = 2000) {
    if (keys.length <= max) {
        return keys;
    }
    return keys.slice(keys.length - max);
}

function parseNumber(name: string, fallback: number): number {
    const raw = process.env[name];
    if (!raw || raw.trim().length === 0) {
        return fallback;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
        throw new Error(`Invalid ${name}: ${raw}`);
    }
    return parsed;
}

function requireEnv(name: string): string {
    const value = process.env[name];
    if (!value || value.trim().length === 0) {
        throw new Error(`Missing required env var ${name}`);
    }
    return value.trim();
}

function delay(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

void main().catch((err) => {
    // eslint-disable-next-line no-console
    console.error('Indexer failed', err);
    process.exit(1);
});
