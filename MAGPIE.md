# Codex++ Magpie

本分支由 cinitdev 维护，基于 BigPizzaV3/CodexPlusPlus。2026-12-25 开始适配 Windows x64 桌面端 26.1212 的 Rspack 原生输入预测。遵循 AGPL-3.0-only。每个发行版的说明链接到相应提交，构建脚本位于 .github/workflows/magpie-windows.yml。

## 使用

1. 按当前生效的 `model_provider` 选择供应商，启用 profile 时沿用 Codex 的优先级。仅 `openai` 按名称排除，保留官方预测。其他 ID 必须有对应的 `[model_providers.<ID>]`。未指定 ID、同名配置缺失或配置无效时不启用增强预测，也不会选用其他条目。
2. 从[本分支 Releases](https://github.com/cinitdev/CodexPlusPlus/releases/latest) 下载 x64 ZIP，解压到独立目录。保存当前工作，正常退出旧 Codex++ 与 Codex 后运行新版，避免两个管理器共用单实例锁。
3. 沿用增强总开关和“原生输入预测（实验）”。关闭供应商配置切换、供应商同步、自动接管及其他附加功能。无需启用聚合 API、Stepwise 或 Fast。通过管理器启动桌面端，确保原生“显示预测”已启用。
4. 自定义供应商应配置有效的 HTTP(S) 地址、`wire_api = "responses"` 和布尔值 `requires_openai_auth`。true 与 false 均可。账号套餐不参与选择，登录与鉴权仍由 Codex 处理。更换供应商后重启桌面端，让会话和配置一致。

## 预测范围与隐私

沿用上游 `thread/sample`，由本机 app-server 使用当前线程的上下文和供应商。Codex++ 不设置模型、不读取预测用密钥，也不另行拼接 HTTP 请求。使用 Magpie 时可在 Magpie 中管理模型路由。预测会向选中的供应商提供会话上下文并消耗额度。

同一个窗口内的 live 与 catch_up 共享一次结果。出现一个可用建议时按 Tab 接受，之后可以编辑。空结果、响应失败或新回合开始时不填入建议。不会自动发消息。此功能不变更 OpenAI 账号、权限或 ChatGPT 登录，不保证每轮都会出现预测。若原生客户端本身没有触发预测，或资源结构无法匹配，不会主动调用 Magpie。SSH 和云端遵循客户端原有行为。

当已加载的自定义线程与当前供应商 ID 不一致时跳过采样。预测功能不写入 config.toml 或 auth.json。官方客户端的登录续期与上游启动时的配置维护保持原有行为。

## 验证与更新

桌面端 26.1212 通过 Codex++ 解析本机客户端，直接调用 `sendRequest`。读取会话和采样均由桌面端管理器分配请求 ID，传入 `requestId` 会被拒绝。桌面端的 `thread/sample` 最长等待 30 秒，较慢的供应商请求可能被取消并在 Magpie 显示 499。失败结果冷却 60 秒，同一线程和回合在冷却结束后再次触发预测时会重试。超时后丢弃迟到的结果，客户端提供可释放句柄时会立即释放。切换到新版本后需重新启动桌面端，让已加载的预测脚本更新。Stepwise 和环境建议有单独的开关，无法代替原生输入预测。

排查时可在 Codex++ 日志里搜索 `renderer.native_predictions.`。重点看 `thread_read_failed`、`sample_skipped`、`sample_started`、`sample_failed` 和 `sample_completed`。`suggested: false` 表示模型没有提供建议。这些诊断不记录对话、预测文本或密钥。

- 用 Node 24 执行 `node --test assets/inject/native-predictions.test.cjs`。可运行 `node scripts/magpie-assets.cjs "完整的 webview.asar 路径"` 在本地离线检查桌面资源兼容性，不需要上传资源。
- 在本分支使用“检查更新”。自动检查与自动下载沿用已有偏好。仅信任本 fork 发布的包和校验值。
- GitHub Actions 每天按 UTC 01:17、13:17 检查上游 main。手动运行 Magpie Windows 时勾选 Merge upstream first 可立即同步。没有新提交时定时任务跳过构建。
- 同步只自动处理可重新生成的注入脚本、共享展示代码和清单行数。双方修改清单结构且不一致、出现业务代码冲突、预测改动缺失或更新地址变化时停止。保留 fork 工作流。
- 候选合并提交通过 Git bundle 交给 Windows 托管机测试和编译。只有验证通过、安装包校验无误且远端 main 仍在起点时，才普通推送该提交并发布 3.0.运行序号。失败后可重新运行整个工作流，不强推。
