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
                <text id="state" text="待完成" textSize="13sp" textColor="#FF7A00"/>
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
            <button id="confirmBtn" text="确认可以了" w="*" bg="#2a2a38" textColor="#4CAF50" textSize="13sp" radius="8" marginLeft="10"/>
        </horizontal>

        <text id="hint" text="提示：首次使用请先「设备自检」，按日志中的坐标建议调整后保存。日志同时写入 /sdcard/Download/xianyu_coin_run.log"
              textSize="10sp" textColor="#5a5a6c" marginTop="12"/>
    </vertical>
);

var executor = null;
var workerThread = null;
var statusManager = null;

/** 【修复】仅当 用户确认「可以了」&& 完整跑通至少一次 才显示「已完成」，否则「待完成」 */
function refreshStatus() {
    try {
        if (!statusManager) {
            ui.state.attr('text', '待完成');
            ui.state.attr('textColor', '#FF7A00');
            return;
        }
        var done = statusManager.isCompleted();
        ui.state.attr('text', statusManager.displayText());
        ui.state.attr('textColor', done ? '#4CAF50' : '#FF7A00');
    } catch (e) {}
}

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
    statusManager = require('./core/StatusManager.js')({
        storage: executor.getStorage ? executor.getStorage() : null,
        log: executor.getLog(),
    });
    refreshStatus();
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
    // 【修复】每次运行前清空日志：内存行 + 日志文件，只保留本次运行记录
    ex.getLog().clearAll('开始');
    // 【修复】测试阶段（用户未确认「可以了」）不应被每日一次锁静默拦截；
    // 只有正式态（已完成）才启用每日一次限制
    try {
        // 【修复】上次因滑块验证/异常中断可能残留 5 分钟实例锁，
        // 当前无活跃工作线程时主动清理，避免点「开始」静默无响应
        ex.getScheduler().clearStaleLock();
        if (statusManager && !statusManager.isCompleted()) {
            ex.getScheduler().allowRerun();
        }
    } catch (e) {}
    ui.startBtn.attr('enabled', false);
    ui.stopBtn.attr('enabled', true);
    ui.state.attr('text', '运行中');
    ui.state.attr('textColor', '#4CAF50');

    workerThread = threads.start(function () {
        var runOk = false;
        try {
            runOk = ex.exec() === true;
            if (!runOk && !ex.getScheduler().getState().stopFlag) {
                var reason = ex.getScheduler().getLastReason();
                var captchaHit = ex.getRunner().isCaptchaVisible();
                var msg = captchaHit
                    ? '检测到滑块验证码，请手动完成验证后重新点「开始」'
                    : (reason ? '本次未全部完成（' + reason + '）' : '本次未全部完成')
                      + '，可点「再执行一次（补领）」';
                ex.getLog().warn(msg);
                toast(msg);
            }
        } catch (e) {
            ex.getLog().printException(e, '线程异常');
        } finally {
            // 【修复】按状态机判定：只有用户确认 + 完整跑通后才可能显示「已完成」
            try {
                statusManager.onRunFinished(
                    runOk,
                    ex.getScheduler().getLastReason(),
                    ex.getScheduler().getState().done
                );
            } catch (e) {}
            ui.run(function () {
                ui.startBtn.attr('enabled', true);
                ui.stopBtn.attr('enabled', false);
                refreshStatus();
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

// 【新增】用户明确确认「可以了」：输入校验通过后才记录确认，不自动标记
ui.confirmBtn.on('click', function () {
    var ex = ensureExecutor();
    var input = dialogs.rawInput('确认完成', '整个流程已完整跑通并确认无误？请输入「可以了」：');
    if (input === null || input === undefined) return;
    if (statusManager.confirmByUser(input)) {
        toast('已确认：当前状态「' + statusManager.displayText() + '」');
    } else {
        toast('未确认：请输入「可以了」');
    }
    refreshStatus();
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

// 打开主脚本时按持久化状态判定显示（默认「待完成」）
refreshStatus();
console.log('[闲鱼币自动领取] 界面就绪');
