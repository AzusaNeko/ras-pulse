# system-proxy-networking Specification

## Purpose
本规格定义 Mercari Pulse 桌面运行时的系统代理继承、网络客户端可测试性以及超时错误语义，确保 macOS 和 Windows 用户在系统代理、PAC、VPN/TUN 或直连环境下获得一致的 Mercari 查询行为。
## Requirements
### Requirement: 桌面请求继承系统代理

系统 MUST 在 Electron 桌面运行时使用 Chromium 网络栈发送 Mercari 搜索请求，使请求继承当前操作系统的直连、HTTP/HTTPS 代理或 PAC 配置。

#### Scenario: macOS 系统代理下查询商品

- **WHEN** macOS 用户已配置可访问 Mercari 的系统 HTTP/HTTPS 代理，并启动一个监控任务
- **THEN** 系统通过 Electron 默认 Session 解析的代理发送 Mercari 请求
- **AND** 成功响应按现有商品解析和基线逻辑处理

#### Scenario: Windows 系统代理下查询商品

- **WHEN** Windows 用户已配置可访问 Mercari 的系统代理或 PAC，并启动一个监控任务
- **THEN** 系统通过 Electron 默认 Session 解析的代理发送 Mercari 请求
- **AND** 用户无需手动设置 `HTTP_PROXY` 或 `HTTPS_PROXY`

#### Scenario: VPN 或直连网络下查询商品

- **WHEN** 操作系统使用 VPN/TUN 或系统代理解析为 `DIRECT`
- **THEN** 系统仍通过 Electron Chromium 网络栈发送请求
- **AND** 不强制写入或持久化自定义代理地址

### Requirement: 网络客户端保持可测试性

系统 MUST 允许 `MercariClient` 注入符合 Fetch 形状的请求实现，并在未注入时保持 Node.js 全局 `fetch` 作为默认实现。

#### Scenario: Electron 主进程注入 Chromium 请求实现

- **WHEN** Electron 应用就绪并创建 `MercariClient`
- **THEN** 主进程向客户端注入 `net.fetch`

#### Scenario: 单元测试注入可控请求实现

- **WHEN** 测试代码向 `MercariClient` 注入一个可控的请求函数
- **THEN** 搜索必须使用该函数而不发起真实网络请求
- **AND** 请求 URL、HTTP 方法、头部和正文仍保持现有契约

#### Scenario: Node.js 冒烟脚本使用默认请求实现

- **WHEN** 命令行脚本在无 Electron 运行时的 Node.js 进程中创建 `MercariClient`
- **THEN** 客户端使用 Node.js 全局 `fetch`
- **AND** 脚本不需要导入或启动 Electron

### Requirement: 超时错误可操作

系统 MUST 将由客户端超时主动取消的 Mercari 请求转换为稳定的中文错误信息，并 MUST NOT 将 HTTP 错误或非超时网络错误错误地标记为超时。

#### Scenario: Mercari 请求超过客户端时限

- **WHEN** Mercari 请求在配置的超时时限内未完成，且 `AbortController` 已取消请求
- **THEN** 客户端抛出“Mercari 请求超时，请检查网络或系统代理”
- **AND** 监控引擎按现有退避策略安排下一次检查

#### Scenario: Mercari 返回 HTTP 错误

- **WHEN** Mercari 在超时前返回非成功 HTTP 状态
- **THEN** 客户端保留 `Mercari API <status>` 及有限长度的响应详情
- **AND** 不将该错误改写为超时错误

#### Scenario: 请求因其他网络原因失败

- **WHEN** 请求实现抛出错误且客户端超时信号未取消
- **THEN** 客户端保留原始错误语义
