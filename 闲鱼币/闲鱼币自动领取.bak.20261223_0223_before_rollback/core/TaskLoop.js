/**
 * TaskLoop - 通用任务循环引擎（状态机）
 *
 * 设计参考：
 *   - 活动助手(com.hdzs.app)：多任务勾选 + 跳过关键词 + 主界面常驻循环；
 *   - ShyLoong/autojs-script：isTaskView() 轻量判定、while(isTaskView) 循环、
 *     refresh() 统一回到任务界面、按任务计数决定重复次数；
 *   - SuperMonster003/Ant-Forest：多任务排队、失败重试、单次最大时长、
 *     事件监测、统计上报。
 *
 * 核心改进（相对旧的 doCoinTasks）：
 *   1. 状态机取代嵌套 for + 多个散落计数器，逻辑清晰、可扩展；
 *   2. 稳定任务指纹（描述 + 相对位置）去重，避免重复点击同一任务；
 *   3. 分类策略可注入（skip/browse），业务判定与循环解耦；
 *   4. 连续失败熔断 + 单轮最大耗时 + 全局最大轮数，防死循环/卡死；
 *   5. 统一「回到任务列表」恢复入口，恢复失败计入失败而非静默继续；
 *   6. 所有阶段（scan/decide/execute/scroll/recover）均可注入钩子，便于测试与扩展。
 *
 * 依赖（deps）契约：
 *   isInList()            -> boolean   当前是否在任务列表
 *   scanButtons()         -> [{bounds(),click(),_source}]  当前屏幕任务按钮
 *   getRowDesc(btn)       -> string    任务描述
 *   isSkip(desc)          -> boolean   是否跳过
 *   execute(btn, desc)    -> boolean   执行单个任务，成功 true
 *   recover()             -> boolean   回到任务列表
 *   scroll()              -> void      滚动加载更多
 *   shouldStop()          -> boolean   停止信号
 *   onProgress?(state)    -> void      进度回调
 *   log?(level,msg)       -> void      日志回调
 *   config                -> object    调度参数
 */
