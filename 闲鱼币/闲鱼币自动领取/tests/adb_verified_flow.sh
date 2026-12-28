#!/bin/bash
# ADB 真机验证流程（1080x2400），坐标与 test/验证_ADB等价流程.js 一一对应
# 用法：bash tests/adb_verified_flow.sh

set -e
export MSYS_NO_PATHCONV=1

echo "1) 分辨率"
adb shell wm size

echo "2) 启动闲鱼"
adb shell am start -n com.taobao.idlefish/com.taobao.fleamarket.home.activity.InitActivity
sleep 4

echo "3) 点击底部「我的」(959,2155)"
adb shell input tap 959 2155
sleep 2
adb shell uiautomator dump /sdcard/ui_step2.xml >/dev/null
adb shell cat /sdcard/ui_step2.xml | tr '>' '>\n' | grep -o 'text="闲鱼币"[^>]*' | head -1

echo "4) 点击「闲鱼币」(214,2008)"
adb shell input tap 214 2008
sleep 3
adb shell dumpsys window | grep mCurrentFocus | head -1

echo "5) 点击「赚更多」(970,1372)"
adb shell input tap 970 1372
sleep 3
adb shell uiautomator dump /sdcard/ui_step5.xml >/dev/null
adb shell cat /sdcard/ui_step5.xml | tr '>' '>\n' | grep -o 'text="去完成"[^>]*' | head -3

echo "完成：若最后输出含「去完成」即表示已成功进入任务列表"
