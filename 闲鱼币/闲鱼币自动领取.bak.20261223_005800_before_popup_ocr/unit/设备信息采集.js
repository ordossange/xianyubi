/**
 * 设备信息采集（适配新机型第一步）
 *
 * 用法：
 *   1. 打开闲鱼，停在「我的」页面（能看到「闲鱼币」入口）
 *   2. 运行本脚本，按提示点击屏幕上的「闲鱼币」入口
 *   3. 脚本记录点击坐标并生成 profile 片段，写入日志与剪贴板
 *   4. 把片段粘贴到 devices/profiles.js，或在「适配设置」中保存覆盖
 */
"ui";

ui.layout(
    <vertical bg="#14141c" padding="18">
        <text text="设备信息采集" textSize="20sp" textColor="#FF7A00" gravity="center" marginBottom="12"/>
        <text id="info" text="" textSize="13sp" textColor="#d8d8e0" marginBottom="10"/>
        <text text="步骤：① 切到闲鱼「我的」页 ② 点下方按钮开始采点 ③ 点击屏幕上的「闲鱼币」入口"
              textSize="12sp" textColor="#8a8a9c" marginBottom="10"/>
        <button id="pickBtn" text="开始采点（5秒后）" w="*" bg="#FF7A00" textColor="#fff" textSize="15sp" radius="8"/>
        <scroll id="logScroll" w="*" h="260" bg="#1c1c26" radius="8" marginTop="12">
            <text id="logText" text="" textSize="11sp" textColor="#cfcfdb"/>
        </scroll>
    </vertical>
);

var lines = [];
function log(s) { lines.push(s); ui.logText.attr('text', lines.join('\n')); }

var probe = null;
try {
    probe = require('../core/MainExecutor.js')(runtime, global);
} catch (e) {
    log('初始化失败: ' + e);
}

if (probe) {
    var info = probe.getAdapter().getInfo();
    ui.info.attr('text', '分辨率: ' + info.key + '\nAPI: ' + info.sdk +
                         '\n缩放: x=' + info.scaleX.toFixed(3) + ' y=' + info.scaleY.toFixed(3) +
                         '\n包名: ' + (function () { try { return currentPackage(); } catch (e) { return '?'; } })());
    log('设备: ' + info.key + ' API=' + info.sdk);
    log('参考分辨率: ' + probe.getConfig().device.refWidth + 'x' + probe.getConfig().device.refHeight);
    log('说明：脚本内坐标按参考分辨率填写，运行时按上述比例换算。');
}

/**
 * 采点：用 floaty 透明遮罩监听点击位置（AutoJs6 支持 floaty 触摸监听）
 * 简化实现：5 秒倒计时后读取最后一次触摸坐标（通过 events.observeTouch 若可用）
 */
ui.pickBtn.on('click', function () {
    log('请将闲鱼切到「我的」页，5 秒后点击「闲鱼币」入口位置...');
    var captured = null;
    var ok = false;
    try {
        events.observeTouch();
        events.setTouchEventTimeout(100);
        events.on('touch', function (p) {
            if (!captured) captured = p;
        });
        ok = true;
    } catch (e) {
        log('触摸监听不可用: ' + e + '（将使用控件 dump 方式）');
    }
    var end = Date.now() + 5000;
    while (Date.now() < end) { sleep(100); }
    if (ok && captured) {
        var x = captured[0], y = captured[1];
        var refX = Math.round(x / probe.getAdapter().getInfo().scaleX);
        var refY = Math.round(y / probe.getAdapter().getInfo().scaleY);
        log('采集到点击: 真机(' + x + ',' + y + ') → 参考(' + refX + ',' + refY + ')');
        log('请复制以下片段到 devices/profiles.js：');
        log('"' + info.key + '": {');
        log('  nav: { meCoinCandidates: [{ x: ' + refX + ', y: ' + refY + ' }] }');
        log('},');
        try { setClipboard(x + ',' + y); } catch (e) {}
    } else {
        log('未捕获触摸。可运行「获取当前页面布局信息.js」手动读取控件 bounds。');
    }
});
