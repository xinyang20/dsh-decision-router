import semver from 'semver';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { assertCordisPeer } from './compatibility.mjs';
import { spawn } from 'node:child_process';
import { access, copyFile, realpath, symlink, mkdir, mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { localEnvironment, root } from './environment.mjs';

const manifest = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const runtimeDirectory = path.resolve(root, process.argv[3] ?? 'node_modules/@deepseek-ai/dsh');
const runtime = JSON.parse(await readFile(path.join(runtimeDirectory, 'package.json'), 'utf8'));
assert.equal(runtime.name, '@deepseek-ai/dsh');
if (process.env.DSH_EXPECT_VERSION) assert.equal(runtime.version, process.env.DSH_EXPECT_VERSION);
if (!process.argv[3]) assert.equal(runtime.version, manifest.devDependencies['@deepseek-ai/dsh']);
const cli = path.join(runtimeDirectory, runtime.bin.dsh);
let source = process.argv[2] ?? `.runtime/dist/${manifest.name}-${manifest.version}.tgz`;
const expected = process.env.DSH_PACKAGE_VERSION ?? manifest.version;
assert.equal(semver.valid(expected), expected);
const registry = source === manifest.name + '@' + expected;
if (!registry && !source.startsWith('github:') && !source.startsWith('https://')) {
  source = path.resolve(root, source);
  if ((await stat(source)).isDirectory()) source = path.join(source, `${manifest.name}-${manifest.version}.tgz`);
  await access(source);
}
await mkdir(path.join(root, '.runtime/package-check'), { recursive: true });
const directory = await mkdtemp(path.join(root, '.runtime/package-check/run-'));
const environment = { ...localEnvironment(), DSH_TELEMETRY: '0', DSH_HOME: path.join(directory, 'home') };
const fixture = process.env.DSH_FIXTURE_REGISTRY;
if (fixture) {
  assert.match(fixture, /^http:\/\/127\.0\.0\.1:\d+\/$/);
  environment.npm_config_registry = fixture;
  environment.npm_config_userconfig = path.join(directory, 'test.npmrc');
  await writeFile(environment.npm_config_userconfig, 'registry=' + fixture + '\nauto-install-peers=false\n@deepseek-ai:registry=https://registry.npmjs.org/\n');
}
const profile = 'package-check';
const redact = value => value.replace(/token=[^\s]+/g, 'token=[REDACTED]').slice(-12000);

async function run(args, executable = [cli], extra = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [...executable, ...args], { cwd: root, env: { ...environment, ...extra }, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    const capture = bytes => { output = (output + bytes).slice(-65536); };
    child.stdout.on('data', capture);
    child.stderr.on('data', capture);
    const timeout = setTimeout(() => child.kill('SIGTERM'), 120000);
    child.once('error', error => { clearTimeout(timeout); reject(error); });
    child.once('close', code => {
      clearTimeout(timeout);
      if (code === 0) resolve();
      else reject(new Error(`DSH package operation failed (${code}): ${redact(output)}`));
    });
  });
}

await run(['--profile', profile, '--from-default-profile', 'web', '--dump-config']);
await run(['plugin', '--profile', profile, 'add', source, '--ignore-scripts', ...(fixture ? ['--registry=' + fixture] : [])]);
const profileDirectory = path.join(environment.DSH_HOME, 'profiles', profile);
const installedDirectory = path.join(profileDirectory, 'node_modules', manifest.name);
const installed = JSON.parse(await readFile(path.join(installedDirectory, 'package.json'), 'utf8'));
assert.equal(installed.name, manifest.name);
assert.equal(installed.version, expected);
assert.ok(semver.satisfies(runtime.version, installed.engines.dsh, { includePrerelease: true }));
if (registry) {
  const profileManifest = JSON.parse(await readFile(path.join(profileDirectory, 'package.json'), 'utf8'));
  assert.ok(semver.satisfies(expected, profileManifest.dependencies[manifest.name], { includePrerelease: true }));
}
// Standalone verification also needs the target host's Cordis, not the development dependency.
const cordis = process.env.DSH_EXPECT_VERSION || process.env.DSH_CORDIS !== undefined
  ? process.env.DSH_CORDIS
  : createRequire(await realpath(path.join(runtimeDirectory, 'package.json')))('@deepseek-ai/cordis/package.json').version;
