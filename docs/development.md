# 开发说明

## 构建

使用 JDK 21、Node.js 22+，普通构建无需安装 npm 依赖，也不联网刷新游戏数据。

```powershell
node --test tests/*.test.mjs
node design/generate.mjs --check
./gradlew.bat build
```

安装包位于 `build/libs/SleepIsle-0.1.0.jar`。`build` 同时执行独立核心测试、设计快照检查和 Java 测试；测试范围见[验收记录](verification.md)。样式修正保持语义版本，相关改动累计后再安排正式发布。

## 源码职责

| 路径 | 职责 |
| --- | --- |
| `web/core/` | 图鉴校验、评分与产出、料理规划、队伍、岛屿及存档；不依赖 DOM |
| `web/app.js` | 页面状态、操作、账号连接、滑动选中底板与每周提醒 |
| `web/game-view.js`、`web/week-view.js`、`web/picker.js` | 游戏内容、岛屿和图片选择控件 |
| `web/data/`、`web/img/` | 固定版本的离线数据与图片 |
| `src/main/java/` | Halo 路由、账号隔离、权限和视觉服务代理 |
| `src/main/resources/` | 插件元数据、设置、权限与标识 |
| `tests/`、`src/test/` | 核心计算、导入、库存和服务端回归 |

## 本地预览

`npm run dev` 在 `127.0.0.1:8094` 启动页面开发预览，仅使用该来源的浏览器草稿。账号存档、权限和视觉转发必须在 Halo 中验证。

工作区的完整预览使用独立的 Halo 2.27.2，监听 `127.0.0.1:8093`，数据与其他博客实例分开。程序包、数据库、凭据、日志和验收产物均位于被忽略的 `.runtime/`，不提交到 Git。

显式设置 JVM 参数 `-Dsleepisle.preview.webRoot=<绝对目录>` 后，本地 Halo 可读取前端快照。`scripts/update-preview.ps1` 面向 `BlogWebsite/plugins/halo-plugin-sleepisle` 工作区结构，将前端、LICENSE、NOTICE 同步至工作区 `.runtime/sleepisle/live-web/`。后端或路由允许列表有变化时，需要重新构建并重启独立 Halo。没有这个参数时只使用 JAR 内资源。

`scripts/verify-local.ps1` 只接受隔离的本地 8093 实例。不要将验收脚本或测试资料指向正式站点。真实视觉模型的像素识别准确率需要另行验收，结构化样例与模拟接口测试不能代替该检查。

## 数据维护

重新获取数据使用 `scripts/fetch-data.mjs`，生成目录使用 `scripts/build-catalog.mjs`；料理显示名称、顺序、岛屿及额外素材使用 `scripts/build-game-details.mjs`。原始参数与显示适配分开维护，保留来源提交、许可和校验值。四处已登记的参数差异继续按产品规划后置。

设计变量由 `design/tokens.json` 快照和适配器生成；运行 `node design/generate.mjs --check`，不手改生成的 CSS。构建、提交和正式站点安装是独立步骤，本地预览不会触发正式部署。
