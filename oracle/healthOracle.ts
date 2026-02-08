import { loadHealthConfig } from './healthConfig';
import { HealthOracleService } from './healthOracleService';

async function main() {
    try {
        const config = loadHealthConfig();
        const service = await HealthOracleService.create(config);
        await service.start();
    } catch (err) {
        // eslint-disable-next-line no-console
        console.error('Health Oracle failed to start', err);
        process.exit(1);
    }
}

void main();
