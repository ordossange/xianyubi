/**
 * StatusManager - 主脚本完成状态判定（单一事实来源）
 *
 * 【状态判定规则】（明确、可验证）
 *   显示「已完成」当且仅当同时满足：
 *     A. 用户明确确认「可以了」（userConfirmed === true）
 *     B. 整个流程完整跑通并成功运行至少一次（fullRunSuccessCount >= 1）
 *   其余任何情况（含测试阶段、仅运行成功未确认、已确认但未完整跑通、停止/异常）
 *   一律显示「待完成」。
 *
 * 【完整跑通的判定】
 *   execOk === true 且结束原因属于正常完成态（非熔断/非停止/非超时），
 *   并且至少完成 1 个任务或任务列表已到底（无新任务）。
 *
 * 状态持久化在 Storage，重新打开主脚本时重新计算，不依赖上次会话的内存值。
 */
function StatusManager(deps) {
    var self = this;
    var storage = deps.storage;
    var log = deps.log;
    var KEY = 'completion_status';
    var CONFIRM_WORD = '可以了';

    // 正常完成态（任务循环自然结束）
    var NORMAL_REASONS = [
        '连续无新任务，已到底',
        '达到最大滚动次数',
        '达到最大轮数',
    ];
    // 异常/中断态（绝不算完整跑通）
    var ABNORMAL_REASONS = [
        '连续执行失败', '连续恢复失败', '收到停止信号', '达到单轮最大耗时',
    ];

    var defaults = {
        userConfirmed: false,
        fullRunSuccessCount: 0,
        lastSuccessDate: '',
        lastReason: '',
    };

    function load() {
        var d = JSON.parse(JSON.stringify(defaults));
        var raw = storage.get(KEY, null);
        if (!raw) return d;
        if (typeof raw === 'string') {
            try { raw = JSON.parse(raw); } catch (e) { return d; }
        }
        for (var k in d) {
            if (Object.prototype.hasOwnProperty.call(raw, k)) d[k] = raw[k];
        }
        return d;
    }
    function save(s) { storage.put(KEY, s); }

    /** 当前是否应显示「已完成」 */
    this.isCompleted = function () {
        var s = load();
        return s.userConfirmed === true && s.fullRunSuccessCount >= 1;
    };

    /** 当前应显示的状态文案（仅「待完成」或「已完成」） */
    this.displayText = function () {
        return self.isCompleted() ? '已完成' : '待完成';
    };

    /** 用户明确确认「可以了」 */
    this.confirmByUser = function (input) {
        if (String(input) !== CONFIRM_WORD) {
            if (log) log.info('[STATUS] 用户确认词不匹配，不标记为已完成');
            return false;
        }
        var s = load();
        s.userConfirmed = true;
        save(s);
        if (log) log.info('[STATUS] 用户已确认「可以了」，当前状态=' + self.displayText());
        return true;
    };

    /** 撤销确认（便于重新进入测试阶段） */
    this.revokeConfirmation = function () {
        var s = load();
        s.userConfirmed = false;
        save(s);
        if (log) log.info('[STATUS] 已撤销确认，当前状态=' + self.displayText());
        return true;
    };

    /** 判定一次运行是否属于「完整跑通」 */
    this.isFullRunSuccess = function (execOk, reason, doneCount) {
        if (execOk !== true) return false;
        for (var i = 0; i < ABNORMAL_REASONS.length; i++) {
            if (reason && reason.indexOf(ABNORMAL_REASONS[i]) >= 0) return false;
        }
        // 【修复】必须命中明确的正常结束原因才算完整跑通；
        // 空 reason（如滑块验证中断/异常提前退出）绝不视为完成
        var normal = false;
        for (var j = 0; j < NORMAL_REASONS.length; j++) {
            if (reason && reason.indexOf(NORMAL_REASONS[j]) >= 0) { normal = true; break; }
        }
        if (!normal) return false;
        // 至少完成 1 个任务，或已到底（无剩余任务）才算完整
        return (doneCount || 0) > 0 || reason.indexOf('已到底') >= 0;
    };

    /** 一次运行结束后调用（记录完整跑通次数，但不自动确认） */
    this.onRunFinished = function (execOk, reason, doneCount) {
        var s = load();
        var full = self.isFullRunSuccess(execOk, reason, doneCount);
        s.lastReason = reason || '';
        if (full) {
            s.fullRunSuccessCount += 1;
            var d = new Date();
            s.lastSuccessDate = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
        }
        save(s);
        if (log) log.info('[STATUS] 运行结束 execOk=' + execOk +
            ' reason=' + (reason || '(无)') + ' done=' + (doneCount || 0) +
            ' 完整跑通=' + full + ' 累计=' + s.fullRunSuccessCount +
            ' 显示=' + self.displayText());
        return { fullRunSuccess: full, display: self.displayText(), state: s };
    };

    this.getRaw = function () { return load(); };
    this.getConfirmWord = function () { return CONFIRM_WORD; };
}

module.exports = function (deps) { return new StatusManager(deps); };
