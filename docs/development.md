# 开发说明

## 构建

使用 JDK 21、Node.js 24。首次构建会安装原生后台测试控件的 pnpm 依赖，普通构建不联网刷新游戏数据。

```powershell
node --test tests/*.test.mjs
node design/generate.mjs --check
./gradlew.bat build
```

安装包位于 `build/libs/SleepIsle-<version>-build.<N>.jar`。`build` 同时执行独立核心测试、设计快照检查和 Java 测试；测试范围见[验收记录](verification.md)。构建、站点升级与 GitHub Release 分别执行。

版本与 build 按[版本号规则](versioning.md)执行：大模块增删升次版本，小功能调整升修订号，纯 UI 调整只升 build。build 跨所有语义版本累计，不因升版本或日期变化而清零；准备发布新包时从既有最大值继续，同步页脚、JAR 清单和 `YYYYMMDD.N` 部署标识。

## 源码职责

| 路径 | 职责 |
| --- | --- |
| `web/core/` | 图鉴校验、评分与产出、料理规划、队伍、岛屿及存档；不依赖 DOM |
| `web/core/team-cooking.js` | 稳定日产出的长期料理预算，逐项食材约束与平均份数；不读取背包 |
| `web/app.js` | 页面状态、操作、账号连接、滑动选中底板与每周提醒 |
| `web/archive-sync.js` | 聚合账号自动同步请求、前台定时检查和错误反馈 |
| `web/form-draft.js` | 记录表单基准、提取变更与恢复未保存编辑，避免打断输入和弹窗 |
| `web/core/account.js`、`web/core/profile-edits.js` | 账号读写串行队列、冲突重试及个体字段合并 |
| `web/core/preparation.js` | 下一餐参考时间、预计背包与备料重算 |
| `web/game-view.js`、`web/week-view.js`、`web/picker.js` | 游戏内容、岛屿和图片选择控件 |
| `web/calendar-view.js`、`web/core/calendar.js` | 活动日历展示、官方时间校验、游戏日边界与周筛选 |
| `web/calendar-admin.js`、`web/core/calendar-sync.js` | 管理员活动修正表单、版本及 CSRF 请求、手动同步任务跟进 |
| `web/data/`、`web/img/` | 固定版本的离线数据与图片 |
| `src/main/java/` | Halo 路由、账号隔离、权限、AI 代理和官方公告同步 / 缓存 |
| `src/main/resources/` | 插件元数据、设置、权限与标识 |
| `ui/src/` | 注册到原生设置表单的 AI 测试组件，复用 Halo Vue 与按钮 |
| `tests/`、`src/test/` | 核心计算、导入、库存和服务端回归 |

账号的所有写入口通过 `AccountStore.mutate`，最多尝试四次，每次版本冲突后重读并重新执行操作；做饭在最新数据上校验。个体字段、食材数量、菜谱等级和队伍位置按本次修改合并到最新存档，避免完整旧表单覆盖另一端。自动同步遇到输入焦点、弹窗或正在执行的操作时延后重画，恢复后保留未保存字段。共用模块按职责拆分，页面只组织流程。

## 本地预览

`npm run dev` 在 `127.0.0.1:8094` 启动页面开发预览，仅使用该来源的浏览器草稿。账号存档、权限和视觉转发必须在 Halo 中验证。

工作区的完整预览使用独立的 Halo 2.27.2，监听 `127.0.0.1:8093`，数据与其他博客实例分开。程序包、数据库、凭据、日志和验收产物均位于被忽略的 `.runtime/`，不提交到 Git。

显式设置 JVM 参数 `-Dsleepisle.preview.webRoot=<绝对目录>` 后，本地 Halo 可读取前端快照。`scripts/update-preview.ps1` 面向 `BlogWebsite/plugins/halo-plugin-sleepisle` 工作区结构，将前端、LICENSE、NOTICE 同步至工作区 `.runtime/sleepisle/live-web/`。后端或路由允许列表有变化时，需要重新构建并重启独立 Halo。没有这个参数时只使用 JAR 内资源。

