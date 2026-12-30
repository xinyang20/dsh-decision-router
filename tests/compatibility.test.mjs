import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { assertCordisPeer } from '../scripts/compatibility.mjs';

const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
// Use the same compatibility gate as the installed DSH, including prerelease handling.
const require = createRequire(import.meta.resolve('@deepseek-ai/dsh/package.json'));
const { evaluatePluginCompatibility, getDshRuntimeVersion } = await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-app-boot')).href);

test('the release manifest passes the installed DSH compatibility gate without exemptions', () => {
  assert.equal(getDshRuntimeVersion(), manifest.devDependencies['@deepseek-ai/dsh']);
  assert.equal(evaluatePluginCompatibility(manifest), undefined);
});

for (const runtimeVersion of ['0.2.3-alpha.2', '0.2.3-alpha.4', '0.2.4-alpha.1', '0.3.0-rc.1', '0.3.0', '0.3.1-alpha.1', '0.4.0-alpha.1', '0.4.0', '0.4.1', '0.5.0-alpha.1', '0.5.0', '1.0.0']) {
  test(`the declared support range admits ${runtimeVersion} through both engines and peers`, () => {
    assert.equal(evaluatePluginCompatibility(manifest, {}, runtimeVersion), undefined);
    const peerManifest = { ...manifest, engines: { node: manifest.engines.node } };
    assert.equal(evaluatePluginCompatibility(peerManifest, {}, runtimeVersion), undefined);
  });
}

for (const runtimeVersion of ['0.2.0-rc.2', '0.2.1-rc.1', '0.2.2', '0.2.3-alpha.1', '0.3.0-alpha.1', '0.4.0-alpha.0']) {
  test(`the declared support range rejects ${runtimeVersion} without exemptions`, () => {
    const issue = evaluatePluginCompatibility(manifest, {}, runtimeVersion);
    assert.ok(issue);
    assert.equal(issue.exempted, false);
    const peerManifest = { ...manifest, engines: { node: manifest.engines.node } };
    assert.ok(evaluatePluginCompatibility(peerManifest, {}, runtimeVersion));
  });
}

test('DSH peer ranges match the open-ended engine', () => {
  assert.ok(manifest.engines.dsh.endsWith('>=0.4.0-alpha.1'));
  for (const name of ['@deepseek-ai/dsh', '@deepseek-ai/dsh-llm']) {
    assert.equal(manifest.peerDependencies[name], manifest.engines.dsh);
  }
});

const cordisRange = manifest.peerDependencies['@deepseek-ai/cordis'];
for (const version of ['4.2.0-alpha.1', '4.3.0', '4.3.1-alpha.1', '4.3.1-beta.1', '4.3.1-rc.1', '4.3.1']) {
  test(`host checks accept supported Cordis ${version}`, () => assertCordisPeer(cordisRange, version));
}

for (const version of ['4.2.0-alpha.0', '4.3.0-alpha.1', '4.4.0-alpha.1', '4.4.0', 'invalid', undefined]) {
  test(`host checks reject unsupported or missing Cordis ${version}`, () => {
    assert.throws(() => assertCordisPeer(cordisRange, version), {
      message: `Cordis peer mismatch: host=${version || 'missing'}, peer=${cordisRange}`,
    });
  });
}

test('Cordis checks reject absent and invalid plugin peer ranges', () => {
  for (const range of [undefined, '', '  ', 'invalid']) {
    assert.throws(() => assertCordisPeer(range, '4.3.1-alpha.1'), /Cordis peer mismatch: host=4.3.1-alpha.1, peer=(missing|invalid)$/);
  }
});
