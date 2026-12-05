// build-lambda.js: Bundles src/lambda.js and everything it uses into one file, dist/lambda/lambda.mjs (npm run build:lambda).
// template.yaml points all four Lambda functions at this folder, so sam deploy uploads just this small bundle.
import { build } from 'esbuild';
import { rmSync } from 'node:fs';

const OUT_DIR = 'dist/lambda';

rmSync(OUT_DIR, { recursive: true, force: true });

await build({
    entryPoints: ['src/lambda.js'],
    outfile: `${OUT_DIR}/lambda.mjs`,
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'esm',
    // Some packages (pg, express) use require(); this gives the ES module bundle a working require
    banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
    // pg's optional native driver isn't installed or used
    external: ['pg-native'],
    sourcemap: true,
    legalComments: 'none',
    logLevel: 'info'
});
