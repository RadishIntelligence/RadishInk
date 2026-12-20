# RadishInk 协作约定

本文件为 RadishInk（萝卜墨笺）提供启动级长期约束。本文件与 [RadishIntelligence/.github `agent-policy/v1`](https://github.com/RadishIntelligence/.github/tree/main/agent-policy/v1) 对齐，且**单仓完全自包含**（单仓会话启动时无需跨仓读取外部文件）；专题规则、当前阶段与历史证据分别由 `docs/` 承载，不堆进入口文件。

## 称呼、语言与基本原则

- 对话开场或结束总结称呼项目所有者为 `萝卜SAMA`。
- 默认使用中文讨论、说明、记录和编写文档，代码标识、命令、路径、配置键、协议字段与外部产品名保留原文。
- `docs/` 是正式文档真相源；阶段、优先级、停止线与下一步以[当前状态](docs/status/current.md)为准，按任务路由按需读取。
- 证据严格分层：**浏览器预览、自动测试与真实公众号粘贴是不同证据，不能互相替代**；工具返回成功不自动证明粘贴流程成立。
- 代码、配置、检查结果与文档不一致时，先定位根因再同步正确来源，绝不通过删断言、吞退出码、跳过 job 或放宽阈值制造通过。

## 任务文档路由

| 任务                     | 入口                                                                                                        |
| ------------------------ | ----------------------------------------------------------------------------------------------------------- |
| 阶段、待办和停止线       | [当前状态](docs/status/current.md)                                                                          |
| 产品范围、模块职责       | [产品范围](docs/product-scope.md)                                                                           |
| 环境、启动、验证         | [本地开发](docs/development/local-development.md)、[验证基线](docs/development/validation.md)               |
| 授权、交接、文档分层     | [协作细则](docs/governance/agent-collaboration.md)                                                          |
| 分支、PR、GitHub 设置    | [治理规则](docs/governance/repository-governance.md)、[ADR 0001](docs/adr/0001-branch-and-pr-governance.md) |
| Git tag、Docker 镜像标签 | [版本与镜像规则](docs/governance/versioning.md)                                                             |
| 上游更新和许可来源       | [上游维护](docs/governance/upstream.md)                                                                     |
| Vercel 与发布恢复        | [部署说明](docs/deployment/vercel.md)                                                                       |

## 协作与推进规则

- **开工核对工作区**：修改前先查 `git status`、当前分支、暂存区与未跟踪文件，保护脏工作区，不覆盖无关改动。
- **生命周期只读降级**：若[当前状态](docs/status/current.md)标注 `PAUSED`、`FROZEN` 或 `MAINTENANCE`，默认锁定只读；无故障、安全问题或明确恢复指令不启动新开发。
- **两级方案确认**：需求明确且不触及架构、契约、安全、依赖、许可或存储迁移边界时直接实施。
- **高风险先查后问**：遇到只读请求、实质歧义或高风险边界时，先完成独立只读查证，再一次性集中列出方案与待确认项。
- **子代理策略**：允许自主使用只读调研或审阅子代理；并发写入须先明确文件分工，由单一整合者收口共享状态与验证。
- **原子流与防噪音**：支持一次授权“精确提交 → 推 dev → PR → 合入 main → 快进回流 dev”原子流；默认不把 push、PR 或部署作为下一步建议或反复追问。

## 操作与授权边界

### 可直接执行

- 已授权任务范围内的本仓库文件读写与定向文档同步。
- 只读 Git 检查与工作区状态核对。
- 沿用 `mise.toml` 与根 `package.json` 工具链的构建、测试、Lint 与仓库治理检查。

### 须事前说明并取得当次授权

- 以下操作执行前须说明目标、命令与影响并取得当次授权，历史记录或前一步通过不延续授权。
- 安装或更新工具与依赖、调整外部资产或修改全局/系统配置。
- 启动后台开发或预览服务；交付前须停止清理自启进程（用户要求保留除外）。
- 本地提交（未要求时）、推送远端、创建或合并 PR、打 tag 或创建 Release。
- 执行部署（含合入 `main` 触发的 Vercel 自动部署）或变更远端仓库设置。

### 默认不执行 / 严禁

- 严禁以改品牌、升级或测试便利为由清空用户本地草稿、配置或浏览器存储。
- 严禁在前端环境变量中承载服务端秘密，禁止将凭据、个人数据、真实文章或本地 IDE 状态入库。
- 严禁删除或篡改上游版权与许可声明，不跨工作区写入兄弟仓库。
- 严禁对共享历史执行 `rebase`、`reset`、`force push` 或其他破坏性 Git 操作。
- 严禁吞异常、伪造成功、手改可再生输出，或在提交中附加 AI 署名。

## 本项目长期边界与领域红线

- **WeMD 上游许可边界**：本产品基于 WeMD 演进，必须保留上游历史、版权与许可来源（根 `LICENSE`、`LICENSES/WeMD-MIT.txt` 及 Web 分发声明），不全仓机械格式化上游代码。
- **核心渲染链路**：核心为 React / TypeScript Web 与 `packages/core`；Markdown 渲染、HTML/CSS 内联、公众号复制、主题、数学公式与 Mermaid 改动须按影响补回归。
- **存储迁移保护**：本地草稿及配置的 schema、存储键与域名变化必须说明迁移与备份方案。
- **外部请求透明**：外部服务、统计、AI 与上传请求须有明确用途且用户可知。
- **显式错误处理**：外部输入、存储、复制、网络与权限错误须显式处理，保持可区分、可定位。
- **代码与文本规范**：新增手写源码建议 ≤ 1000 行、上限 1500 行；文本使用 UTF-8 无 BOM、LF 与末尾换行。
- **架构图同步**：模块归属、上下游或阶段变化时，同批同步[架构与进度图](docs/architecture/architecture-map.html)。

## Git、验证与高频命令

- `dev` 是日常集成分支，串行任务直接在 `dev` 推进，不自动建临时分支或 worktree；隔离或并行场景统一使用 `agent/<topic>`。
- `main` 是稳定主线且关联 Vercel 生产自动部署，合入 `main` 前必须核对自动部署副作用。
- `main` 仅通过 PR 合入（允许 merge / rebase，禁用 squash），合入后须快进回流 `dev`；未要求提交时只交付本地差异与验证结果。
- 提交遵循 Conventional Commits 并使用当前用户身份，不附加 AI 署名；新 tag 遵循 `vYY.M.RELEASE-(dev|test|release)`。

```bash
pnpm check:repo       # 仓库治理、许可、链接、工作流与入口检查
pnpm test:governance  # 治理检查器与发布脚本单元测试
pnpm validate:web     # 完整 Web 基线（治理 + 单元测试 + lint + test + build）
pnpm validate:server  # 服务端 lint 与测试基线
```

## 入口文件维护

- 仅跨任务、跨阶段、启动即生效且无法仅靠专题路由承载的规则可写入本文件，专题规则与阶段状态归 `docs/`。
- `AGENTS.md` 为唯一编辑源，`CLAUDE.md` 保持精确 3 行 `@AGENTS.md` 指针模板。
- 根入口硬上限为 `300` 行 / `20 KB`（`20480` 字节），由 `scripts/check-repo.mjs` 自动检查。
- 修改本文件后须运行 `pnpm check:repo` 与 `pnpm test:governance` 校验模板、链接与篇幅预算。
