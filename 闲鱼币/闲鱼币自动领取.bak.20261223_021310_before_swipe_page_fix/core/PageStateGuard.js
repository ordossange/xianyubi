/**
 * PageStateGuard - 页面状态导航修正器
 *
 * 【触发条件】
 *   当前页面不在任务列表（isInList()==false）且仍存在未完成任务时触发。
 *   典型场景：点击「去完成」跳转到帖子详情页后，页面未正确返回任务列表，
 *   back() 无效或停留在详情页/第三方页。
 *
 * 【执行流程】
 *   1. 判定页面状态：task_list / post_detail / other
 *   2. task_list -> 无需修正，直接返回 true
 *   3. post_detail -> 先尝试有限次 back() 返回；仍不在列表则走 recover() 通用退出链
 *   4. other -> 直接走 recover()（含第三方「不同意」/广告关闭/强恢复）
 *   5. 每步输出 [NAV] 可追溯日志：状态、动作、结果
 *
 * 依赖（deps）：
 *   config, widget, automator, common, log, recover()
 */
function PageStateGuard(deps) {
    var self = this;
    var cfg = deps.config || {};
    var widget = deps.widget;
    var automator = deps.automator;
    var common = deps.common;
    var log = deps.log;
    var recover = deps.recover;

    var seq = 0;
    var stats = { checks: 0, postDetail: 0, backTries: 0, recoverTries: 0, ok: 0, fail: 0 };

    function trace(event, data) {
        var d = data || {};
        var parts = ['[NAV T' + seq + ']', event];
        for (var k in d) {
            if (Object.prototype.hasOwnProperty.call(d, k)) parts.push(k + '=' + d[k]);
        }
        var line = parts.join(' ');
        if (log) log.info(line);
        return line;
    }

    /** 判定当前页面是否任务列表（控件快速判定） */
    this.isInList = function () {
        var keys = (cfg.navigation && cfg.navigation.taskListKeywords) || ['去完成', '领取奖励'];
        for (var i = 0; i < keys.length; i++) {
            if (widget && widget.exists && widget.exists(keys[i])) return true;
        }
        return false;
    };

    /** 判定是否帖子详情页：命中详情页特征词且不在任务列表 */
    this.isPostDetail = function () {
        if (self.isInList()) return false;
        var keys = (cfg.navigation && cfg.navigation.postDetailKeywords) || [];
        var vt = widget && widget.visibleText ? widget.visibleText() : '';
        if (!vt) return false;
        for (var i = 0; i < keys.length; i++) {
            if (vt.indexOf(keys[i]) >= 0) return true;
        }
        return false;
    };

    /** 页面状态枚举 */
    this.detectState = function () {
        if (self.isInList()) return 'task_list';
        if (self.isPostDetail()) return 'post_detail';
        return 'other';
    };

    /**
     * 导航修正主入口
     * @returns {boolean} 是否已回到任务列表
     */
    this.correct = function () {
        seq++;
        stats.checks++;
        var state = self.detectState();
        trace('detect', { state: state, pkg: automator && automator.foregroundPackage ? automator.foregroundPackage() : 'unknown' });
        if (state === 'task_list') { stats.ok++; return true; }

        // 帖子详情页：优先返回键
        if (state === 'post_detail') {
            stats.postDetail++;
            var attempts = (cfg.navigation && cfg.navigation.detailBackAttempts) || 2;
            for (var i = 0; i < attempts; i++) {
                stats.backTries++;
                trace('back', { from: 'post_detail', attempt: i + 1 });
                if (automator && automator.back) automator.back();
                if (common && common.sleep) common.sleep(500, 200);
                if (self.isInList()) {
                    stats.ok++;
                    trace('restored', { by: 'back', attempt: i + 1 });
                    return true;
                }
            }
        }

        // 通用恢复链（第三方「不同意」/广告关闭/强恢复）
        if (recover) {
            stats.recoverTries++;
            trace('recover', { from: state });
            var ok = false;
            try { ok = recover() === true; } catch (e) {
                trace('recover_error', { err: String(e) });
            }
            if (ok && self.isInList()) {
                stats.ok++;
                trace('restored', { by: 'recover', from: state });
                return true;
            }
        }
        stats.fail++;
        trace('failed', { from: state });
        return false;
    };

    this.getStats = function () { return stats; };
}

module.exports = function (deps) { return new PageStateGuard(deps); };
