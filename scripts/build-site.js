// build-site.js: Builds dist/site/, the files for the S3 site bucket (npm run build:site).
// It has the same paths Express serves on your laptop: public/, plus Cropper.js and the two fonts from node_modules.
import { cpSync, rmSync, existsSync } from 'node:fs';
import { basename } from 'node:path';

const OUT = 'dist/site';

// What goes where: [from, to]
const COPIES = [
    ['public', OUT],
    ['node_modules/cropperjs/dist', `${OUT}/vendor/cropperjs`],
    ['node_modules/@fontsource-variable/outfit/files', `${OUT}/vendor/fonts/outfit`],
    ['node_modules/@fontsource-variable/dm-sans/files', `${OUT}/vendor/fonts/dm-sans`]
];

// Never uploaded: Mac system files and temporary zz- test pages
function keep(path) {
    const name = basename(path);
    return name !== '.DS_Store' && !name.startsWith('zz-');
}

rmSync(OUT, { recursive: true, force: true });

for (const [from, to] of COPIES) {
    if (!existsSync(from)) {
        console.error(`Missing ${from}. Run npm install first.`);
        process.exit(1);
    }
    cpSync(from, to, { recursive: true, filter: keep });
}

console.log(`Built ${OUT}. Upload it with: aws s3 sync ${OUT} s3://<site bucket> --delete`);
