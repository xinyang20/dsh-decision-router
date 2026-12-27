// Cordis resolves optional services when their providers become available.
export function connectPluginManager(ctx, updater) {
  ctx.inject(['remote', 'remote.pluginManager'], scope => updater.connect(scope.remote.pluginManager));
  ctx.inject(['pluginNavigation'], scope => updater.navigateWith(scope.pluginNavigation));
}

// Remote stubs enforce exact arity even when the newer TypeScript argument is optional.
export async function listBundles(manager) {
  try {
    return await manager.listBundles({});
  } catch (error) {
    if (!/listBundles expected 0 argument/.test(error.message)) throw error;
    return manager.listBundles();
  }
}
