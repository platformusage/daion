import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

const cwd = process.cwd();
const envPath = path.join(cwd, '.env');
const examplePath = path.join(cwd, '.env.example');

if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
}

if (!fs.existsSync(examplePath)) {
    console.error('Missing .env.example');
    process.exit(1);
}

const example = fs.readFileSync(examplePath, 'utf-8');
const requiredKeys = new Set<string>();

for (const line of example.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
        continue;
    }
    const match = trimmed.match(/^([A-Z0-9_]+)\s*=/);
    if (match) {
        requiredKeys.add(match[1]);
    }
}

const missing: string[] = [];
for (const key of requiredKeys) {
    const value = process.env[key];
    if (!value || value.trim().length === 0) {
        missing.push(key);
    }
}

const keys = Array.from(requiredKeys).sort();
const missingSorted = missing.sort();

console.log(`Checked ${keys.length} keys from .env.example`);
if (missingSorted.length === 0) {
    console.log('All required keys are present and non-empty.');
} else {
    console.log(`Missing or empty (${missingSorted.length}):`);
    for (const key of missingSorted) {
        console.log(`- ${key}`);
    }
    if (process.argv.includes('--strict')) {
        process.exitCode = 1;
    }
}
