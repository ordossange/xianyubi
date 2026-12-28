/**
 * 闲鱼币自动领取 - 主入口（AutoJs6 运行本文件）
 *
 * 使用：
 *   1. 把整个「闲鱼币自动领取」文件夹放到 /sdcard/脚本/ 下
 *   2. AutoJs6 下拉刷新，打开本文件
 *   3. 首次运行点「设备自检」确认适配，再点「开始」
 *   4. 无人值守：在 /sdcard/ 创建 xianyu_coin_autostart.flag 文件，
 *      脚本加载后自动开始（用于定时任务拉起）
 */
"ui";

ui.layout(
    <vertical bg="#14141c" padding="18">
        <text text="闲鱼币自动领取" textSize="22sp" textColor="#FF7A00" gravity="center" marginBottom="2"/>
        <text text="AutoJs6 · 多机型适配 · Android 7.0+" textSize="11sp" textColor="#77778a" gravity="center" marginBottom="12"/>

        <vertical bg="#22222e" padding="14" radius="8" marginBottom="10">
            <horizontal>
                <text text="状态" textSize="13sp" textColor="#8a8a9c" w="52"/>
                <text id="state" text="待机" textSize="13sp" textColor="#4CAF50"/>
            </horizontal>
            <text id="progressText" text="进度: 完成 0 / 跳过 0" textSize="13sp" textColor="#d8d8e0" marginTop="6"/>
            <text id="deviceInfo" text="设备: 检测中..." textSize="11sp" textColor="#8a8a9c" marginTop="6"/>
        </vertical>

        <text text="运行日志" textSize="12sp" textColor="#8a8a9c" marginBottom="4"/>
        <scroll id="logScroll" w="*" h="200" bg="#1c1c26" radius="8">
            <text id="logText" text="" textSize="11sp" textColor="#cfcfdb"/>
        </scroll>

        <horizontal marginTop="12">
            <button id="startBtn" text="开始" w="*" bg="#FF7A00" textColor="#ffffff" textSize="15sp" radius="8"/>
            <button id="stopBtn" text="停止" w="*" bg="#3a3a48" textColor="#ff6b6b" textSize="15sp" radius="8" marginLeft="10" enabled="false"/>
        </horizontal>
        <horizontal marginTop="8">
            <button id="checkBtn" text="设备自检" w="*" bg="#2a2a38" textColor="#d8d8e0" textSize="13sp" radius="8"/>
            <button id="configBtn" text="适配设置" w="*" bg="#2a2a38" textColor="#d8d8e0" textSize="13sp" radius="8" marginLeft="10"/>
        </horizontal>
        <!-- 新增：二次补领入口（当天已执行过时启用） -->
        <horizontal marginTop="8">
            <button id="forceBtn" text="再执行一次（补领）" w="*" bg="#3a2a1a" textColor="#FFB74D" textSize="13sp" radius="8" enabled="false"/>
        </horizontal>

        <text id="hint" text="提示：首次使用请先「设备自检」，按日志中的坐标建议调整后保存。日志同时写入 /sdcard/Download/xianyu_coin_run.log"
              textSize="10sp" textColor="#5a5a6c" marginTop="12"/>
    </vertical>
);

var executor = null;
var workerThread = null;

function refreshLog() {
    try {
        ui.run(function () {
            if (executor) ui.logText.attr("text", executor.getLog().getLines().join('\n'));
        });
    } catch (e) {}
}

function refreshProgress() {
    try {
        ui.run(function () {
            if (!executor) return;
            var s = executor.getScheduler().getState();
            ui.progressText.attr('text', '进度: 完成 ' + s.done + ' / 跳过 ' + s.skipped + '（错误 ' + s.errors + '）');
            // 【新增】当天已执行过且当前空闲时，启用二次补领按钮
            try {
                var st = executor.getScheduler().getState();
                var ranToday = executor.getScheduler().didToday
                    ? executor.getScheduler().didToday('xianyu_coin') : false;
                ui.forceBtn.attr('enabled', !st.running && ranToday);
            } catch (e) {}
        });
    } catch (e) {}
}

