# 验收标准矩阵（potato-verify 原则）

每次改动后用本矩阵逐项核验，每项必须有明确证据。

| # | 验收项 | 判定标准 | 证据来源 |
|---|---|---|---|
| 1 | 入口可达 | 启动闲鱼→我的→闲鱼币→赚更多→出现「去完成」 | `tests/adb_verified_flow.sh` 输出含 `text="去完成"` |
| 2 | 任务循环完成 | 任务列表内每个「去完成」被处理，无重复点击 | `tests/test_taskloop.js` 去重/熔断用例 |
| 3 | 阻塞不累积 | 图像识别默认关闭，全屏扫描不高频触发 | `tests/test_recognition.js` + `test_logic.js` capture 用例 |
| 4 | 配置迁移 | 配置可导出/导入，设备不匹配被拒绝 | `tests/test_configcenter.js` 导出导入用例 |
| 5 | 二次补领 | 当天已执行后仍可手动重跑一次，且仅一次 | `tests/test_logic.js` 二次补领用例 |
| 6 | 无回归 | 全量测试通过，语法检查通过 | `python tests/run_tests.py` 全绿 |
| 7 | 运行时数据 | 累计统计与导出导入正确 | `tests/test_configcenter.js` 运行时用例 |

## 使用规则
- 任何真机 bug 先写入 `BLINDSPOTS.md`，并补一条对应测试用例，再改代码。
- 同一错误出现第二次，固化为测试断言（potato-no-patch / 规则固化）。
- 交付时执行 `python potato/verify.py`，逐项列出通过与未验证项。

| 8 | 弹窗自动关闭 | OCR/控件识别关闭按钮，误判防护生效，日志与点击一一对应 | `tests/test_popupcloser.js` 11 项用例 |

| 9 | 完成状态判定 | 默认/测试阶段「待完成」；仅用户确认「可以了」+ 完整跑通≥1次才「已完成」 | `tests/test_status.js` 13 项用例 |

| 10 | 开始按钮/日志清理 | 点击「开始」立即触发执行；每次运行前日志内存+文件清空，只保留本次记录 | 真机 logcat + `/sdcard/Download/xianyu_coin_run.log` 实证 |

| 11 | 第三方未登录退出 | 识别「不同意」动态坐标点击；禁止词防护；强恢复兜底；OCR坐标含裁剪偏移 | `tests/test_thirdparty_exit.js` 7 项用例 |

| 12 | 页面状态导航修正 | 帖子详情页未回列表时自动返回并继续未完成任务；未完成任务不提前关闭脚本 | `tests/test_navguard.js` 10 项用例 |

| 13 | 滑动页面白名单与安全轨迹 | 仅浏览类任务目标页允许滑动；任务列表/帖子页/商品页/第三方页禁滑；轨迹钳制在[22%,88%]安全区不触发系统手势 | `tests/test_swipeguard.js` 17 项用例 |
