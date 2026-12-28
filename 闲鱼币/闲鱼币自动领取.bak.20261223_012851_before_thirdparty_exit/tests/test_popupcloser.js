/**
 * PopupCloser 弹窗检测与自动关闭单元测试
 */
var PC = require('./core/PopupCloser.js');

function ok(name, cond, extra) {
    if (cond) print('PASS popup: ' + name);
    else print('FAIL popup: ' + name + (extra !== undefined ? ' -> ' + extra : ''));
}

function baseCfg() {
    return {
        popup: {
            close: ['关闭', '跳过'],
            confirm: ['知道了'],
            forbidden: ['取消', '停止', '确认收货', '购买'],
            maxRound: 3,
            maxSameKeyword: 4,
            ocr: {
                enabled: true, minConfidence: 0.6, maxRetryPerLevel: 2,
                retryBackoffMs: 10,
                closeKeywords: ['关闭', '×', '跳过', '知道了'],
                regions: {
                    topRight: { x: 850, y: 0, w: 230, h: 420, weight: 3 },
                    bottomBar: { x: 0, y: 1900, w: 1080, h: 500, weight: 2 },
                },
                maxBtnWidth: 420, maxBtnHeight: 160,
                verifyAfterClick: true,
            },
        },
    };
}

function mkBtn(kw, x, y, w, h) {
    return {
        x: x, y: y, _source: 'widget',
        bounds: function () {
            return {
                width: function () { return w; }, height: function () { return h; },
                centerX: function () { return x; }, centerY: function () { return y; },
            };
        },
        click: function () {},
    };
}

function makeDeps(overrides) {
    var logs = [];
    var d = {
        config: baseCfg(),
        widget: {
            visibleText: function () { return '弹窗内容'; },
            findAllByText: function () { return []; },
        },
        automator: { foregroundPackage: function () { return 'com.taobao.idlefish'; } },
        adapter: { scaleX: 1, scaleY: 1 },
        common: { sleep: function () {} },
        log: { info: function (s) { logs.push(s); }, warn: function (s) { logs.push(s); } },
        scheduler: { shouldStop: function () { return false; } },
        ocrFind: null,
        _logs: logs,
    };
    for (var k in overrides) d[k] = overrides[k];
    return d;
}

/* 1) 控件精确定位 + 几何合法 */
(function () {
    var d = makeDeps({
        widget: {
            visibleText: function () { return '权益弹窗 关闭'; },
            findAllByText: function (k) {
                if (k !== '关闭') return [];
                var b = mkBtn('关闭', 980, 120, 80, 60);
                b.click = function () { d.widget.visibleText = function () { return '主页面'; }; };
                return [b];
            },
        },
    });
    var r = PC(d).close();
    ok('控件关闭命中', r.closed === true && r.actions[0].level === 'widget', JSON.stringify(r.actions));
})();

/* 2) 正文长条几何被拒 */
(function () {
    var d = makeDeps({
        widget: {
            visibleText: function () { return '关闭'; },
            findAllByText: function (k) { return k === '关闭' ? [mkBtn('关闭', 500, 500, 900, 40)] : []; },
        },
    });
    var r = PC(d).close();
    ok('正文长条被几何拒绝', r.closed === false, JSON.stringify(r.actions));
})();

/* 3) OCR 多区域识别：右上角低置信度被拒，底部栏高置信度命中 */
(function () {
    var d = makeDeps({
        onClick: function () { d.widget.visibleText = function () { return '主页面'; }; },
        ocrFind: function (region) {
            if (region === 'topRight') return [{ x: 980, y: 100, text: '关闭', score: 0.4, width: 60, height: 50 }];
            if (region === 'bottomBar') return [{ x: 540, y: 2100, text: '知道了', score: 0.92, width: 180, height: 70 }];
            return [];
        },
    });
    var r = PC(d).close();
    ok('OCR低置信度被拒', d._logs.join('\n').indexOf('reject_low_confidence') >= 0);
    ok('OCR次区域命中', r.closed === true && r.actions[0].level.indexOf('ocr:bottomBar') >= 0,
       JSON.stringify(r.actions));
    ok('OCR坐标正确', r.actions[0].x === 540 && r.actions[0].y === 2100);
})();

/* 4) 禁止词防护：识别到「取消」绝不点击 */
(function () {
    var d = makeDeps({
        ocrFind: function () { return [{ x: 300, y: 2100, text: '取消', score: 0.99, width: 120, height: 60 }]; },
    });
    var r = PC(d).close();
    ok('禁止词不点击', r.closed === false, JSON.stringify(r.actions));
})();

/* 5) 前台保护：AutoJs6 界面绝不点击 */
(function () {
    var d = makeDeps({
        automator: { foregroundPackage: function () { return 'org.autojs.autojs6'; } },
        widget: {
            visibleText: function () { return '关闭'; },
            findAllByText: function (k) { return [mkBtn(k, 980, 120, 80, 60)]; },
        },
    });
    var r = PC(d).close();
    ok('前台保护生效', r.closed === false && d._logs.join('\n').indexOf('abort_foreground_autojs') >= 0);
})();

/* 6) 重试策略：点击无效时重试 maxRetryPerLevel 次并退避 */
(function () {
    var clicks = 0;
    var d = makeDeps({
        widget: {
            visibleText: function () { return '不变'; },
            findAllByText: function (k) {
                return [mkBtn(k, 980, 120, 80, 60)];
            },
        },
    });
    var orig = d.widget.findAllByText;
    d.widget.findAllByText = function (k) {
        var b = orig(k)[0];
        b.click = function () { clicks++; };
        return [b];
    };
    var r = PC(d).close();
    ok('无效点击按上限重试', clicks === 2, clicks);
    ok('记录无效果中止', d._logs.join('\n').indexOf('abort_no_effect') >= 0);
})();

/* 7) 日志与操作一一对应（traceId + click 记录数 = 点击次数） */
(function () {
    var clicks = 0;
    var d = makeDeps({
        widget: {
            visibleText: function () { return '关闭'; },
            findAllByText: function (k) {
                var b = mkBtn(k, 980, 120, 80, 60);
                b.click = function () { clicks++; d.widget.visibleText = function () { return '已关闭'; }; };
                return [b];
            },
        },
    });
    var r = PC(d).close();
    var logs = d._logs.join('\n');
    var clickLines = d._logs.filter(function (l) { return l.indexOf('] click ') >= 0; }).length;
    var resultLines = d._logs.filter(function (l) { return l.indexOf('] click_result ') >= 0; }).length;
    ok('traceId 唯一贯穿', logs.indexOf('[POPUP ' + r.traceId + '] begin') >= 0 &&
       logs.indexOf('[POPUP ' + r.traceId + '] end') >= 0, r.traceId);
    ok('click日志数=实际点击数', clickLines === clicks && resultLines === clicks, clickLines + '/' + clicks);
})();
