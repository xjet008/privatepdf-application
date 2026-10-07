import { cp, mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
const target = path.resolve('public/ocr');
await mkdir(target, { recursive: true });
await cp('node_modules/tesseract.js/dist/worker.min.js', path.join(target, 'worker.min.js'));
await cp('node_modules/tesseract.js/LICENSE.md', path.join(target, 'TESSERACT-LICENSE.md'));
await cp('licenses/TESSDATA-LICENSE.txt', path.join(target, 'TESSDATA-LICENSE.txt'));
await writeFile(
  path.join(target, 'TESSDATA-NOTICE.txt'),
  'English 4.0.0_best_int trained data, distributed unchanged from @tesseract.js-data/eng 1.0.0.\n' +
    'Source and upstream Apache-2.0 license: https://github.com/naptha/tessdata/tree/gh-pages\n' +
    'The npm package declares MIT; the upstream model repository distributes its data under Apache-2.0.\n',
);
const source = 'node_modules/tesseract.js-core';
for (const file of await readdir(source))
  if (file.endsWith('.wasm.js') || file.endsWith('.wasm') || file === 'LICENSE')
    await cp(path.join(source, file), path.join(target, file));
await cp(
  'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
  path.join(target, 'eng.traineddata.gz'),
);
const sizes = {};
for (const file of await readdir(target)) sizes[file] = (await stat(path.join(target, file))).size;
await writeFile(path.join(target, 'assets.json'), JSON.stringify(sizes, null, 2));
