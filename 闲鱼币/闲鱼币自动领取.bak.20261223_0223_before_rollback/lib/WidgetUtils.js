/**
 * 控件查找工具（参考 AutoScriptBase WidgetUtils）
 * 统一封装 text/desc/id/class/resource-id 查找，带超时轮询；
 * 所有 API 调用都做兼容判断，避免不同 AutoJs 版本 API 差异导致脚本崩溃。
 */
function WidgetUtils(runtime, global) {
    var self = this;
    var common = null;
    var log = null;

    this.init = function (deps) {
        common = deps.common;
        log = deps.log;
        return self;
    };

    this._safe = function (fn, fallback) {
        try { return fn(); } catch (e) { return fallback; }
    };

    this.text = function (kw, timeout) {
        return self._wait(function () {
            return self._safe(function () { return textContains(kw).findOnce(); }, null)
                || self._safe(function () { return text(kw).findOnce(); }, null);
        }, timeout);
    };

    this.desc = function (kw, timeout) {
        return self._wait(function () {
            return self._safe(function () { return descContains(kw).findOnce(); }, null)
                || self._safe(function () { return desc(kw).findOnce(); }, null);
        }, timeout);
    };

    this.id = function (idStr, timeout) {
        return self._wait(function () {
            return self._safe(function () { return id(idStr).findOnce(); }, null);
        }, timeout);
    };

    this.find = function (kw, timeout) {
        return self.text(kw, timeout) || self.desc(kw, timeout);
    };

    this._wait = function (finder, timeout) {
        var t = timeout || 0;
        if (t <= 0) return finder();
        var start = Date.now();
        while (Date.now() - start < t) {
            var el = finder();
            if (el) return el;
            common.sleep(200);
        }
        return null;
    };

    /** 查找第一个匹配任一关键词的控件 */
    this.findAny = function (keywords, timeout) {
        for (var i = 0; i < keywords.length; i++) {
            var el = self.find(keywords[i], timeout);
            if (el) return el;
        }
        return null;
    };

    /** 点击第一个匹配任一关键词的控件，返回命中的关键词 */
    this.clickAny = function (keywords, timeout) {
        for (var i = 0; i < keywords.length; i++) {
            var el = self.find(keywords[i], timeout);
            if (el) {
                var ok = self._safe(function () { el.click(); return true; }, false);
                if (ok) {
                    common.sleep(300, 200);
                    return keywords[i];
                }
            }
        }
        return null;
    };

    /** 一次性收集当前屏幕所有可见文本（text + desc），用于弹窗/页面判断 */
    this.visibleText = function () {
        var s = '';
        var all = self._safe(function () { return selector().find(); }, null);
        if (!all) return s;
        self._safe(function () {
            for (var i = 0; i < all.size(); i++) {
                var el = all.get(i);
                var t = self._safe(function () { return (el.text() || '').trim(); }, '');
                var d = self._safe(function () { return (el.desc() || '').trim(); }, '');
                if (t) s += ' ' + t;
                if (d) s += ' ' + d;
            }
        }, '');
        return s;
    };

    /**
     * 收集带坐标的文本节点，供「同行描述匹配」使用
     * @returns [{t,d,y,xLeft,xRight,cls,clickable}]
     */
    this.collectNodes = function () {
        var arr = [];
        var all = self._safe(function () { return selector().find(); }, null);
        if (!all) return arr;
        self._safe(function () {
            for (var i = 0; i < all.size(); i++) {
                var el = all.get(i);
                var t = self._safe(function () { return (el.text() || '').trim(); }, '');
                var d = self._safe(function () { return (el.desc() || '').trim(); }, '');
                if (!t && !d) continue;
                var b = self._safe(function () { return el.bounds(); }, null);
                if (!b) continue;
                var w = self._safe(function () { return b.width(); }, 0);
                var h = self._safe(function () { return b.height(); }, 0);
                if (w <= 0 || h <= 0) continue;
                arr.push({
                    t: t, d: d,
                    y: self._safe(function () { return b.centerY(); }, 0),
                    xLeft: self._safe(function () { return b.left; }, 0),
                    xRight: self._safe(function () { return b.right; }, 0),
                    cls: self._safe(function () { return el.className(); }, ''),
                    clickable: self._safe(function () { return el.clickable(); }, false),
                });
            }
        }, '');
        return arr;
    };

    /**
     * 按文本定向收集按钮，返回与 ScreenCapture.detectGoDo() 同构的伪元素。
     *
     * 【修复说明】上一版用 collectNodes() 全树 selector().find() 枚举，
     * WebView 任务列表节点多时极慢，且强制 clickable===true 会把
     * 点击由父容器代理的「去完成」TextView 过滤掉，导致 inTaskList()
     * 判定失败 → enterTaskList() 误判入口不可用。这里改为定向查询，
     * 不要求 clickable（点击失败自动回退坐标），兼顾速度与兼容性。
     *
     * @returns [{x,y,bounds(),click(),_source:'widget'}]
     */
    this.findAllByText = function (keyword) {
        var res = [];
        var els = self._safe(function () { return text(keyword).find(); }, null);
        if (!els) els = self._safe(function () { return desc(keyword).find(); }, null);
        if (!els) return res;
        var size = self._safe(function () { return els.size(); }, 0);
        for (var i = 0; i < size; i++) {
            (function (el) {
                var b = self._safe(function () { return el.bounds(); }, null);
                if (!b) return;
                var x = Math.round(self._safe(function () { return b.centerX(); }, 0));
                var y = Math.round(self._safe(function () { return b.centerY(); }, 0));
                var l = self._safe(function () { return b.left; }, x - 40);
                var r = self._safe(function () { return b.right; }, x + 40);
                var t = self._safe(function () { return b.top; }, y - 24);
                var bt = self._safe(function () { return b.bottom; }, y + 24);
                res.push({
                    x: x, y: y,
                    bounds: function () {
                        return {
                            left: l, top: t, right: r, bottom: bt,
                            centerX: function () { return x; },
                            centerY: function () { return y; },
                            width: function () { return r - l; },
                            height: function () { return bt - t; },
                        };
                    },
                    click: function () {
                        var ok = self._safe(function () { el.click(); return true; }, false);
                        if (!ok) click(x, y);
                        return true;
                    },
                    _source: 'widget',
                });
            })(els.get(i));
        }
        return res;
    };

    /** 兼容旧调用名 */
    this.findAllClickableByText = function (keyword) {
        return self.findAllByText(keyword);
    };

    /** 取某个按钮同行左侧描述文本 */
    this.rowDesc = function (nodes, centerY, leftX, tolerance) {
        var parts = [];
        var tol = tolerance || 80;
        for (var i = 0; i < nodes.length; i++) {
            var n = nodes[i];
            if (n.t === '去完成') continue;
            if (Math.abs(n.y - centerY) < tol && n.xRight <= leftX + 12) {
                if (n.t) parts.push(n.t);
                if (n.d) parts.push(n.d);
            }
        }
        return parts.join(' ');
    };

    /** 控件是否存在（立即，不等待） */
    this.exists = function (kw) {
        return !!(self.text(kw, 0) || self.desc(kw, 0));
    };

    /** 等待控件消失 */
    this.waitGone = function (kw, timeout) {
        var start = Date.now();
        while (Date.now() - start < (timeout || 2000)) {
            if (!self.exists(kw)) return true;
            common.sleep(200);
        }
        return false;
    };
}

module.exports = function (runtime, global) { return new WidgetUtils(runtime, global); };
