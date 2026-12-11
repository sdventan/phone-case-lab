// build-lambda.js: Bundles src/lambda.js and everything it uses into one file, dist/lambda/lambda.mjs (npm run build:lambda).
// It also copies the built site (dist/site, from npm run build:site) into dist/lambda/site, for when Lambda serves the pages
// itself (Hosting=apigateway in template.yaml). template.yaml points all four Lambda functions at this folder,
// so sam deploy uploads just this bundle.
import { build } from 'esbuild';
import { rmSync, cpSync, existsSync } from 'node:fs';

const OUT_DIR = 'dist/lambda';
const SITE_DIR = 'dist/site';

if (!existsSync(SITE_DIR)) {
    console.error(`Missing ${SITE_DIR}. Run npm run build:site first (npm run build:lambda does both).`);
    process.exit(1);
}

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

cpSync(SITE_DIR, `${OUT_DIR}/site`, { recursive: true });
console.log(`Copied ${SITE_DIR} to ${OUT_DIR}/site`);
