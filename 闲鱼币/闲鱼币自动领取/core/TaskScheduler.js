/**
 * 任务调度器
 *  - 单实例锁：防止同一任务被多点触发（AutoJs6 定时 + 手动同时跑）
 *  - 每日一次：按日期记录，重复触发直接跳过
 *  - 随机延迟：降低执行规律（参考 Unify-Sign 随机化计划）
 *  - 停止信号：跨线程共享，GUI 停止按钮可中断任务
 */
function TaskScheduler(deps) {
    var self = this;
    var config = deps.config;
    var storage = deps.storage;
    var common = deps.common;
    var log = deps.log;

    var state = {
        running: false,
        stopFlag: false,
        done: 0,
        skipped: 0,
        total: 0,
        errors: 0,
        startTime: 0,
    };

    var LOCK_KEY = '_running_lock';

    this.getState = function () { return state; };

    this.shouldStop = function () { return state.stopFlag; };

    this.stop = function () {
        state.stopFlag = true;
        if (log) log.info('收到停止指令，正在退出...');
    };

    this.reset = function () {
        state.running = false;
        state.stopFlag = false;
        state.done = 0;
        state.skipped = 0;
        state.total = 0;
        state.errors = 0;
        state.startTime = Date.now();
    };

    /** 尝试获取运行资格 */
    this.acquire = function (taskKey) {
        if (state.running) {
            if (log) log.warn('任务已在运行，忽略本次触发');
            return false;
        }
        // 单实例锁（跨脚本）：5 分钟内视为仍在运行
        var last = storage.get(LOCK_KEY, 0);
        if (last && Date.now() - last < 5 * 60 * 1000) {
            if (log) log.warn('检测到其他实例锁（' + Math.round((Date.now() - last) / 1000) + 's前），跳过');
            return false;
        }
        var s = config.schedule || {};
        var rerun = self.consumeRerun();
        if (!rerun && s.oncePerDay !== false && storage.didToday('daily_' + (taskKey || 'xianyu'))) {
            if (log) log.info('今日已执行过，跳过');
            return false;
        }
        state.running = true;
        storage.put(LOCK_KEY, Date.now());
        return true;
    };

    this.release = function () {
        state.running = false;
        storage.remove(LOCK_KEY);
    };

    /** 【新增】清理残留实例锁（上次异常退出/滑块验证中断后锁未释放） */
    this.clearStaleLock = function () {
        storage.remove(LOCK_KEY);
        if (log) log.info('[LOCK] 已清理残留实例锁');
    };

    /** 【新增】记录循环结束原因，供完成状态判定 */
    this.setLastReason = function (reason) { state.lastReason = reason || ''; };
    this.getLastReason = function () { return state.lastReason || ''; };

    this.markDailyDone = function (taskKey) {
        storage.markToday('daily_' + (taskKey || 'xianyu'));
    };

    /**
     * 【新增】允许当天再次执行（二次补领开关）
     * 只绕过「每日一次」限制，不绕过单实例锁与停止信号。
     */
    this.allowRerun = function () {
        state.allowRerunOnce = true;
        if (log) log.info('已允许当日再次执行（二次补领）');
    };

    this.consumeRerun = function () {
        var v = state.allowRerunOnce === true;
        if (v) state.allowRerunOnce = false;
        return v;
    };

    /** 【新增】查询当天是否已执行过（供 GUI 判断二次补领按钮） */
    this.didToday = function (taskKey) {
        return storage.didToday('daily_' + (taskKey || 'xianyu'));
    };

    /** 运行前随机延迟（可被 stop 打断） */
    this.randomDelay = function () {
        var s = config.schedule || {};
        var min = s.randomDelayMinSec || 0, max = s.randomDelayMaxSec || 0;
        if (max <= min) return true;
        var sec = common.randomBetween(min, max);
        if (log) log.info('随机延迟 ' + sec + ' 秒后开始');
        var end = Date.now() + sec * 1000;
        while (Date.now() < end && !state.stopFlag) common.sleep(500);
        return !state.stopFlag;
    };

    /** 【新增】记录任务循环结束原因，供完成状态判定 */
    this.setLastReason = function (reason) { state.lastReason = reason || ''; };
    this.getLastReason = function () { return state.lastReason || ''; };

    this.incrDone = function () { state.done++; };
    this.incrSkipped = function () { state.skipped++; };
    this.incrTotal = function () { state.total++; };
    this.incrErrors = function () { state.errors++; };
}

module.exports = function (deps) { return new TaskScheduler(deps); };
