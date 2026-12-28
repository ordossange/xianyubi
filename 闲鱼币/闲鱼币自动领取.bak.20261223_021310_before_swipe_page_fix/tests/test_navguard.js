/**
 * 页面状态导航修正规则 单元测试
 */
var PG = require('./core/PageStateGuard.js');
var TL = require('./core/TaskLoop.js');

function ok(name, cond, extra) {
    if (cond) print('PASS nav: ' + name);
    else print('FAIL nav: ' + name + (extra !== undefined ? ' -> ' + extra : ''));
}

function cfg() {
    return {
        navigation: {
            postDetailKeywords: ['发评论', '点赞', '收藏'],
            taskListKeywords: ['去完成', '领取奖励'],
            detailBackAttempts: 2,
        },
        schedule: { taskMaxRound: 20, maxConsecutiveFail: 2, maxNavCorrections: 4 },
    };
}

/* 1) 页面状态判定：任务列表 / 帖子详情 / 其他 */
(function () {
    var text = '发评论 点赞 收藏';
    var pg = PG({
        config: cfg(),
        widget: { exists: function (k) { return k === '去完成'; }, visibleText: function () { return text; } },
        automator: { back: function () {} }, common: { sleep: function () {} },
        log: { info: function () {} }, recover: function () { return true; },
    });
    ok('任务列表判定', pg.detectState() === 'task_list', pg.detectState());
    var pg2 = PG({
        config: cfg(),
        widget: {
            exists: function () { return false; },
            visibleText: function () { return '帖子详情 发评论 点赞 收藏'; },
        },
        automator: { back: function () {} }, common: { sleep: function () {} },
        log: { info: function () {} }, recover: function () { return true; },
    });
    ok('帖子详情判定', pg2.detectState() === 'post_detail', pg2.detectState());
    var pg3 = PG({
        config: cfg(),
        widget: { exists: function () { return false; }, visibleText: function () { return '首页'; } },
        automator: { back: function () {} }, common: { sleep: function () {} },
        log: { info: function () {} }, recover: function () { return true; },
    });
    ok('其他页判定', pg3.detectState() === 'other', pg3.detectState());
})();

/* 2) 帖子详情页自动返回任务列表 */
(function () {
    var backs = 0;
    var inList = false;
    var pg = PG({
        config: cfg(),
        widget: {
            exists: function (k) { return inList && k === '去完成'; },
            visibleText: function () { return inList ? '去完成' : '发评论 点赞'; },
        },
        automator: { back: function () { backs++; inList = true; } },
        common: { sleep: function () {} },
        log: { info: function () {} },
        recover: function () { return false; },
    });
    var okBack = pg.correct();
    ok('详情页返回键恢复', okBack === true && backs === 1, 'ok=' + okBack + ' backs=' + backs);
    ok('记录postDetail统计', pg.getStats().postDetail === 1, pg.getStats().postDetail);
})();

/* 3) 详情页 back 无效 -> 走通用恢复链 */
(function () {
    var recovered = 0;
    var pg = PG({
        config: cfg(),
        widget: { exists: function () { return false; }, visibleText: function () { return '发评论'; } },
        automator: { back: function () {} }, common: { sleep: function () {} },
        log: { info: function () {} },
        recover: function () { recovered++; return true; },
    });
    // recover 返回 true 但 isInList 仍 false -> 判定失败（正确：未回列表不算恢复）
    ok('恢复未回列表不算成功', pg.correct() === false && recovered === 1, recovered);
})();

/* 4) 未完成任务时连续失败不提前结束，而是导航修正后继续 */
(function () {
    var corrections = 0;
    var executed = 0;
    var inList = true;
    var pg = {
        correct: function () { corrections++; inList = true; return true; },
    };
    var l = TL({
        config: cfg().schedule,
        shouldStop: function () { return false; },
        isInList: function () { return inList; },
        pageGuard: pg,
        hasPendingTasks: function () { return true; },
        scanButtons: function () { return [{ bounds: function () {
            return { centerX: function () { return 900; }, centerY: function () { return 300; }, left: 850 };
        } }]; },
        getRowDesc: function () { return '任务' + (++executed); },
        isSkip: function () { return false; },
        execute: function () { inList = false; return false; }, // 执行后停在详情页
        recover: function () { return true; },
        scroll: function () {},
        log: function () {},
    });
    var r = l.run();
    ok('未完成任务不提前结束', r.reason !== '连续执行失败', r.reason);
    ok('触发导航修正', corrections >= 1, 'nav=' + r.navCorrections + ' corr=' + corrections);
    ok('持续执行直到上限', r.rounds === cfg().schedule.taskMaxRound || r.reason === '导航修正耗尽',
       r.rounds + '/' + r.reason);
})();

/* 5) 用户明确停止时立即结束 */
(function () {
    var stop = false;
    var l = TL({
        config: cfg().schedule,
        shouldStop: function () { return stop; },
        isInList: function () { return true; },
        scanButtons: function () { stop = true; return []; },
        getRowDesc: function () { return ''; },
        isSkip: function () { return false; },
        execute: function () { return true; },
        recover: function () { return true; },
        scroll: function () {},
        log: function () {},
    });
    var r = l.run();
    ok('用户停止时结束', r.reason === '收到停止信号', r.reason);
})();
