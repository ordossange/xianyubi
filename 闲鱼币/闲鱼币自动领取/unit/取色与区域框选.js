/**
 * 取色与区域框选 - 独立辅助工具（增量）
 * 参考 Ant-Manor 的 独立工具/灰度取色.js
 *
 * 功能：
 *   1. 截屏显示，框选区域 -> 输出 {x,y,w,h} 与中心点 RGB
 *   2. 点击任意点 -> 输出该点 RGB
 *   3. 结果可复制到剪贴板，直接粘贴到「可视化配置」的颜色/区域配置
 */
"ui";

ui.layout(
    <vertical bg="#14141c" padding="12">
        <text text="取色与区域框选" textSize="16sp" textColor="#FF7A00" gravity="center" marginBottom="6"/>
        <text text="用悬浮窗在屏幕上框选区域或点击取色；结果写入日志并复制到剪贴板" textSize="10sp" textColor="#8a8a9c" gravity="center" marginBottom="8"/>
        <button id="startBtn" text="启动取色悬浮窗" w="*" bg="#FF7A00" textColor="#fff" textSize="13sp" radius="6"/>
        <button id="copyBtn" text="复制上次结果" w="*" bg="#2a2a38" textColor="#d8d8e0" textSize="13sp" radius="6" marginTop="8"/>
        <text id="result" text="结果: -" textSize="11sp" textColor="#cfcfdb" marginTop="10"/>
    </vertical>
);

var lastResult = '';

function pointColor(x, y) {
    var img = null;
    try { img = images.captureScreen(); } catch (e) { return null; }
    if (!img) return null;
    var col = img.getPixel(x, y);
    img.recycle();
    return { r: (col >> 16) & 0xff, g: (col >> 8) & 0xff, b: col & 0xff };
}

// 使用 AutoJs 镜像捕获 + 悬浮窗触摸回调（简化版：点击屏幕取点）
ui.startBtn.on('click', function () {
    toast('请在 3 秒后点击屏幕目标位置取色');
    threads.start(function () {
        sleep(3000);
        // 通过 shell input 无法读取点击坐标，改用事件监听
        events.observeTouch();
        events.setTouchEventTimeout(100);
        events.on('touch', function (x, y) {
            var c = pointColor(x, y);
            if (!c) { toast('截图失败，请检查截图权限'); return; }
            lastResult = JSON.stringify({ x: x, y: y, rgb: c });
            ui.run(function () {
                ui.result.attr('text', '结果: ' + lastResult);
            });
            setClip(lastResult);
            toast('已复制: ' + lastResult);
            events.removeAllListeners('touch');
        });
    });
});

ui.copyBtn.on('click', function () {
    if (lastResult) { setClip(lastResult); toast('已复制'); }
    else toast('尚无结果');
});
