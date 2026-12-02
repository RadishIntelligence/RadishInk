# Vercel 与发布准备

本项目采用仓库根目录构建 Web 的方式。`vercel.json` 声明 Web 构建、分支过滤和内容去重配置。以 Vercel 的 Branch Tracking 和正式域名指向核对生产切换结果。

当前使用已有 Vercel 项目 `dabailuobo/radish-ink`。用户已绑定 `ink.radishx.com`，项目另有 `radish-ink.vercel.app`；当前验收以用户指定域名为准。2026-10-05 用户确认后，`dev` 的 `a3c45e8` 已成功部署为 Production，并接管 `ink.radishx.com`。最新公开部署见[当前状态](../status/current.md#当前产品与停止线)。 [首次部署证据](../records/2026-10-05-vercel-dev-deployment.md)

| 设置              | 值                               |
| ----------------- | -------------------------------- |
| Git 仓库          | `RadishIntelligence/RadishInk`   |
| Root Directory    | 仓库根目录                       |
| Production Branch | `main`                           |
| Framework         | Vite                             |
| Node              | 22.x，根 `package.json` 同时声明 |
| Install Command   | `pnpm install --frozen-lockfile` |
| Build Command     | `pnpm build:web`                 |
| Output Directory  | `apps/web/dist`                  |
| 环境变量          | `ENABLE_EXPERIMENTAL_COREPACK=1` |

Corepack 按 `packageManager` 选择 pnpm 9.0.2；纯 Web 安装可同时设置 `ELECTRON_SKIP_BINARY_DOWNLOAD=1`。所有依赖仍按锁文件安装。首次部署通过日志确认实际 Node / pnpm 版本。[官方构建设置](https://vercel.com/docs/builds/configure-a-build)。

项目面板的 Build / Install Command 已启用 Override 并保存为上表值，与仓库及当前部署一致；黄色配置差异警告已消除。`Overridden` 小标签仍表示使用自定义配置，详情见 [配置对齐记录](../records/2026-10-05-vercel-dev-deployment.md#后续项目配置对齐)。

2026-10-25，`v26.10.2-dev` 候选 `317d8b7` 已通过现有 dev 自动部署；公网版本、匿名资源及请求边界见 [发布结果](../records/2026-10-25-v26.10.2-dev.md#实际发布结果)。手机真机与真实公众号验收按用户要求延后，本次未调整 Vercel 项目配置。

## 部署范围核对

项目已由用户连接，以下字段用于后续部署核对；当前配置文件不是外部操作授权。

| 项目     | 待确认内容                                                                                          |
| -------- | --------------------------------------------------------------------------------------------------- |
| 归属     | 现有 `dabailuobo` 项目空间                                                                          |
| 项目     | 已有 `radish-ink`，用户明确要求只用这一个项目                                                       |
| 部署定位 | 核对 Git 分支、完整提交 SHA 和自定义域名指向                                                        |
| 访问域名 | 用户已绑定 `ink.radishx.com`，项目同时分配 `radish-ink.vercel.app`                                  |
| 自动部署 | 仅 `main` 可触发自动部署，仓库分支过滤与内容去重见下节                                              |
| 匿名访问 | 已核对 `ink.radishx.com` 的首页及内置图，可用于后续公众号验收                                       |
| 环境变量 | `ENABLE_EXPERIMENTAL_COREPACK=1`；纯 Web 使用 `ELECTRON_SKIP_BINARY_DOWNLOAD=1`，覆盖实际使用的环境 |

Vercel 的 Production 是平台环境名称。项目仅从稳定分支 `main` 自动部署。`dev` 继续用于开发集成，通过 PR 和 GitHub Actions 完成候选检查。

部署保护可能要求图片请求也先认证；已登录浏览器看到图片不足以证明公众号能读取。应选择明确允许匿名访问的验收 URL，逐项检查实际图片地址，不能仅靠页面分享链接。参见 [Vercel Deployment Protection](https://vercel.com/docs/deployment-protection)。保护范围变更随部署方案一并确认，不擅自关闭其他项目的保护。

首次远程验收先检查构建日志、静态资源和匿名访问，再按 [公众号验收步骤](wechat-acceptance.md) 执行。首次连接和部署、仓库级关闭 squash 是不同外部动作，分别确认；不重复排查已经验收的 Actions 与 Ruleset。

## 将生产部署切换到 main

继续使用 `dabailuobo/radish-ink` 与 `ink.radishx.com`。Branch Tracking 变更需要新的 Production 部署才能更新正式域名指向。

1. 确认 `main` 候选包含当前线上版本，并通过 `dev` 到 `main` 的 PR 验证部署配置。
2. 在现有项目的 **Settings → Environments → Production → Branch Tracking** 保存 `main`，保持现有构建参数及域名绑定。[Vercel 分支设置](https://vercel.com/docs/git#customizing-the-production-branch)
3. PR 合并后，核对新部署的分支、提交和 Production 状态。若合并时尚未启用 Branch Tracking，在 **Deployments → Create Deployment** 选择 `main` 补建一次。
4. 核对 `ink.radishx.com` 指向新部署。匿名检查首页、`/pwa/icon-192.png` 与 `/images/writing.svg`，并记录提交与验证结果。

## 自动部署与重复构建

- `vercel.json` 的 `git.deploymentEnabled` 使用 `"**": false` 匹配所有分支，并为 `main` 设置 `true`。按照 Vercel 的匹配规则，命中启用项的 `main` 可以自动部署。
- `ignoreCommand: node scripts/vercel-ignore-build.mjs` 对 `main` 比较 `VERCEL_GIT_PREVIOUS_SHA` 与当前 `HEAD` 的完整 Git tree。全部跟踪文件一致退出 0，跳过构建。存在变更退出 1，正常构建。
- 首次部署、SHA 无效、浅克隆缺少历史或 Git 执行失败时，输出原因并继续正常构建。比较范围包括代码、锁文件、构建配置、许可和文档。
- 环境变量或控制台设置变化不属于 Git tree。若需以相同源码重新构建，在 Vercel 的 Redeploy 对话框跳过 Ignored Build Step。跳过记录可能显示为 Canceled。

`pnpm test:governance` 覆盖完整分支过滤规则、相同 Git tree 的合并、实际变更、上次成功部署基线以及缺少元数据或 Git 失败的情形。

参考：[分支部署配置](https://vercel.com/docs/project-configuration/git-configuration#git.deploymentEnabled)、[ignoreCommand](https://vercel.com/docs/project-configuration/vercel-json#ignorecommand)、[上次成功部署 SHA](https://vercel.com/docs/environment-variables/system-environment-variables#vercel_git_previous_sha)、[Ignored Build Step](https://vercel.com/docs/project-configuration/project-settings#ignored-build-step)。

## 上线前

- 完成 Web 基线和实际公众号粘贴验收。
- 核对 RadishInk 名称、PWA 与品牌素材；本地首轮已调整，实际部署仍须检查缓存更新。上游版本号不当作 RadishInk 发布号。
- 默认统计和上传端点已清理，内置图片由本站提供。部署后复查首屏请求、图片链接与自定义服务，详见 [Web 品牌与外部服务](../development/web-brand-and-services.md)。
- 网站已提供“关于与许可”和随构建生成的依赖声明清单；原 9 项待办已逐项复核，见 [复核记录](../records/2026-10-05-web-license-review.md)。正式部署按当前构建重新核对声明和实际分发范围，生成器遇到新的缺失文本或摘要变化会失败。
- 固定域名并说明浏览器本地草稿的迁移 / 备份；不承诺跨域名或跨设备自动同步。
- 确定 Vercel Git 自动部署与 Preview 的开启范围；代码推送可能触发部署，首次连接也属于独立外部动作。

## Docker 与桌面发布

Docker 镜像与同版本 GitHub Release 使用[主仓库发布工作流](../../.github/workflows/publish.yml)。上游桌面 `release.yml` 保留在 `.github/workflows-disabled/`。

Docker 镜像发布与 Vercel 站点部署分别验收。桌面发布仍需复核安装包品牌、版本与许可。

## 失败与回退

首次上线失败保留构建日志并修复，不跳过类型或测试门禁。已有站点回退应选择经过验收的部署，并考虑 PWA 缓存与本地数据兼容；不能用删除用户存储作为默认回退方案。
