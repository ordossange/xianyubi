/**
 * PopupCloser - 弹窗检测与自动关闭（OCR 优先 + 控件精确定位 + 误判防护 + 重试降级）
 *
 * 【设计目标】
 *   1. 不同弹窗样式：右上角 X / 关闭、底部按钮栏、中部弹窗按钮，多区域依次识别；
 *   2. 识别准确率：OCR 置信度阈值 + 几何约束 + 禁止词黑名单；
 *   3. 误判防护：绝不点 AutoJs6 界面、绝不点正文长文本、绝不点禁止词；
 *   4. 重试策略：控件层 -> OCR 层逐级降级，同级有限重试 + 退避，点击后校验效果；
 *   5. 日志可追溯：每次「检测/决策/点击/结果」产生一条带 traceId 的结构化日志，
 *      与操作一一对应（分辨率为参考分辨率换算后的实际坐标）。
 *
 * 依赖（deps）：
 *   config, widget, automator, capture, adapter, log, scheduler,
 *   ocrFind(regionName, keywords) -> [{x,y,score,text}]  （可选，由宿主注入 OCR 能力）
 */
function PopupCloser(deps) {
    var self = this;
    var cfg = deps.config || {};
    var widget = deps.widget;
    var automator = deps.automator;
    var adapter = deps.adapter;
    var log = deps.log;
    var scheduler = deps.scheduler;
    var ocrFind = deps.ocrFind;
    var common = deps.common;
    var onClick = deps.onClick; // 可选钩子：点击发生时的通知（测试/扩展用）

    var traceSeq = 0;
    var traceId = '';
    var keywordCounts = {};

    function trace(event, data) {
        var d = data || {};
        var parts = ['[POPUP ' + traceId + ']', event];
        for (var k in d) {
            if (Object.prototype.hasOwnProperty.call(d, k)) parts.push(k + '=' + d[k]);
        }
        var line = parts.join(' ');
        if (log) log.info(line);
        return line;
    }

    this.beginTrace = function () {
        traceSeq++;
        traceId = 'T' + traceSeq;
        return traceId;
    };
    this.resetCounts = function () { keywordCounts = {}; };
    this.getTraceId = function () { return traceId; };

    function safeForeground() {
        var pkg = automator && automator.foregroundPackage
            ? automator.foregroundPackage() : '';
        return !(pkg && pkg.indexOf('autojs') >= 0);
    }

    function forbiddenHit(text) {
        var list = cfg.popup.forbidden || [];
        for (var i = 0; i < list.length; i++) {
            if (text.indexOf(list[i]) >= 0) return list[i];
        }
        return null;
    }

    /** 几何防误判：按钮不能是正文长条，尺寸需在合理范围 */
    function validGeometry(b) {
        var o = cfg.popup.ocr || {};
        var w = b.width(), h = b.height();
        if (w <= 0 || h <= 0) return false;
        var sx = adapter ? adapter.scaleX : 1;
        var sy = adapter ? adapter.scaleY : 1;
        if (w > (o.maxBtnWidth || 420) * sx) return false;
        if (h > (o.maxBtnHeight || 160) * sy) return false;
        // 过滤高宽比极端的文本行（如整段正文）
        if (w / h > 12) return false;
        return true;
    }

    /** L1 控件精确定位：只认短文本 + 独立按钮，不做全文 indexOf 匹配 */
    function findWidgetButton() {
        var groups = [cfg.popup.close || [], cfg.popup.confirm || []];
        for (var g = 0; g < groups.length; g++) {
            for (var j = 0; j < groups[g].length; j++) {
                var kw = groups[g][j];
                if (forbiddenHit(kw)) {
                    trace('skip_forbidden_keyword', { kw: kw });
                    continue;
                }
                var nodes = widget.findAllByText ? widget.findAllByText(kw) : [];
                for (var n = 0; n < nodes.length; n++) {
                    var node = nodes[n];
                    var b = node.bounds();
                    if (!validGeometry(b)) {
                        trace('reject_geometry', { kw: kw, w: Math.round(b.width()), h: Math.round(b.height()) });
                        continue;
                    }
                    return { kw: kw, x: node.x, y: node.y, source: 'widget', score: 1, click: node.click };
                }
            }
        }
        return null;
    }

    /** L2 OCR 区域识别：按区域权重依次识别，取置信度最高的合法命中 */
    function findOcrButton() {
        var o = cfg.popup.ocr || {};
        if (!ocrFind || o.enabled === false) return null;
        var keys = o.closeKeywords || [];
        var regions = o.regions || {};
        // 按 weight 降序
        var names = [];
        for (var rn in regions) {
            if (Object.prototype.hasOwnProperty.call(regions, rn)) names.push(rn);
        }
        names.sort(function (a, b) { return (regions[b].weight || 0) - (regions[a].weight || 0); });

        var best = null;
        for (var i = 0; i < names.length; i++) {
            var rname = names[i];
            var results = null;
            try { results = ocrFind(rname, keys); } catch (e) {
                trace('ocr_error', { region: rname, err: String(e) });
            }
            if (!results || !results.length) {
                trace('ocr_scan', { region: rname, hits: 0 });
                continue;
            }
            trace('ocr_scan', { region: rname, hits: results.length });
            for (var r = 0; r < results.length; r++) {
                var item = results[r];
                var score = typeof item.score === 'number' ? item.score : 0;
                var text = item.text || '';
                if (score < (o.minConfidence || 0.6)) {
                    trace('reject_low_confidence', { region: rname, text: text, score: score });
                    continue;
                }
                if (forbiddenHit(text)) {
                    trace('reject_forbidden', { region: rname, text: text });
                    continue;
                }
                if (text.length > 8) {
                    trace('reject_long_text', { region: rname, text: text });
                    continue;
                }
                // OCR 提供尺寸时做几何校验（避免识别到正文长条）
                var ocrCfg = cfg.popup.ocr || {};
                if (item.width > 0 && item.height > 0) {
                    var sx = adapter ? adapter.scaleX : 1, sy = adapter ? adapter.scaleY : 1;
                    if (item.width > (ocrCfg.maxBtnWidth || 420) * sx ||
                        item.height > (ocrCfg.maxBtnHeight || 160) * sy ||
                        item.width / item.height > 12) {
                        trace('reject_ocr_geometry', { region: rname, text: text,
                            w: Math.round(item.width), h: Math.round(item.height) });
                        continue;
                    }
                }
                if (!best || score > best.score) {
                    best = {
                        kw: text, x: item.x, y: item.y, source: 'ocr:' + rname,
                        score: score, region: rname,
                        click: function () { click(item.x, item.y); },
                    };
                }
            }
            if (best) break; // 高权重区域已命中，不再扫低权重
        }
        return best;
    }

    /** 点击后校验：画面文本是否变化（变化视为关闭生效） */
    function clickEffective(beforeText) {
        var o = cfg.popup.ocr || {};
        if (o.verifyAfterClick === false) return true;
        try {
            if (widget && widget.visibleText) {
                var after = widget.visibleText();
                return after !== beforeText;
            }
        } catch (e) {}
        return true;
    }

    /**
     * 关闭一轮弹窗（对外主入口）
     * @returns {object} {closed, traceId, actions:[...]}
     */
    this.close = function (maxRound) {
        self.beginTrace();
        var actions = [];
        var rounds = maxRound || (cfg.popup.maxRound || 3);
        var o = cfg.popup.ocr || {};
        var maxRetry = o.maxRetryPerLevel || 2;
        var backoff = o.retryBackoffMs || 300;

        trace('begin', { rounds: rounds, foreground: automator && automator.foregroundPackage ? automator.foregroundPackage() : 'unknown' });
        for (var i = 0; i < rounds; i++) {
            if (scheduler && scheduler.shouldStop()) { trace('abort_stop_signal'); break; }
            if (!safeForeground()) { trace('abort_foreground_autojs'); break; }

            var beforeText = widget && widget.visibleText ? widget.visibleText() : '';
            if (!beforeText) { trace('no_popup_text'); break; }

            // 逐级降级：控件 -> OCR
            var btn = findWidgetButton();
            if (btn) trace('detect', { level: 'widget', kw: btn.kw, x: btn.x, y: btn.y });
            else {
                btn = findOcrButton();
                if (btn) trace('detect', { level: btn.source, kw: btn.kw,
                    score: btn.score, x: btn.x, y: btn.y });
            }
            if (!btn) { trace('no_close_button', { round: i + 1 }); break; }

            // 同一关键词点击次数限制
            keywordCounts[btn.kw] = (keywordCounts[btn.kw] || 0) + 1;
            if (keywordCounts[btn.kw] > (cfg.popup.maxSameKeyword || 4)) {
                trace('abort_keyword_limit', { kw: btn.kw });
                break;
            }

            // 点击 + 有限重试
            var ok = false;
            for (var r = 0; r < maxRetry; r++) {
                trace('click', { level: btn.source, kw: btn.kw, x: btn.x, y: btn.y, attempt: r + 1 });
                if (onClick) { try { onClick(btn); } catch (e) {} }
                try { btn.click(); } catch (e) {
                    trace('click_error', { err: String(e) });
                }
                if (common && common.sleep) common.sleep(backoff, 100);
                else if (typeof sleep !== 'undefined') sleep(backoff);
                ok = clickEffective(beforeText);
                trace('click_result', { effective: ok, attempt: r + 1 });
                if (ok) break;
                backoff *= 2;
            }
            actions.push({ level: btn.source, kw: btn.kw, x: btn.x, y: btn.y, effective: ok });
            if (!ok) { trace('abort_no_effect', { kw: btn.kw }); break; }
        }
        var effective = false;
        for (var a = 0; a < actions.length; a++) {
            if (actions[a].effective) { effective = true; break; }
        }
        trace('end', { closed: effective, actions: actions.length });
        return { closed: effective, traceId: traceId, actions: actions };
    };
}

module.exports = function (deps) { return new PopupCloser(deps); };