function ensureExecutor() {
    if (executor) return executor;
    executor = require('./core/MainExecutor.js')(runtime, global);
    var info = executor.getAdapter().getInfo();
    ui.deviceInfo.attr('text', '设备: ' + info.key + ' · API ' + info.sdk +
                       ' · 缩放 ' + info.scaleX.toFixed(2) + 'x/' + info.scaleY.toFixed(2));
    return executor;
}

function startTask() {
    if (workerThread && workerThread.isAlive && workerThread.isAlive()) {
        toast('任务已在运行');
        return;
    }
    var ex = ensureExecutor();
    ui.startBtn.attr('enabled', false);
    ui.stopBtn.attr('enabled', true);
    ui.state.attr('text', '运行中');
    ui.state.attr('textColor', '#4CAF50');

    workerThread = threads.start(function () {
        try {
            ex.exec();
        } catch (e) {
            ex.getLog().printException(e, '线程异常');
        } finally {
            ui.run(function () {
                ui.startBtn.attr('enabled', true);
                ui.stopBtn.attr('enabled', false);
                ui.state.attr('text', '已完成');
                ui.state.attr('textColor', '#FF7A00');
            });
        }
    });
}

ui.startBtn.on('click', startTask);

// 【新增】二次补领：绕过每日一次锁，复用同一执行流程（不新建执行器）
ui.forceBtn.on('click', function () {
    var ex = ensureExecutor();
    ex.getScheduler().allowRerun();
    toast('开始二次补领');
    startTask();
});

ui.stopBtn.on('click', function () {
    if (executor) executor.stop();
    ui.state.attr('text', '停止中');
    ui.state.attr('textColor', '#ff6b6b');
});

ui.checkBtn.on('click', function () {
    var ex = ensureExecutor();
    var info = ex.getAdapter().getInfo();
    var cfg = ex.getConfig();
    var text = '设备: ' + info.key + '\n' +
               'SDK/API: ' + info.sdk + '\n' +
               '方向: ' + (info.portrait ? '竖屏' : '横屏') + '\n' +
               '缩放: ' + info.scaleX.toFixed(3) + ' / ' + info.scaleY.toFixed(3) + '\n' +
               '截图能力: ' + (function () { try { var im = images.captureScreen(); if (im) { im.recycle(); return '就绪'; } } catch (e) {} return '未授权'; })() + '\n' +
               '建议: 若入口点击偏移，请用「适配设置」调整坐标';
    ui.deviceInfo.attr('text', text.replace(/\n/g, ' | '));
    ex.getLog().info('=== 设备自检 ===\n' + text);
    refreshLog();
});

ui.configBtn.on('click', function () {
    var ex = ensureExecutor();
    var cfg = ex.getConfig();
    var d = ex.getAdapter().getInfo();
    var dlg = dialogs.rawInput(
        '适配设置',
        '当前缩放模式: ' + (cfg.device.scaleMode || 'auto') + '\n' +
        '输入新的缩放模式（auto / profile / fixed），留空取消：'
    );
    if (dlg === null || dlg === undefined || dlg === '') return;
    if (dlg === 'auto' || dlg === 'profile' || dlg === 'fixed') {
        cfg.device.scaleMode = dlg;
        ex.saveOverride({ device: { scaleMode: dlg } });
        toast('已保存，下次启动生效');
    } else {
        toast('无效模式');
    }
});

// 日志定时刷新（500ms，避免阻塞 UI）
setInterval(function () { refreshLog(); refreshProgress(); }, 1000);

// 无人值守自动启动
try {
    if (typeof files !== 'undefined' && files.exists('/sdcard/xianyu_coin_autostart.flag')) {
        setTimeout(function () {
            try { startTask(); } catch (e) { console.log('自动启动失败: ' + e); }
        }, 800);
    }
} catch (e) {}

console.log('[闲鱼币自动领取] 界面就绪');