function TaskLoop(deps) {
    var self = this;
    var cfg = deps.config || {};

    var STATE = {
        SCAN: 'scan',
        EXECUTE: 'execute',
        SCROLL: 'scroll',
        RECOVER: 'recover',
        DONE: 'done',
    };

    // 运行时状态
    var rt = {
        state: STATE.SCAN,
        round: 0,
        noNewRounds: 0,
        scrollCount: 0,
        consecutiveFail: 0,
        navCorrections: 0,
        startedAt: 0,
        handled: {},
        total: 0,
        done: 0,
        skipped: 0,
        failed: 0,
        reason: '',
    };

    function log(level, msg) {
        if (deps.log) deps.log(level, msg);
    }
    function progress() {
        if (deps.onProgress) deps.onProgress(rt);
    }
    function stopped() {
        return !!(deps.shouldStop && deps.shouldStop());
    }

    /** 稳定任务指纹：优先描述，其次按钮中心（四舍五入到 10px 降噪） */
    function fingerprint(btn, desc) {
        if (desc) return 'd:' + desc;
        var b;
        try { b = btn.bounds(); } catch (e) { return 'i:' + rt.round + ':' + rt.total; }
        var x = Math.round(b.centerX() / 10) * 10;
        var y = Math.round(b.centerY() / 10) * 10;
        return 'p:' + x + '@' + y;
    }

    function timeUp() {
        var maxMs = cfg.taskLoopMaxMs || 0;
        return maxMs > 0 && (Date.now() - rt.startedAt) > maxMs;
    }

    /** 扫描当前屏幕，返回未处理过的任务 [{btn, desc, key}] */
    function scan() {
        var buttons = deps.scanButtons() || [];
        var found = [];
        for (var i = 0; i < buttons.length; i++) {
            var btn = buttons[i];
            var desc = '';
            try { desc = deps.getRowDesc(btn) || ''; } catch (e) {}
            var key = fingerprint(btn, desc);
            if (rt.handled[key]) continue;
            rt.handled[key] = true;
            found.push({ btn: btn, desc: desc, key: key });
        }
        return found;
    }

    /** 执行单个任务（带耗时统计 + 异常隔离） */
    function executeTask(item) {
        rt.total++;
        if (deps.isSkip(item.desc)) {
            rt.skipped++;
            log('info', '跳过购买/消费类: ' + (item.desc || '(无描述)'));
            return true; // 跳过不计失败
        }
        // 【阻塞修复】每个任务执行前调用 resetHook（如清空弹窗计数），任务间状态隔离
        if (deps.resetHook) { try { deps.resetHook(); } catch (e) {} }
        log('info', '执行浏览任务: ' + (item.desc || '(无描述)'));
        var ok = false;
        var t0 = Date.now();
        try {
            ok = deps.execute(item.btn, item.desc) !== false;
        } catch (e) {
            log('error', '任务执行异常（已隔离，继续队列）: ' + e);
            ok = false;
        }
        var cost = Date.now() - t0;
        var timeout = cfg.taskTimeoutMs || 0;
        if (timeout > 0 && cost > timeout) {
            log('warn', '任务耗时 ' + cost + 'ms 超过阈值 ' + timeout + 'ms（已记录，继续队列）');
        }
        if (ok) {
            rt.done++;
            rt.consecutiveFail = 0;
        } else {
            rt.failed++;
            // 【阻塞修复】超时任务不计入连续失败，避免一个慢任务触发全局熔断
            if (timeout <= 0 || cost <= timeout) rt.consecutiveFail++;
        }
        progress();
        return ok;
    }

    /**
     * 运行主循环
     * @returns {object} 统计结果
     */
    this.run = function () {
        rt.startedAt = Date.now();
        var maxRound = cfg.taskMaxRound || 80;
        var maxScroll = cfg.maxScroll || 40;
        var noNewThreshold = cfg.noNewThreshold || 4;
        var maxFail = cfg.maxConsecutiveFail || 5;
        var maxNav = cfg.maxNavCorrections || 6;

        log('info', '=== 任务循环启动 ===');
        while (rt.round < maxRound && !stopped()) {
            rt.round++;
            progress();

            if (timeUp()) { rt.reason = '达到单轮最大耗时'; break; }

            // 1) 页面状态导航修正（帖子详情页/第三方页未回任务列表时自动纠偏）
            rt.state = STATE.RECOVER;
            if (!deps.isInList()) {
                var recovered = false;
                if (deps.pageGuard) {
                    try { recovered = deps.pageGuard.correct() === true; }
                    catch (e) { log('error', '页面导航修正异常: ' + e); }
                } else {
                    try { recovered = deps.recover(); } catch (e) { log('error', '恢复异常: ' + e); }
                }
                if (!recovered) {
                    rt.failed++;
                    rt.consecutiveFail++;
                    rt.navCorrections++;
                    log('warn', '导航修正未回到任务列表（第 ' + rt.navCorrections + '/' + maxNav + ' 次）');
                    if (rt.navCorrections >= maxNav) { rt.reason = '导航修正耗尽'; break; }
                    if (deps.navWait) deps.navWait();
                    continue;
                }
                rt.consecutiveFail = 0;
                if (rt.navCorrections > 0) {
                    log('info', '导航修正成功，继续执行剩余任务（累计修正 ' + rt.navCorrections + ' 次）');
                }
            }

            // 2) 扫描 + 执行
            rt.state = STATE.SCAN;
            var items = scan();
            if (items.length > 0) {
                rt.noNewRounds = 0;
                rt.state = STATE.EXECUTE;
                for (var i = 0; i < items.length; i++) {
                    if (stopped()) break;
                    executeTask(items[i]);
                    if (rt.consecutiveFail >= maxFail) {
                        // 【规则】未完成任务时不提前结束：先尝试导航修正并继续队列
                        if (deps.hasPendingTasks && deps.hasPendingTasks(rt)) {
                            rt.navCorrections++;
                            log('warn', '连续失败但仍有未完成任务，触发导航修正（' +
                                rt.navCorrections + '/' + maxNav + '）');
                            if (rt.navCorrections >= maxNav) { rt.reason = '导航修正耗尽'; break; }
                            rt.consecutiveFail = 0; // 重置以允许继续执行下一项
                            if (deps.pageGuard) {
                                try { deps.pageGuard.correct(); } catch (e) {}
                            }
                            if (deps.navWait) deps.navWait();
                            continue;
                        }
                        rt.reason = '连续执行失败';
                        break;
                    }
                }
                if (rt.reason) break;
                continue; // 执行后屏幕变化，重新扫描
            }

            // 3) 无新任务 -> 滚动加载
            rt.state = STATE.SCROLL;
            rt.noNewRounds++;
            if (rt.noNewRounds >= noNewThreshold) { rt.reason = '连续无新任务，已到底'; break; }
            if (rt.scrollCount >= maxScroll) { rt.reason = '达到最大滚动次数'; break; }
            log('info', '无新任务，滚动加载（' + rt.scrollCount + '/' + maxScroll + '）');
            try { deps.scroll(); } catch (e) { log('error', '滚动异常: ' + e); }
            rt.scrollCount++;
        }

        if (!rt.reason) rt.reason = stopped() ? '收到停止信号' : '达到最大轮数';
        rt.state = STATE.DONE;
        log('info', '=== 任务循环结束: ' + rt.reason + ' ===');
        progress();

        return {
            total: rt.total, done: rt.done, skipped: rt.skipped,
            failed: rt.failed, rounds: rt.round, scrolls: rt.scrollCount,
            navCorrections: rt.navCorrections,
            reason: rt.reason,
        };
    };

    this.getState = function () { return rt; };
    this.STATE = STATE;
}

// 统一工厂导出，与项目其他模块一致（也便于 new-less 调用）
module.exports = function (deps) { return new TaskLoop(deps); };
