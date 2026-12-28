# 闲鱼币自动领取（AutoJs6 · 多机型适配版）

基于 `bjc5233/autojs`、`e1399579/autojs`、`TonyJiangWJ/AutoScriptBase`、`TonyJiangWJ/Unify-Sign` 四个参考项目的架构思想实现。

## 核心能力

| 能力 | 实现 |
|---|---|
| 多机型适配 | 所有坐标按参考分辨率 `1080x2400` 填写（ADB 真机实测），运行时按真机分辨率自动换算；支持机型预设与本地覆盖 |
| ADB 等价验证 | `test/验证_ADB等价流程.js` 与 `tests/adb_verified_flow.sh` 步骤/坐标一一对应，可先用 ADB 跑通再转 AutoJs |
| Android 7.0+ | 最低 API 24 校验；所有 AutoJs API 调用做兼容判断与异常捕获 |
| 任务调度 | 单实例锁、每日一次、运行前随机延迟、跨线程停止信号 |
| 自动领取 | 签到 → 每日领取 → 进入任务列表 → 浏览类任务模拟人工浏览 → 领奖 → 滚动加载更多 |
| 异常处理 | 分级日志、前台包名保护、弹窗防死循环、连续失败熔断、任务异常捕获 |
| 配置方式 | 集中式 `config.js` + 机型预设 `devices/profiles.js` + GUI 保存覆盖 |

## 目录结构

```
闲鱼币自动领取/
├── main.js                     主入口（GUI）
├── config.js                   全局配置中心
├── core/
│   ├── MainExecutor.js         装配依赖 / 异常兜底 / 调度入口
│   ├── BaseTaskRunner.js       任务基类（每日去重、重试、日志前缀）
│   ├── XianyuCoinRunner.js     闲鱼币领取核心业务（导航/入口/浏览/领奖）
│   ├── TaskScheduler.js        调度（单实例锁、每日一次、停止信号）
│   └── TaskLoop.js             通用任务循环引擎（状态机、去重、熔断、可注入钩子）
├── lib/
│   ├── DeviceAdapter.js        设备适配（分辨率缩放、机型预设、坐标钳制）
│   ├── WidgetUtils.js          控件查找（text/desc/id，超时轮询）
│   ├── Automator.js            点击/滑动/返回/应用切换（含前台保护）
│   ├── ScreenCapture.js        截图权限自动授权 + 红色「去完成」图像识别
│   ├── LogUtils.js             分级日志（控制台/内存/文件轮转）
│   ├── Storage.js              本地存储 + 每日记录
│   ├── FloatyUtil.js           悬浮窗状态
│   ├── CommonFunction.js       通用工具
│   └── SingletonRequirer.js    单例模块加载器
├── devices/profiles.js         机型坐标预设
├── unit/                       设备信息采集 / 布局 dump 诊断工具
├── test/                       单任务测试 / 设备适配自检
└── logs/                       日志目录（实际日志在 /sdcard/Download/）
```

## 快速开始

1. 把整个 `闲鱼币自动领取` 文件夹放到手机 `/sdcard/脚本/` 下。
2. 安装 AutoJs6（SuperMonster003 版），开启无障碍服务、悬浮窗、后台弹出界面、自启动、电池无限制。
3. AutoJs6 下拉刷新，打开 `main.js`：
   - 先点「设备自检」，确认分辨率/API/缩放系数正确；
   - 再点「开始」。
4. 日志实时显示在界面，同时写入 `/sdcard/Download/xianyu_coin_run.log`。

### 无人值守 / 定时执行

在 `/sdcard/` 创建空文件 `xianyu_coin_autostart.flag`，脚本加载 800ms 后自动开始。
配合 AutoJs6 定时任务或 Tasker，在每天固定时间拉起 `main.js` 即可。

## 适配新机型（三种方式，优先级从高到低）

1. **GUI 保存覆盖（推荐，不改代码）**
   点「适配设置」，输入缩放模式：
   - `auto`：按比例缩放（默认，适配绝大多数机型）；
   - `profile`：优先机型预设；
   - `fixed`：原样使用坐标（仅设备恰好是 `1080x2400` 时）。

2. **机型预设**
   运行 `unit/设备信息采集.js` 在「我的」页采集「闲鱼币」入口坐标，
   把输出的片段粘贴到 `devices/profiles.js` 中对应 `宽x高` 的条目。

3. **直接改配置**
   编辑 `config.js` 中 `nav`、`coinCenter`、`capture.auth.startFallbackPoint` 的坐标，
   坐标一律按参考分辨率 `1080x2400` 填写。注意本机底部 Tab 在 `y=2132~2179`，
   不是屏幕底部 2400（导航栏占约 220px），详见 `devices/profiles.js` 的 ADB 实测预设。

若点击位置整体偏移，通常是系统导航栏高度差异导致，优先用方式 1 调整缩放模式，
再用方式 2 精调个别入口坐标。

## 关键词与任务分类

在 `config.js` 的 `keywords` 中维护：
- `skip`：购买/消费类 → 跳过（不下单、不花钱）；
- `browse`：浏览/逛/看类 → 正常做；
- 非跳过类默认按浏览处理。

**脚本不会点击任何购买、支付、下单、充值、兑换按钮。**

## 常见问题

- **截图权限拿不到**：系统安全弹窗需 shell 底层点击。请授予 AutoJs6 Shizuku/root 权限，或在系统设置中手动开启「屏幕录制/投影媒体权限」。失败仅影响图像兜底，主流程仍可运行。
- **弹窗选择「分身」**：脚本只点击选择框第一个「闲鱼」主应用图标，绝不触碰「记住我的选择」。若仍进分身，请卸载/隐藏分身或在系统里把主应用设为默认。
- **任务列表打不开**：新版闲鱼可能调整 WebView 入口坐标，用 `unit/获取当前页面布局信息.js` dump 控件，更新 `config.js` 的 `coinCenter.entries`。

## PC 端测试

在电脑上安装 Python 3 与两个轻量依赖，即可运行语法检查与逻辑测试（无需手机）：

```bash
python -m pip install esprima quickjs
python tests/run_tests.py
```

测试覆盖：全部 JS 语法、配置加载、设备坐标缩放与钳制、机型预设、日志分级、存储、
调度锁/每日去重/停止信号、控件同行匹配、前台保护、任务分类、红色按钮图像识别、
以及一次完整的「进入任务列表 → 浏览任务 → 领奖 → 结束」集成流程。

## 安全与合规

本脚本仅做 UI 自动化，不破解、不抓包、不修改 App 数据，不代替用户进行任何交易决策。
请遵守平台用户协议，合理使用。
