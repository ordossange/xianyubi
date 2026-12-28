/**
 * StatusManager 状态判定单元测试（土豆姐：验收驱动）
 */
var SM = require('./core/StatusManager.js');

function ok(name, cond, extra) {
    if (cond) print('PASS status: ' + name);
    else print('FAIL status: ' + name + (extra !== undefined ? ' -> ' + extra : ''));
}

function make() {
    var st = {};
    return {
        storage: {
            get: function (k, d) { return st[k] === undefined ? d : st[k]; },
            put: function (k, v) { st[k] = v; },
            remove: function (k) { delete st[k]; },
        },
        log: { info: function () {}, warn: function () {} },
        _st: st,
    };
}

/* 1) 默认（测试阶段）必须显示「待完成」 */
(function () {
    var d = make();
    var sm = SM(d);
    ok('默认显示待完成', sm.displayText() === '待完成', sm.displayText());
    ok('默认未完成', sm.isCompleted() === false);
})();

/* 2) 运行成功但未确认 -> 仍「待完成」 */
(function () {
    var d = make();
    var sm = SM(d);
    sm.onRunFinished(true, '连续无新任务，已到底', 5);
    ok('跑通未确认仍待完成', sm.displayText() === '待完成', sm.displayText());
    ok('完整跑通计数=1', sm.getRaw().fullRunSuccessCount === 1);
})();

/* 3) 用户确认但未跑通 -> 仍「待完成」 */
(function () {
    var d = make();
    var sm = SM(d);
    ok('确认词正确', sm.confirmByUser('可以了') === true);
    ok('确认词错误被拒', sm.confirmByUser('好了') === false);
    ok('已确认未跑通仍待完成', sm.displayText() === '待完成', sm.displayText());
})();

/* 4) 确认 + 完整跑通 -> 「已完成」，且重新打开(新实例)仍「已完成」 */
(function () {
    var d = make();
    var sm = SM(d);
    sm.onRunFinished(true, '连续无新任务，已到底', 3);
    sm.confirmByUser('可以了');
    ok('双条件满足显示已完成', sm.displayText() === '已完成', sm.displayText());
    var sm2 = SM(d); // 模拟重新打开主脚本
    ok('重新打开仍已完成', sm2.displayText() === '已完成', sm2.displayText());
})();

/* 5) 异常熔断/停止不算完整跑通 */
(function () {
    var d = make();
    var sm = SM(d);
    sm.confirmByUser('可以了');
    sm.onRunFinished(true, '连续执行失败', 1);
    ok('连续执行失败不算跑通', sm.getRaw().fullRunSuccessCount === 0, sm.getRaw().fullRunSuccessCount);
    sm.onRunFinished(true, '收到停止信号', 2);
    ok('停止不算跑通', sm.getRaw().fullRunSuccessCount === 0);
    ok('异常后仍待完成', sm.displayText() === '待完成', sm.displayText());
})();

/* 6) 撤销确认回到待完成 */
(function () {
    var d = make();
    var sm = SM(d);
    sm.onRunFinished(true, '达到最大滚动次数', 2);
    sm.confirmByUser('可以了');
    sm.revokeConfirmation();
    ok('撤销后回待完成', sm.displayText() === '待完成', sm.displayText());
})();
