import semver from 'semver';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

export async function checkBrowser(origin, cookie, { registry, version }) {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1350, height: 920 } });
    page.setDefaultTimeout(15000);
    const github = [];
    page.on('request', request => { if (new URL(request.url()).hostname === 'api.github.com') github.push(request.url()); });
    const separator = cookie.indexOf('=');
    await page.context().addCookies([{ url: origin, name: cookie.slice(0, separator), value: cookie.slice(separator + 1) }]);
    const button = name => page.getByRole('button', { name, exact: true });
    const settings = page.getByRole('dialog', { name: '设置', exact: true });
    const openSettings = async () => {
      await button('账号菜单').click();
      await page.getByRole('menuitem', { name: '设置', exact: true }).click();
      await settings.getByRole('button', { name: '自动选模', exact: true }).click();
      await button('路由模式').waitFor();
    };
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await button('账号菜单').waitFor();
    for (const label of ['继续', '关闭']) {
      const control = page.getByRole('dialog').getByRole('button', { name: label, exact: true }).first();
      await control.waitFor({ timeout: 5000 }).catch(() => {});
      if (await control.isVisible()) await control.click();
    }
    const sidebar = page.getByRole('navigation', { name: '全局面板' }).getByRole('button', { name: '自动选模', exact: true });
    await sidebar.click();
    await page.getByRole('heading', { name: '路由记录' }).waitFor();
    assert.equal(await page.locator('.dar-updates').count(), 0);
    // Leave the panel before removing its entry so reload restores a valid conversation.
    await button('返回对话').click();
    await page.getByRole('heading', { name: '路由记录' }).waitFor({ state: 'detached' });
    await openSettings();
    await button('侧边栏入口').click();
    await page.getByRole('option', { name: '关闭', exact: true }).click();
    await sidebar.waitFor({ state: 'detached' });
    const legacy = semver.lt(version, '0.3.2-0');
    if (legacy) {
      await button('检查更新').waitFor();
    } else {
      const panel = page.locator('.dar-updates');
      await panel.getByText('当前运行 v' + version, { exact: true }).waitFor();
      await page.locator(registry ? '[data-update-source="registry"]' : '[data-update-source="manual"],[data-update-source="git"]').waitFor();
      await button('管理插件').waitFor();
      await page.setViewportSize({ width: 390, height: 844 });
      assert.ok(await panel.evaluate(node => node.scrollWidth <= node.clientWidth + 1));
      await page.setViewportSize({ width: 1350, height: 920 });
    }
    await page.reload({ waitUntil: 'load' });
    // DSH can dismiss an open dialog as it restores the selected conversation.
    await page.getByRole('treeitem', { selected: true }).first().waitFor();
    await button('发送消息').waitFor();
    // A poll from the old document may finish during reload. Query the new session directly.
    const restored = await page.request.get(origin + '/dsh-auto-router/api/state');
    assert.equal(restored.status(), 200);
    assert.equal((await restored.json()).modelSettings.sidebarEnabled, false);
    await openSettings();
    assert.equal(await button('侧边栏入口').innerText(), '关闭');
    if (legacy) {
      await page.keyboard.press('Escape');
      await settings.waitFor({ state: 'hidden' });
      if (process.env.DSH_FIXTURE_REGISTRY) {
        await button('插件').first().click();
        await page.locator('[data-plugin-package="dsh-decision-router"]').first().click();
      }
    } else {
      await button('管理插件').click();
      await page.locator('[data-plugin-detail="dsh-decision-router"]').waitFor();
      await settings.waitFor({ state: 'hidden' });
    }
    if (process.env.DSH_FIXTURE_REGISTRY) {
      const target = process.env.DSH_FIXTURE_TARGET;
      const detail = page.locator('[data-plugin-detail="dsh-decision-router"]');
      await detail.getByRole('button', { name: '升级到 ' + target }).click({ timeout: 30000 });
      await page.getByRole('dialog').getByRole('button', { name: '更新', exact: true }).click();
      await page.locator('[data-plugin-update="done"]').waitFor({ timeout: 90000 });
      await page.reload({ waitUntil: 'load' });
      await page.getByRole('treeitem', { selected: true }).first().waitFor();
      await button('发送消息').waitFor();
      await openSettings();
      await page.locator('[data-update-source="registry"]').getByText('当前运行 v' + target).waitFor();
      assert.equal(await button('侧边栏入口').innerText(), '关闭');
    }
    assert.deepEqual(github, []);
  } finally {
    await browser.close();
  }
}
