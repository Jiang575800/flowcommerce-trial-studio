import {composeMonitor} from './frontend/monitor/compose.mjs';
import {copyFile, mkdir, readFile, writeFile} from 'node:fs/promises';

const project = new URL('./', import.meta.url);
const [html, routes] = await Promise.all([
  readFile(new URL('frontend/FlowCommerce-最新版-2026-12-05.html', project), 'utf8').then(composeMonitor),
  readFile(new URL('routes.js', project), 'utf8'),
]);

const server = new URL('dist/server/', project);
const hosting = new URL('dist/.openai/', project);
await Promise.all([
  mkdir(new URL('server/demo-api/', server), {recursive: true}),
  mkdir(new URL('frontend/monitor/', server), {recursive: true}),
  mkdir(hosting, {recursive: true}),
]);
await Promise.all([
  writeFile(new URL('index.js', server), [
    'const SITE_HTML = ' + JSON.stringify(html) + ';',
    routes,
    'export default createSite(SITE_HTML);',
    '',
  ].join('\n')),
  ...['monitor-data.mjs','public-snapshot.json'].map(file => {
    const path = 'frontend/monitor/' + file;
    return copyFile(new URL(path, project), new URL(path, server));
  }),
  copyFile(new URL('server/monitor.mjs', project), new URL('server/monitor.mjs', server)),
  copyFile(new URL('server/demo-api/supplier-adapter.mjs', project), new URL('server/demo-api/supplier-adapter.mjs', server)),
  copyFile(new URL('.openai/hosting.json', project), new URL('hosting.json', hosting)),
]);
