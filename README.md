# 门户蓝（portal-blue）

![门户蓝](preview.png)

[Monitor](https://github.com/monitor-probe/monitor) 探针的第三方主题，界面仿 2013 年代的中文门户站：天蓝顶栏、深灰导航条、虚线边框的白盒子，支持深色模式与中英文。

内容与功能来自 [monitor-theme-linbei](https://github.com/linbeize/monitor-theme-linbei)：

- 首页：在线数、实时网速、本月流量、每月成本四格；按地区、状态筛选，按 CPU、内存、流量、到期等排序；页头搜索
- 导航条：后台设置的节点分组即栏目，另有「延迟对比」
- 详情页：实时读数、账单、六张资源图、网络延迟图（双击线路看 Smokeping 画法）与按小时热力图

## 安装

从 [Releases](https://github.com/linbeize/monitor-theme-portal-blue/releases) 下载 `theme.tar.gz`，解压到 hub 的 `--themes` 目录下名为 `portal-blue` 的文件夹，再到后台「主题」页切换：

```bash
mkdir -p portal-blue
curl -L https://github.com/linbeize/monitor-theme-portal-blue/releases/latest/download/theme.tar.gz | tar xz -C portal-blue
```

后台可设置是否显示首页的四格汇总。hub 前面若有按路径做白名单的反代，需放行 `/node/`、`/compare` 与 `/flags/`。

「每月成本」的汇率由访客浏览器向 [ExchangeRate-API](https://www.exchangerate-api.com) 获取，本地缓存 12 小时。

## 开发

```bash
npm ci
MONITOR_HUB=https://hub.example.com npm run dev   # 任意开着公开状态页的 hub
npm run build && npm run lint && npm test && npm run check
```

发版：把 `theme.json`、`package.json`、`package-lock.json` 的版本号改成一致，推送后再推 `v` 开头的同名标签，GitHub 会自动打包发布。

## 许可

MIT，见 `LICENSE`。源码经 [monitor-theme-kanso](https://github.com/akanotanin/monitor-theme-kanso) 与 monitor-theme-linbei 演变自官方的 [monitor-theme-default](https://github.com/monitor-probe/monitor-theme-default)。