assertCordisPeer(installed.peerDependencies?.['@deepseek-ai/cordis'], cordis);
await access(path.join(installedDirectory, installed.exports['./client']));
assert.equal(await access(path.join(profileDirectory, 'compatibility.json')).then(() => true, () => false), false);
// Keep development fixtures out of the package and resolve all plugin imports from the actual installation.
for (const name of ['src', 'cordis.patch.yml']) await symlink(path.join(installedDirectory, name), path.join(directory, name));
for (const name of ['scripts', 'config']) await symlink(path.join(root, name), path.join(directory, name));
const tests = ['auto-model.test.mjs', 'integration.test.mjs', 'first-install.test.mjs'];
await mkdir(path.join(directory, 'tests'));
for (const file of [...tests, 'decision-server.mjs', 'harness.mjs']) {
  await copyFile(path.join(root, 'tests', file), path.join(directory, 'tests', file));
}
await run(['--test', ...tests.map(file => path.join(directory, 'tests', file))], [], {
  DSH_RUNTIME_ROOT: path.resolve(runtimeDirectory, '../../..'), DSH_EXPECT_VERSION: runtime.version,
});
console.log('Verified routing and tool calls on DSH ' + runtime.version);
const documents = path.join(directory, 'documents');
await mkdir(documents, { recursive: true });
const patch = path.join(directory, 'runtime.patch.yml');
await writeFile(patch, `- id: workspace-controller\n  config:\n    documentsDirectory: ${JSON.stringify(documents)}\n`);

if (fixture) {
  const config = await readFile(patch, 'utf8');
  await writeFile(patch, config + '- id: plugin-manager\n  config:\n    registry: ' + fixture + '\n    fallbackRegistries: []\n');
}

const child = spawn(process.execPath, [cli, '--profile', profile, '--patch', patch, '--host', '127.0.0.1', '--port', '0', '--no-open'], {
  cwd: root, env: environment, stdio: ['ignore', 'pipe', 'pipe'],
});
const closed = new Promise(resolve => child.once('close', resolve));
let output = '';
try {
  const url = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`DSH startup timed out: ${redact(output)}`)), 45000);
    const capture = bytes => {
      output = (output + bytes).slice(-65536);
      const match = output.match(/http:\/\/127\.0\.0\.1:\d+\/\?token=[^\s]+/);
      if (match) { clearTimeout(timeout); resolve(match[0]); }
    };
    child.stdout.on('data', capture);
    child.stderr.on('data', capture);
    child.once('error', error => { clearTimeout(timeout); reject(error); });
    child.once('close', code => { clearTimeout(timeout); reject(new Error(`DSH exited (${code}): ${redact(output)}`)); });
  });
  const authentication = await fetch(url, { redirect: 'manual' });
  assert.equal(authentication.status, 303);
  const cookie = authentication.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie);
  const origin = new URL(url).origin;
  const index = await fetch(origin, { headers: { cookie } });
  assert.equal(index.status, 200);
  assert.match(await index.text(), /dsh-decision-router/);
  for (const route of ['state', 'models']) {
    const target = origin + '/dsh-auto-router/api/' + route;
    assert.equal((await fetch(target)).status, 401);
    const response = await fetch(target, { headers: { cookie } });
    assert.equal(response.status, 200);
    const data = await response.json();
    const settings = route === 'state' ? data.modelSettings : data;
    assert.equal(settings.mode, 'off');
    assert.equal(settings.sidebarEnabled, true);
    assert.deepEqual(settings.candidates, []);
    assert.ok(!JSON.stringify(data).includes('"apiKey"'));
  }
  if (process.env.DSH_CHECK_BROWSER === '1') {
    const { checkBrowser } = await import('./browser-check.mjs');
    await checkBrowser(origin, cookie, { registry, version: expected });
    if (process.env.DSH_FIXTURE_TARGET) {
      const active = JSON.parse(await readFile(path.join(installedDirectory, 'package.json'), 'utf8'));
      assert.equal(active.version, process.env.DSH_FIXTURE_TARGET);
      console.log('Verified installed version ' + active.version);
    }
  }
  console.log(JSON.stringify({ runtime: runtime.version, package: installed.version, registry, installed: true, exemption: false, clientDiscovered: true, authenticatedRoutes: 2 }));
} finally {
  child.kill('SIGTERM');
  const timeout = setTimeout(() => child.kill('SIGKILL'), 5000);
  await closed;
  clearTimeout(timeout);
}
