# Codex++ Magpie

本分支由 cinitdev 维护，基于 BigPizzaV3/CodexPlusPlus。2026-12-25 开始适配 Windows x64 桌面端 26.1212 的 Rspack 原生输入预测。遵循 AGPL-3.0-only。每个发行版的说明链接到相应提交，构建脚本位于 .github/workflows/magpie-windows.yml。

## 使用

1. 在本机运行 Magpie，确保它已经在 Codex 的 model_providers.magpie 中登记了本机 Responses 地址和本地令牌。仅支持 HTTP 回环地址 127.0.0.1 或 localhost 的 3425 端口及 /v1 路径。不要在仓库或 GitHub Secrets 填入个人配置。
2. 从[本分支 Releases](https://github.com/cinitdev/CodexPlusPlus/releases/latest) 下载 x64 ZIP，解压到独立目录。保存当前工作，正常退出旧 Codex++ 与 Codex 后运行新版，避免两个管理器共用单实例锁。
3. 沿用增强总开关和“原生输入预测（实验）”。关闭供应商配置切换、供应商同步、自动接管及其他附加功能。无需启用聚合 API、Stepwise 或 Fast。通过管理器启动桌面端，确保原生“显示预测”已启用。
4. 默认预测模型为 auto/gpt-6.3-astra。可在启动管理器前设置进程环境变量 CODEX_PLUS_MAGPIE_MODEL，值取自本机 Magpie 的模型列表。不要改变主会话模型。重新启动管理器后生效。

## 预测范围与隐私

本机对话的原生预测调用触发后，最多取最近四个已结束回合的用户文本和最后回复。每轮分别限 1100 和 2200 个 UTF-16 码元。不会采集工具输出、附件或未发送草稿。正文中已有的敏感信息可能一起发送给用户选择的 Magpie 上游，会产生模型用量。敏感项目可关闭该开关。

同一个窗口内的 live 与 catch_up 共享一次结果。出现一个可用建议时按 Tab 接受，之后可以编辑。空结果、响应失败或新回合开始时不填入建议。不会自动发消息。此功能不变更 OpenAI 账号、权限或 ChatGPT 登录，不保证每轮都会出现预测。若原生客户端本身没有触发预测，或资源结构无法匹配，不会主动调用 Magpie。SSH 和云端遵循客户端原有行为。

预测请求固定发往本机 127.0.0.1:3425/v1/responses。Rust 端只读取 magpie 条目中的 experimental_bearer_token，不使用 auth.json、主会话令牌或浏览器配置，不允许代理与重定向。此分支不会阻止官方客户端自身的登录续期、MCP 或配置更新。

## 验证与更新

- 用 Node 24 执行 `node --test assets/inject/magpie.test.cjs`。可运行 `node scripts/magpie-assets.cjs "完整的 webview.asar 路径"` 在本地离线检查桌面资源兼容性，不需要上传资源。
- 仅在允许访问本机网关的情况下运行 `codex-plus-plus.exe --magpie-smoke-test`。该命令只向 Magpie 发送内置的虚构任务并验证结果，可能产生少量用量。它不启动桌面窗口，退出码 0 表示预测包含下一项任务编号。
- 在本分支使用“检查更新”。自动检查与自动下载沿用已有偏好。仅信任本 fork 发布的包和校验值。
- GitHub Actions 每天按 UTC 01:17、13:17 尝试合并上游 main，遇到冲突停止，不强推。保留 fork 的工作流文件。main 推送或手动运行也可构建。托管机使用 3.0.运行序号 生成独立版本。只有 Windows 构建及测试都通过才发布最新版，源码中的上游版本号保持原样。
