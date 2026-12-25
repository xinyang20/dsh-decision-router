import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import test from 'node:test';

const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
// Use the same compatibility gate as the installed DSH, including prerelease handling.
const require = createRequire(import.meta.resolve('@deepseek-ai/dsh/package.json'));
const { evaluatePluginCompatibility, getDshRuntimeVersion } = await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-app-boot')).href);

test('the release manifest passes the installed DSH compatibility gate without exemptions', () => {
  assert.equal(getDshRuntimeVersion(), manifest.devDependencies['@deepseek-ai/dsh']);
  assert.equal(evaluatePluginCompatibility(manifest), undefined);
});

for (const runtimeVersion of ['0.2.3-alpha.2', '0.2.3-alpha.4', '0.2.4-alpha.1', '0.3.0-rc.1', '0.3.0', '0.3.1-alpha.1', '0.4.0-alpha.1', '0.4.0', '0.4.1']) {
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

test('the next minor prerelease stays blocked and DSH peer ranges match the engine', () => {
  const upper = manifest.engines.dsh.split(' ').at(-1).slice(1);
  assert.match(upper, /^\d+\.\d+\.0-0$/);
  for (const version of [upper, upper.replace(/-0$/, '-alpha.1'), upper.replace(/-0$/, '')]) {
    assert.ok(evaluatePluginCompatibility(manifest, {}, version));
  }
  for (const name of ['@deepseek-ai/dsh', '@deepseek-ai/dsh-llm']) {
    assert.equal(manifest.peerDependencies[name], manifest.engines.dsh);
  }
});
