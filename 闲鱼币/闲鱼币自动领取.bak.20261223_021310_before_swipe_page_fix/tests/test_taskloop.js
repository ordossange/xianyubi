/**
 * TaskLoop 状态机引擎单元测试（在 quickjs 中运行，由 run_tests.py 注入）
 */
var T = require('./core/TaskLoop.js');

function ok(name, cond, extra) {
    if (cond) print('PASS ' + name);
    else print('FAIL ' + name + (extra !== undefined ? ' -> ' + extra : ''));
}
function mkBtn(x, y) {
    return {
        bounds: function () {
            return { centerX: function () { return x; }, centerY: function () { return y; } };
        },
        click: function () {},
    };
}

/* 1) 基本执行 + 去重：同一按钮出现两轮只执行一次 */
(function () {
    var screens = [
        [mkBtn(900, 300), mkBtn(900, 500)],
        [mkBtn(900, 300), mkBtn(900, 500)], // 完全相同，应被去重
    ];
    var scanIdx = 0;
    var executed = 0;
    var l = T({
        config: { taskMaxRound: 5, noNewThreshold: 1, maxScroll: 2 },
        shouldStop: function () { return false; },
        isInList: function () { return true; },
        scanButtons: function () { return screens[scanIdx] || []; },
        getRowDesc: function (b) { return 'desc@' + Math.round(b.bounds().centerY()); },
        isSkip: function (d) { return false; },
        execute: function () { executed++; scanIdx++; return true; },
        recover: function () { return true; },
        scroll: function () {},
    });
    var r = l.run();
    ok('loop: 执行2个任务', r.done === 2, r.done);
    ok('loop: 去重不重复执行', executed === 2, executed);
    ok('loop: 结束原因=无新任务', r.reason.indexOf('无新任务') >= 0, r.reason);
})();

/* 2) 跳过类不计失败 */
(function () {
    var once = false;
    var l = T({
        config: { taskMaxRound: 3, noNewThreshold: 1 },
        shouldStop: function () { return false; },
        isInList: function () { return true; },
        scanButtons: function () {
            if (once) return [];
            once = true;
            return [mkBtn(900, 300)];
        },
        getRowDesc: function () { return '去购买商品'; },
        isSkip: function (d) { return d.indexOf('购买') >= 0; },
        execute: function () { return true; },
        recover: function () { return true; },
        scroll: function () {},
    });
    var r = l.run();
    ok('loop: 跳过类计入skipped', r.skipped === 1 && r.done === 0, r.skipped + '/' + r.done);
    ok('loop: 跳过不计失败', r.failed === 0, r.failed);
})();

/* 3) 连续失败熔断 */
(function () {
    var attempts = 0;
    var l = T({
        config: { taskMaxRound: 10, maxConsecutiveFail: 2, noNewThreshold: 1 },
        shouldStop: function () { return false; },
        isInList: function () { return true; },
        scanButtons: function () { return [mkBtn(900, 300 + attempts)]; },
        getRowDesc: function (b) { return '任务' + Math.round(b.bounds().centerY()); },
        isSkip: function () { return false; },
        execute: function () { attempts++; return false; },
        recover: function () { return true; },
        scroll: function () {},
    });
    var r = l.run();
    ok('loop: 连续失败熔断', r.failed === 2 && r.reason.indexOf('连续') >= 0, r.failed + '/' + r.reason);
    ok('loop: 熔断后停止尝试', attempts === 2, attempts);
})();

/* 4) 滚动加载更多任务 */
(function () {
    var scrolls = 0;
    var l = T({
        config: { taskMaxRound: 10, noNewThreshold: 3, maxScroll: 5 },
        shouldStop: function () { return false; },
        isInList: function () { return true; },
        scanButtons: function () { return scrolls === 0 ? [] : [mkBtn(900, 300)]; },
        getRowDesc: function () { return '任务A'; },
        isSkip: function () { return false; },
        execute: function () { return true; },
        recover: function () { return true; },
        scroll: function () { scrolls++; },
    });
    var r = l.run();
    ok('loop: 滚动后找到任务', r.done === 1 && scrolls >= 1, r.done + '/' + scrolls);
})();

/* 5) 恢复失败熔断 */
(function () {
    var l = T({
        config: { taskMaxRound: 10, maxConsecutiveFail: 2 },
        shouldStop: function () { return false; },
        isInList: function () { return false; },
        scanButtons: function () { return []; },
        getRowDesc: function () { return ''; },
        isSkip: function () { return false; },
        execute: function () { return true; },
        recover: function () { return false; },
        scroll: function () {},
    });
    var r = l.run();
    ok('loop: 恢复失败经导航修正上限后结束', r.reason.indexOf('导航修正耗尽') >= 0 && r.navCorrections === 6, r.reason + '/' + r.navCorrections);
})();

/* 6) 停止信号 */
(function () {
    var l = T({
        config: { taskMaxRound: 10 },
        shouldStop: function () { return true; }, // 一开始就停
        isInList: function () { return true; },
        scanButtons: function () { return []; },
        getRowDesc: function () { return ''; },
        isSkip: function () { return false; },
        execute: function () { return true; },
        recover: function () { return true; },
        scroll: function () {},
    });
    var r = l.run();
    ok('loop: 停止信号生效', r.reason.indexOf('停止') >= 0 && r.rounds === 0, r.reason + '/' + r.rounds);
})();

/* 7) resetHook 在每任务前调用（任务间状态隔离） */
(function () {
    var resets = 0;
    var once = false;
    var l = T({
        config: { taskMaxRound: 3, noNewThreshold: 1 },
        shouldStop: function () { return false; },
        isInList: function () { return true; },
        scanButtons: function () { if (once) return []; once = true; return [mkBtn(900, 300)]; },
        getRowDesc: function () { return '任务X'; },
        isSkip: function () { return false; },
        resetHook: function () { resets++; },
        execute: function () { return true; },
        recover: function () { return true; },
        scroll: function () {},
    });
    var r = l.run();
    ok('loop: resetHook 被调用', resets === 1 && r.done === 1, resets + '/' + r.done);
})();

/* 8) 异常被隔离，不中断队列 */
(function () {
    var screens = [[mkBtn(900, 300)], [mkBtn(900, 500)], []];
    var idx = 0;
    var l = T({
        config: { taskMaxRound: 5, noNewThreshold: 1 },
        shouldStop: function () { return false; },
        isInList: function () { return true; },
        scanButtons: function () { var r = screens[idx] || []; idx++; return r; },
        getRowDesc: function (b) { return '任务@' + Math.round(b.bounds().centerY()); },
        isSkip: function () { return false; },
        execute: function () { throw new Error('模拟异常'); },
        recover: function () { return true; },
        scroll: function () {},
    });
    var r = l.run();
    ok('loop: 异常隔离继续队列', r.failed === 2 && r.rounds >= 3, r.failed + '/' + r.rounds);
})();