`scripts/verify-local.ps1` 只接受隔离的本地 8093 实例。不要将验收脚本或测试资料指向正式站点。真实视觉模型的像素识别准确率需要另行验收，结构化样例与模拟接口测试不能代替该检查。

`scripts/verify-calendar-local.ps1` 使用同一隔离实例的既有测试账号，验证公开日历、原始公告正文、管理员身份、后台设置、私有缓存、刷新权限及 CSRF，不改个人存档。页面开发服务可以显式设置 `SLEEPISLE_CALENDAR_FIXTURE` 为本地 JSON 文件来验证空日历和重叠活动，`SLEEPISLE_CALENDAR_ARTICLE_FIXTURE` 为按公告 ID 索引的正文 JSON；默认返回空日历，真实同步仅由 Halo 后端执行。

## 数据维护

安卓分享接收由 `web/share-worker.js` 与 `web/core/share-import.js`、`share-inbox.js` 处理，只拦截分享目标的 POST；`web/pwa.js` 注册作用域并提供安装入口。账号与 AI 请求保持正常联网，不加入应用壳缓存。安装图标由既有 SVG 导出，普通构建直接打包已有 PNG。配置、暂存和本地分享测试页见[安卓分享导入](android-share.md)。

更换安装图标时，使用 `scripts/build-pwa-icons.mjs` 导出 PNG，并同步更新 `web/manifest.webmanifest` 中三个图标地址的 `v` 参数，让已安装的应用识别新图标。

重新获取数据使用 `scripts/fetch-data.mjs`，生成目录使用 `scripts/build-catalog.mjs`；料理显示名称、顺序、岛屿及额外素材使用 `scripts/build-game-details.mjs`。原始参数与显示适配分开维护，保留来源提交、许可和校验值。四处已登记的参数差异继续按产品规划后置。

`scripts/build-skill-details.mjs` 从同一组固定输入生成主技能说明、图标映射与等级上限，生成前核对原始文件哈希。结果为 `web/core/skill-details-data.js`，来源见 `docs/skill-details-source.json`。`web/core/pokemon-details.js` 根据填写的等级展示技能效果，缺少等级时显示通用说明。

`scripts/build-evolution-data.mjs` 复用已固定的 `pokemon.json` 和 `Nature.ts`，生成 `web/core/evolution-data.js`；`web/core/evolution.js` 只建立比较副本，保留原个体与档案。谱系、形态、技能等级和携带量的规则及边界见[进化对比](evolution.md)。新增核心模块仍使用既有 `core/*.js` 静态路由。

活动公告是独立的动态来源，使用版本化官方 HTML 适配器，不改离线图鉴快照。保存新公告或官方正文变更时，调用同站字镜 0.3.0 起的 `POST /apis/api.glyphlens.lemonslice.cloud/v1alpha1/convert`，保存当次转换结果与字库 / 词典修订信息；读取和未变更的同步不重转历史正文。接口地址从 Halo 配置的站点地址派生，不另存字镜字库快照。接口失败保留已有译文，新公告暂显示原文，后续同步重试。适配、缓存与 AI 边界见[活动日历](event-calendar.md)。

活动徽章的矢量源文件位于 `design/icons/calendar-*.svg`。徽章采用 64 × 64 的黄色八角底，图案等比例居中，长边为 44。使用 `scripts/build-calendar-icons.mjs` 生成 256 × 256 的 PNG，可通过 `SLEEPISLE_RESVG_MODULE` 指定 Resvg 模块路径。

设计变量由 `design/tokens.json` 快照和适配器生成；运行 `node design/generate.mjs --check`，不手改生成的 CSS。构建、提交和正式站点安装是独立步骤，本地预览不会触发正式部署。
