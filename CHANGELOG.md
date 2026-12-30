# 更新记录

## 0.3.3

- 修复 [#4](https://github.com/xinyang20/dsh-decision-router/issues/4) 中的兼容性误报。DSH `0.4.1-alpha.1` 使用 Cordis `4.3.1-alpha.1`，现在会继续验证插件启动、路由和设置。
- 宿主检查会报告实际的 Cordis 版本和插件依赖范围，缺少版本信息或超出范围时仍会失败。插件的依赖声明、自动选模逻辑和更新策略保持不变。

## 0.3.2

- 首次发布到 npm。在 DSH「插件 → 添加插件」输入 `dsh-decision-router`，后续更新由 DSH 插件详情页处理。
- 「设置 → 自动选模」显示安装来源及更新方式。GitHub 或本地安装的用户如需注册表更新，请先记录原来源和设置，再在同一配置中移除旧来源并添加同名 npm 包。
- 保留 DSH 历史兼容区间，取消最后一段的版本上限，加入 Cordis 4.3 支持。定时测试直接验证 npm 正式包。
- 安装包只包含运行文件、清单和说明。本地决策服务仍需按 [README](https://github.com/xinyang20/dsh-decision-router#readme) 单独准备。
