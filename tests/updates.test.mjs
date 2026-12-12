import assert from 'node:assert/strict';
import test from 'node:test';
import { createUpdater, installSource, releaseVersions } from '../src/client/updates.js';
import { listBundles } from '../src/client/compatibility.js';
import { proposeRange, supports, targetVersions } from '../scripts/compatibility.mjs';

function release(version) {
  return { tag_name: 'v' + version, assets: [{ name: 'dsh-decision-router-' + version + '.tgz', state: 'uploaded' }] };
}

test('discover newest releases in supported minor lines and only the next new line', () => {
  const range = '>=0.2.3-alpha.2 <0.3.0-0 || >=0.3.0-rc.1 <0.4.0-0';
  assert.deepEqual(targetVersions(['0.2.3-alpha.2', '0.2.3-alpha.10', '0.3.0-rc.1', '0.4.0-alpha.1', '0.5.0', '0.1.0'], range),
    ['0.2.3-alpha.10', '0.3.0-rc.1', '0.4.0-alpha.1']);
  const manifest = { engines: { dsh: range }, peerDependencies: { '@deepseek-ai/dsh-llm': range } };
  assert.throws(() => proposeRange(manifest, '0.3.0-alpha.1'));
  assert.equal(proposeRange(manifest, '0.4.0-alpha.1'), true);
  assert.equal(proposeRange(manifest, '0.4.0-alpha.2'), false);
  assert.equal(supports(manifest.engines.dsh, '0.5.0-alpha.1'), false);
  assert.equal(manifest.peerDependencies['@deepseek-ai/dsh-llm'], manifest.engines.dsh);
});

test('only stable tagged releases with their own uploaded package are offered', () => {
  assert.deepEqual(releaseVersions([release('0.4.2'), release('0.4.10'), release('0.4.2'), release('0.4.3-rc.1'),
    { ...release('0.4.4'), draft: true }, { ...release('0.4.5'), prerelease: true }, { ...release('0.4.6'), assets: [] }]), ['0.4.10', '0.4.2']);
  assert.throws(() => installSource('0.4.0#other'));
  const source = installSource('0.4.0');
  assert.equal(source, 'github:xinyang20/dsh-decision-router#v0.4.0');
  assert.match(installSource('0.4.0', source), /releases\/download\/v0.4.0\/dsh-decision-router-0.4.0.tgz$/);
});

test('listBundles supports legacy remote arity and propagates other failures', async () => {
  assert.equal(await listBundles({ listBundles(...args) {
    if (args.length) throw new Error('client api: pluginManager/listBundles expected 0 argument(s), got 1');
    return 'ok';
  } }), 'ok');
  await assert.rejects(listBundles({ listBundles() { throw new Error('denied'); } }), /denied/);
});

test('installation is single-flight and the reported version is cross-checked against the profile', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json([release('0.4.1'), release('0.4.0')]));
  const updater = createUpdater('0.4.0');
  await updater.check();
  const bundle = { name: 'dsh-decision-router', installed: true, enabled: true, version: '0.4.0' };
  let calls = 0;
  updater.connect({
    listBundles: async () => ({ ok: true, value: [bundle] }),
    async installBundle(spec, options) {
      calls++;
      assert.equal(spec, 'github:xinyang20/dsh-decision-router#v0.4.1');
      assert.deepEqual(options.expected, { name: bundle.name, version: '0.4.1' });
      return { ok: true, value: { application: 'restart-required' } };
    },
  });
  await Promise.all([updater.install(), updater.install()]);
  assert.equal(calls, 1);
  assert.match(updater.getSnapshot().error, /核对/);
  bundle.version = '0.4.1';
  await updater.install();
  assert.match(updater.getSnapshot().message, /重启/);
});

test('an incompatible installation reports refusal and allows a different selection', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json([release('0.4.0'), release('0.3.4')]));
  const updater = createUpdater('0.4.0');
  await updater.check();
  updater.connect({
    listBundles: async () => ({ ok: true, value: [{ name: 'dsh-decision-router', installed: true, enabled: true }] }),
    installBundle: async () => ({ ok: true, value: { application: 'failed', error: { code: 'incompatible-version' } } }),
  });
  updater.select('0.3.4');
  await updater.install();
  assert.match(updater.getSnapshot().error, /不兼容/);
  updater.select('0.4.0');
  assert.equal(updater.getSnapshot().selected, '0.4.0');
});

test('an interrupted installation is reconciled once and never resubmitted', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json([release('0.3.0')]));
  for (const changed of [true, false]) {
    const updater = createUpdater('0.2.0');
    await updater.check();
    await updater.install();
    assert.match(updater.getSnapshot().error, /权限/);
    let attempts = 0;
    let reads = 0;
    updater.connect({
      async listBundles() {
        reads++;
        const version = changed && attempts ? '0.3.0' : '0.2.0';
        return { ok: true, value: [{ name: 'dsh-decision-router', installed: true, enabled: true, version }] };
      },
      async installBundle() {
        attempts++;
        throw new Error('disconnected');
      },
    });
    await updater.install();
    await updater.install();
    assert.equal(attempts, 1);
    assert.equal(reads, 2);
    assert.equal(updater.getSnapshot().pending, true);
    if (changed) assert.match(updater.getSnapshot().message, /已确认安装/);
    else assert.match(updater.getSnapshot().error, /尚未确认/);
  }
});
