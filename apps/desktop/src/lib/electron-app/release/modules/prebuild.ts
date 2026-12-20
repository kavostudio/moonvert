import { writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import packageJSON from '../../../../../package.json';
import { getDevFolder } from '../utils/path';

const { main, scripts: _scripts, resources: _resources, devDependencies: _devDependencies, ...metadata } = packageJSON;
const manifest = { ...metadata, main: `./main/${basename(main)}` };

writeFileSync(resolve(getDevFolder(main), 'package.json'), JSON.stringify(manifest, null, 2));
