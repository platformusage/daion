import 'dotenv/config';
import { execSync } from 'node:child_process';
import { promises as fs } from 'fs';
import { dirname } from 'path';

type CommandResult = {
    name: string;
    command: string;
    ok: boolean;
    output: string;
};

async function main() {
    const args = new Set(process.argv.slice(2));
    const results: CommandResult[] = [];

    if (!args.has('--skip-build')) {
        results.push(runCommand('Build contracts', 'npm run build'));
    }
    if (!args.has('--skip-test')) {
        results.push(runCommand('Test suite', 'npm test'));
    }
    if (!args.has('--skip-analyze')) {
        results.push(runCommand('Static analyze', 'npm run analyze'));
    }
    if (!args.has('--skip-fuzz')) {
        results.push(runCommand('Fuzz (short)', 'npm run fuzz', { env: { FUZZ_RUNS: '3' } }));
    }

    const report = buildReport(results);
    const outPath = (process.env.AUDIT_REPORT_PATH ?? './reports/audit-report.md').trim();
    await fs.mkdir(dirname(outPath), { recursive: true });
    await fs.writeFile(outPath, report, 'utf-8');
    // eslint-disable-next-line no-console
    console.log(`Audit report written to ${outPath}`);
}

function runCommand(name: string, command: string, options?: { env?: Record<string, string> }): CommandResult {
    try {
        const env = options?.env ? { ...process.env, ...options.env } : process.env;
        const output = execSync(command, { encoding: 'utf-8', stdio: 'pipe', env });
        return { name, command, ok: true, output: output.trim() };
    } catch (err: any) {
        const stdout = err?.stdout?.toString?.() ?? '';
        const stderr = err?.stderr?.toString?.() ?? '';
        const output = [stdout, stderr].filter(Boolean).join('\n').trim();
        return { name, command, ok: false, output };
    }
}

function buildReport(results: CommandResult[]): string {
    const now = new Date().toISOString();
    const lines: string[] = [];
    lines.push('# Audit Report');
    lines.push('');
    lines.push(`Generated: ${now}`);
    lines.push('');
    lines.push('## Commands');
    for (const result of results) {
        lines.push(`- ${result.name}: \`${result.command}\` -> ${result.ok ? 'OK' : 'FAIL'}`);
    }
    lines.push('');
    lines.push('## Output (truncated)');
    for (const result of results) {
        lines.push(`### ${result.name}`);
        lines.push('```');
        lines.push(truncate(result.output, 4000));
        lines.push('```');
    }
    lines.push('');
    lines.push('## Manual Review Checklist');
    lines.push('- Verify escrow distribution invariants and rounding behavior.');
    lines.push('- Review circuit breaker thresholds and health oracle thresholds.');
    lines.push('- Confirm replay protection for Reveal and off-chain state persistence.');
    lines.push('- Validate staking/insurance pool caps and access controls.');
    lines.push('- Review external dependencies (RPC endpoints, AI providers).');
    lines.push('');
    return lines.join('\n');
}

function truncate(value: string, max: number) {
    if (value.length <= max) {
        return value;
    }
    return `${value.slice(0, max)}\n...truncated...`;
}

void main().catch((err) => {
    // eslint-disable-next-line no-console
    console.error('Audit report failed', err);
    process.exit(1);
});
