# 更新记录

## 0.3.2

- 首次发布到 npm。在 DSH「插件 → 添加插件」输入 `dsh-decision-router`，后续更新由 DSH 插件详情页处理。
- 「设置 → 自动选模」显示安装来源及更新方式。GitHub 或本地安装的用户如需注册表更新，请先记录原来源和设置，再在同一配置中移除旧来源并添加同名 npm 包。
- 保留 DSH 历史兼容区间，取消最后一段的版本上限，加入 Cordis 4.3 支持。定时测试直接验证 npm 正式包。
- 安装包只包含运行文件、清单和说明。本地决策服务仍需按 [README](https://github.com/xinyang20/dsh-decision-router#readme) 单独准备。
