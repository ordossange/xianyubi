/**
 * 单任务测试入口（参考 Unify-Sign test/测试签到功能.js）
 * 用途：不经过 GUI 调度，直接执行完整闲鱼币任务，便于定位问题。
 * 运行前请确认无障碍已开启、闲鱼已登录。
 */
"ui";

ui.layout(
    <vertical bg="#14141c" padding="16">
        <text text="闲鱼币任务 · 单任务测试" textSize="18sp" textColor="#FF7A00" gravity="center" marginBottom="10"/>
        <text id="s" text="点击开始后切到闲鱼，脚本会自动切主应用并执行" textSize="12sp" textColor="#8a8a9c" marginBottom="10"/>
        <button id="runBtn" text="开始测试" w="*" bg="#FF7A00" textColor="#fff" textSize="15sp" radius="8"/>
        <scroll id="logScroll" w="*" h="400" bg="#1c1c26" radius="8" marginTop="10">
            <text id="logText" text="" textSize="11sp" textColor="#cfcfdb"/>
        </scroll>
    </vertical>
);

var lines = [];
var ex = null;
try {
    ex = require('../core/MainExecutor.js')(runtime, global);
} catch (e) {
    lines.push('初始化失败: ' + e);
    ui.logText.attr('text', lines.join('\n'));
}

setInterval(function () {
    if (ex) ui.logText.attr('text', ex.getLog().getLines().join('\n'));
}, 500);

ui.runBtn.on('click', function () {
    if (!ex) return;
    ui.runBtn.attr('enabled', false);
    threads.start(function () {
        try {
            var cfg = ex.getConfig();
            // 测试模式：关闭每日去重与随机延迟，方便反复验证
            cfg.schedule.oncePerDay = false;
            cfg.schedule.randomDelayMaxSec = 0;
            var ok = ex.exec();
            ex.getLog().info('测试结果: ' + (ok ? '通过' : '未通过/提前结束'));
        } catch (e) {
            ex.getLog().printException(e, '测试异常');
        } finally {
            ui.run(function () { ui.runBtn.attr('enabled', true); });
        }
    });
});
