import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

export async function checkBrowser(origin, cookie) {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1350, height: 920 } });
    page.setDefaultTimeout(15000);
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
      await control.waitFor({ timeout: 1800 }).catch(() => {});
      if (await control.isVisible()) await control.click();
    }
    const sidebar = page.getByRole('navigation', { name: '全局面板' }).getByRole('button', { name: '自动选模', exact: true });
    await sidebar.click();
    await page.getByRole('heading', { name: '路由记录' }).waitFor();
    assert.equal(await button('检查更新').count(), 0);
    // Leave the panel before removing its entry so reload restores a valid conversation.
    await button('返回对话').click();
    await page.getByRole('heading', { name: '路由记录' }).waitFor({ state: 'detached' });
    await openSettings();
    await button('侧边栏入口').click();
    await page.getByRole('option', { name: '关闭', exact: true }).click();
    await sidebar.waitFor({ state: 'detached' });
    const target = process.env.DSH_INSTALL_RELEASE;
    const releases = 'https://api.github.com/repos/xinyang20/dsh-decision-router/releases**';
    if (!target) {
      await page.route(releases, route => route.fulfill({ status: 503, body: '' }), { times: 1 });
      await button('检查更新').click();
      await settings.getByText(/无法读取 GitHub/).waitFor();
      await page.route(releases, route => route.fulfill({
        json: [{ tag_name: 'v9.9.9', assets: [{ name: 'dsh-decision-router-9.9.9.tgz', state: 'uploaded' }] }],
      }));
    }
    await button('检查更新').click();
    await button('选择插件版本').waitFor({ timeout: 20000 });
    if (target) {
      await button('选择插件版本').click();
      await page.getByRole('option').filter({ hasText: 'v' + target }).click();
      await settings.getByRole('button', { name: /^(安装所选版本|重新安装)$/ }).click();
      await page.locator('.dar-updates progress').waitFor({ state: 'detached', timeout: 150000 });
      const error = page.locator('.dar-updates [role=alert]');
      if (await error.isVisible()) throw new Error(await error.innerText());
    } else {
      assert.equal(await button('选择插件版本').innerText(), 'v9.9.9');
      await button('安装所选版本').waitFor();
      await page.setViewportSize({ width: 390, height: 844 });
      assert.ok(await page.locator('.dar-updates').evaluate(node => node.scrollWidth <= node.clientWidth + 1));
    }
    await page.setViewportSize({ width: 1350, height: 920 });
    if (target) {
      // Hot replacement can detach Settings before the new route becomes available.
      await page.waitForFunction(async () => {
        const response = await fetch("/dsh-auto-router/api/models");
        return response.ok && (await response.json()).sidebarEnabled === false;
      }, undefined, { timeout: 30000 });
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
  } finally {
    await browser.close();
  }
}
