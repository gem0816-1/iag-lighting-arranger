# 网页版编排器更新记录

## 2026-12-11 GitHub Pages 更新

- 桌面工作区把预览和时间轴放在左侧，属性放在右侧。窄屏按编辑顺序纵向排列，时间轴刻度随宽度调整。
- 暂停时用键盘定位，视图会跟到播放头。放大后可用 `PageUp` / `PageDown` 横移视图，选中灯效后可逐帧微移并撤销。
- 全屏里的歌词菜单可独立接收导航键，关闭后焦点回到菜单按钮。 [快捷键说明](README.md#时间轴编辑)

## 2026-12-04 GitHub Pages 更新

- 时间轴支持 LRC/SRT 导入、制作、同步预览及导出，歌词随本机草稿保存。
- 可生成多色交替、循环渐变和彩色脉冲，按既有 IAG v1 格式导出。
- 上传弹窗支持保存视频链接到本机草稿，云端继续接收 v1 灯效。随工程上传链接可在服务端接入后启用。 [功能与接口](docs/features/timeline-production/spec.md)

## 2026-12-03 GitHub Pages 部署

- 部署 Commit 为 `fa41ac6`，项目包版本为 `0.1.0`。
- 桌面网页采用更大的编辑空间，支持全屏与 Resolve 风格快捷键。
- 本机草稿可命名、保存和恢复，两个标签页同时编辑时保留各自的改动。 [页面](https://gem0816-1.github.io/iag-lighting-arranger/) · [部署记录](https://github.com/gem0816-1/iag-lighting-arranger/actions/runs/47094111299)
