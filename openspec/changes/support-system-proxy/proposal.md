## Why

桌面应用当前使用 Node.js 全局 `fetch` 请求 Mercari。该请求不会自动继承 macOS 或 Windows 的系统 HTTP/HTTPS 代理，导致浏览器可访问 Mercari 时，监控任务仍可能超时并显示含义不清的 `This operation was aborted`。

## What Changes

- 桌面主进程的 Mercari 请求改用 Electron Chromium 网络栈，自动使用操作系统代理、PAC 和代理认证能力。
- `MercariClient` 通过可注入的请求实现与 Electron 解耦，保持单元测试和命令行冒烟脚本可运行。
- 将请求超时翻译为可操作的中文错误，明确提示检查网络或系统代理。
- 增加代理网络实现注入与超时错误的回归测试。

## Capabilities

### New Capabilities

- `system-proxy-networking`: 规定桌面运行时的 Mercari 请求必须继承操作系统代理，并在超时时返回可操作的错误信息。

### Modified Capabilities

无。

## Impact

- 受影响代码：`src/main/index.ts`、`src/main/mercari-client.ts` 及其测试。
- 运行时网络：桌面应用从 Node.js HTTP 栈切换为 Electron Chromium 网络栈。
- 外部接口：Mercari 请求格式、DPoP 签名和搜索结果格式不变。
- 依赖：不新增第三方依赖，复用现有 Electron `net.fetch`。
