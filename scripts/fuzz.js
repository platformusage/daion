// Fuzz runner: executes randomized scenarios through Jest with deterministic seeds.
const { execSync } = require('node:child_process');

function parseNumberArg(argv, name, fallback) {
  let value = Number(fallback);
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === `--${name}` && i + 1 < argv.length) {
      value = Number(argv[i + 1]);
      i += 1;
      continue;
    }
    if (arg.startsWith(`--${name}=`)) {
      value = Number(arg.slice(`--${name}=`.length));
    }
  }
  if (!Number.isFinite(value) || value <= 0) {
    return 1;
  }
  return Math.floor(value);
}

const argv = process.argv.slice(2);
const runs = parseNumberArg(argv, 'runs', process.env.FUZZ_RUNS || 5);
const scenarios = parseNumberArg(argv, 'scenarios', process.env.FUZZ_SCENARIOS || 8);
const baseSeed = parseNumberArg(argv, 'seed', process.env.FUZZ_SEED || Date.now());

for (let i = 0; i < runs; i += 1) {
  const seed = baseSeed + i;
  console.log(`\n[FUZZ] iteration ${i + 1}/${runs} seed=${seed} scenarios=${scenarios}`);
  execSync('npx jest --config jest.config.cjs --runInBand --testTimeout=30000', {
    stdio: 'inherit',
    env: {
      ...process.env,
      FUZZ_MODE: '1',
      FUZZ_ITERATION: String(i + 1),
      FUZZ_SEED: String(seed),
      FUZZ_SCENARIOS: String(scenarios),
    },
  });
}
