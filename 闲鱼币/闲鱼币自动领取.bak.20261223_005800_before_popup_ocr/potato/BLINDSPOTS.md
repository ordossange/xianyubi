# 盲区记录（potato-blindspots 原则）

自动化前逐条确认「判断依据 / 信息来源 / 验收方式」。每遇到一次真机异常，追加一条。

## 已确认项

| 项 | 判断依据 | 信息来源 | 验收方式 |
|---|---|---|---|
| 底部「我的」坐标 | content-desc="我的，未选中状态" | ADB uiautomator dump bounds [860,2132][1058,2179] | ADB 点击后进入「我的」页 |
| 闲鱼币入口 | id=personal_my_community_coin_root | ADB dump bounds [22,1885][407,2132] | 进入 WebHybridActivity |
| 赚更多入口 | 图标中心 (970,1372) | ADB 截图 + 点击验证 | 出现 21 个「去完成」 |
| 「去完成」按钮 | text + clickable | ADB dump | 控件读取命中 |
| 图像识别 | 默认关闭（全屏扫描阻塞） | 单任务超时日志 | capture 默认关闭断言 |

## 待确认 / 曾踩坑
- 坐标 (975,1380) 会落到相邻「闲鱼币抵扣」——已固化为 `test_logic.js` ADB 坐标断言。
- 全屏图像识别高频调用导致队列停滞——已固化为 `test_recognition.js` + capture 节流断言。

## 追加模板
```
### YYYY-MM-DD 现象
- 判断依据:
- 信息来源:
- 验收方式:
- 固化为测试: (文件名/用例名)
```
