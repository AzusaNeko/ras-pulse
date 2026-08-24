## 背景

`MercariClient.search` 直接调用 Node.js 全局 `fetch`。在桌面应用中，该请求不会自动使用 macOS 或 Windows 的系统 HTTP/HTTPS 代理。当用户通过 Clash 等工具的“系统代理”模式访问 Mercari 时，浏览器请求可以成功，而 Electron 主进程直连请求会在八秒后被 `AbortController` 终止。

Electron `net.fetch` 使用 Chromium 网络栈，能自动管理系统代理、PAC、HTTPS 隧道和代理认证。该 API 只能在 Electron 应用就绪后使用，与当前在 `app.whenReady()` 中创建 `MercariClient` 的生命周期一致。

## 目标与非目标

### 目标

- macOS 和 Windows 桌面应用的 Mercari 请求自动继承系统代理。
- 保持 `MercariClient` 可在无 Electron 的 Vitest 和 Node.js 冒烟脚本中运行。
- 保持现有搜索请求、DPoP 签名、超时取消和响应解析行为。
- 对请求超时返回稳定、可操作的中文提示。

### 非目标

- 不在应用界面中增加手动代理地址、用户名或密码配置。
- 不绕过 Mercari 的访问控制、验证码或限流。
- 不改变轮询间隔、指数退避或商品去重策略。
- 不保证仅存在于浏览器扩展内的代理被桌面应用使用。

## 设计决策

### 决策一：桌面运行时注入 `net.fetch`

`MercariClient` 接收一个符合 Fetch 形状的请求函数，默认值仍为 `globalThis.fetch`。Electron 主进程在 `app.whenReady()` 中创建客户端时显式注入 `net.fetch`。

选择该方案的原因：

- 桌面请求使用 Chromium 网络栈，自动获得系统代理能力。
- `MercariClient` 不直接导入 `electron`，避免命令行脚本和 Vitest 需要 Electron 运行时。
- 可以在单元测试中注入可控请求函数，验证请求参数和异常路径。

备选方案：

- 在进程启动时设置 `HTTP_PROXY`、`HTTPS_PROXY` 和 `NODE_USE_ENV_PROXY`。该方案需要应用自行解析不同操作系统的代理设置，且对 PAC 和代理认证支持不完整，不采用。
- 在 `MercariClient` 内直接导入 `electron.net`。该方案会将领域客户端绑定到 Electron，破坏现有 Node.js 冒烟脚本，不采用。

### 决策二：使用可配置超时构造可快速验证的反馈环

`MercariClient` 构造函数接收超时毫秒数，生产默认值保持八秒。测试使用极短超时值，让回归用例在毫秒级稳定复现。

当请求失败且 `AbortController.signal.aborted` 为真时，统一抛出“Mercari 请求超时，请检查网络或系统代理”。其他 HTTP 或网络错误保留原始语义，避免将认证、限流或服务端错误误判为代理问题。

### 决策三：不强制覆盖用户代理配置

应用不调用 `session.setProxy` 写入固定代理，而是使用默认 Session 的系统代理解析。这样能保留用户的直连、系统代理、PAC 和 VPN/TUN 选择，并避免应用持久化敏感代理凭据。

## 风险与权衡

- [Electron `net.fetch` 只能在应用就绪后使用] → 保持在 `app.whenReady()` 内构造 `MercariClient`，并通过构建验证生命周期引用。
- [代理策略错误可导致 Mercari 限流或认证失败] → 保留现有 HTTP 状态码和部分响应正文，不将 `401`、`403` 或 `429` 包装为超时。
- [系统代理可在应用运行期间变化] → Chromium 网络栈负责系统代理管理；本次不额外缓存代理地址。
- [Node.js 冒烟脚本仍不会自动使用系统代理] → 该脚本是开发诊断工具，可通过环境变量显式配置；产品验收以 Electron 桌面运行时为准。

## 迁移与回滚

1. 先增加可注入请求实现和超时回归测试。
2. 在 Electron 主进程注入 `net.fetch`。
3. 执行单元测试、类型检查、生产构建和系统代理真实冒烟验证。
4. 如出现 Electron 网络栈兼容性问题，回滚主进程注入点即可恢复 Node.js 全局 `fetch`，不涉及数据迁移。

## 开放问题

无。
