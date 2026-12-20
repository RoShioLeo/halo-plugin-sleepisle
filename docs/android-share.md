# 安卓网页分享导入

这里说明 Chrome 安装的网页应用。使用独立 APK 和悬浮截屏请看[安卓客户端](android-client.md)。

从 0.1.8 起，眠岛支持安卓 Chrome 的 PWA 分享目标。首次用 Chrome 打开站点，通过「安装到桌面」或 Chrome 菜单的「安装应用」安装。截图后或在相册多选图片，点「分享 → 眠岛研究所」。登录后自动识别背包、菜谱或宝可梦详情，识别完成后进入校对。无法确定类型时，可以手动选择。普通网页的截图入口也支持识别。

批量导入宝可梦时，将同一只的上下页放在相邻位置。识别按个体归组，每组可查看原图、编辑资料或调整截图归属。确认后一次把所选个体加入盒子。鉴定页的「单只多图」可用于补全一只宝可梦的资料。

系统分享菜单需先安装网页应用，且浏览器支持文件分享目标；仅创建普通书签快捷方式不能保证出现该目标。当前功能面向安卓 Chrome，不依赖独立 APK。接收页面仍需联网，未加入整站离线缓存。

## 接收与保存

`manifest.webmanifest` 的 `share_target` 声明 PNG / JPEG 文件，系统提交到 `/tools/sleepisle/share-target`。模块 Service Worker 只处理该路径的 POST，在手机浏览器校验图片后暂存，再以 303 跳到带随机批次编号的正常工具页。

分享图片存放于独立 IndexedDB `sleepisle-share-inbox-v1`。最多 30 张，单张 5 MiB，合计 50 MiB。每次视觉识别请求最多 6 张、10 MiB，超出时分组请求。跨请求的截图可以在校对时手动归组并重识别。浏览器按文件头识别 PNG / JPEG，兼容安卓未提供 MIME 的图片。最多保留 3 批，每批有效 20 分钟。刷新页面和同浏览器登录回跳可恢复暂存图片。

已登录且有识别权限时，页面从暂存读取图片并调用视觉服务。用户确认后写入存档，再清除暂存及地址里的批次编号。单只多图转到鉴定表单或主动换图时也清除暂存。失败保留图片，便于重试。跨浏览器、跨域名及隐私模式各使用独立暂存。

Service Worker 范围只覆盖 `/tools/sleepisle/`，不缓存或代理其他请求，不缓存账号、AI 响应或登录页面。首次未激活接收器时先打开安装后的眠岛，再重新分享。普通页面不提供匿名图片上传服务。

## 源码与维护

| 路径 | 职责 |
| --- | --- |
| `web/manifest.webmanifest` | 独立安装身份、作用域、图标和图片分享目标 |
| `web/pwa.js`、`web/share-worker.js` | 安装入口、Worker 生命周期、接收与重定向 |
| `web/core/share-import.js` | 图片边界、文件头、路径匹配与受控错误 |
| `web/core/share-inbox.js` | 事务化暂存、并发上限、过期、类型及清理 |
| `web/app.js`、`web/pokemon-batch-view.js` | 登录回跳、类型切换和批量校对 |
| `web/core/capture-recognition.js` | 请求分组、图片归属和识别结果汇总 |
| `scripts/build-pwa-icons.mjs` | 从既有已确认 SVG 导出 192 / 512px 与安全留白图标 |

Halo 只增加公开静态资源允许项和 manifest MIME，不改账号或 AI 写入口。普通构建使用已纳入仓库的图标，不重新绘制或安装依赖。本地服务器可显式设置 `SLEEPISLE_SHARE_FIXTURE` 为工作区的测试 HTML，模拟系统 multipart POST；该测试页不纳入插件资源。

依据：[Chrome 分享目标文档](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target)、[MDN share_target](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/share_target)。

## 验证范围

自动测试覆盖精确路由、图片内容 / 数量 / 体积限制、多图顺序、缺失 MIME、错误重定向、manifest、图标尺寸及 Halo 静态资源。真实 Chromium 中通过 multipart 表单完成 Worker → IndexedDB → 导入预览，另检查刷新、类型保留、登录回跳和普通选图回归；并发写入与过期检查使用独立的本地暂存。

2026-12-01 用户在 MIUI 设备上反馈分享已可用。开发机没有连接安卓设备，本机自动化仍只覆盖浏览器接收流程；该用户反馈与本机自动测试分别记录，不扩大为所有安卓浏览器和相册的兼容结论。
