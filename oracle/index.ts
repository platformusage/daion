import { AIOracleService } from './aiOracleService';
import { loadConfig } from './config';

async function main() {
    try {
        const config = loadConfig();
        const service = await AIOracleService.create(config);
        await service.start();
    }
    catch (err) {
        // eslint-disable-next-line no-console
        console.error('AI Oracle failed to start', err);
        process.exit(1);
    }
}

void main();
