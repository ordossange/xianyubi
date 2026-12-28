/**
 * 截图权限与图像识别（参考已验证脚本的自动授权方案）
 *
 * 关键点：
 *   - 系统安全弹窗（MediaProjectionPermissionActivity）无障碍点不动，
 *     必须用 shell input tap 在弹窗出现瞬间点击；
 *   - 守候线程必须先于 requestScreenCapture 启动；
 *   - 红色「去完成」检测用于 WebView 读不到文字时的兜底。
 */
function ScreenCapture(runtime, global) {
    var self = this;
    var adapter = null;
    var common = null;
    var widget = null;
    var automator = null;
    var log = null;
    var config = null;

    this.init = function (deps) {
        adapter = deps.adapter; common = deps.common; widget = deps.widget;
        automator = deps.automator; log = deps.log; config = deps.config;
        return self;
    };

    this._safe = function (fn, fallback) { try { return fn(); } catch (e) { return fallback; } };

    // 【修复】缓存截图能力，避免每次入口判定都实际调用 captureScreen()。
    // 上一版 canCapture() 在 inTaskList()/findGoDoButtons() 的判定链里被高频调用，
    // 无截图权限时 captureScreen() 会抛异常并可能产生授权弹窗副作用，
    // 拖慢并干扰「进入任务列表」判定。改为一次性惰性探测 + 结果缓存。
    var _captureChecked = false;
    var _captureOK = false;

    this.canCapture = function () {
        if (_captureChecked) return _captureOK;
        var img = self._safe(function () { return images.captureScreen(); }, null);
        _captureChecked = true;
        _captureOK = !!img;
        if (img) self._safe(function () { img.recycle(); }, null);
        return _captureOK;
    };

    /** 权限状态变化时重置缓存（如 request() 成功后） */
    this.resetCaptureCache = function (value) {
        _captureChecked = true;
        _captureOK = value !== false;
    };

    this.authVisible = function () {
        var a = config.capture.auth;
        if (self._safe(function () { return id(a.resourceId).findOnce(); }, null)) return true;
        if (self._safe(function () { return id(a.titleId).findOnce(); }, null)) return true;
        return false;
    };

    /** 等待授权弹窗出现 */
    this.waitAuth = function (timeout) {
        var a = config.capture.auth;
        var start = Date.now();
        while (Date.now() - start < (timeout || a.waitDialogMs || 3500)) {
            if (self.authVisible()) return true;
            var vt = widget.visibleText();
            for (var i = 0; i < a.titleKeywords.length; i++) {
                if (vt.indexOf(a.titleKeywords[i]) >= 0) return true;
            }
            common.sleep(150, 100);
        }
        return false;
    };

    /** 点击授权弹窗「开始」 */
    this.clickAuthStart = function () {
        var a = config.capture.auth;
        // 首选 shell 底层点击
        automator.shellTap(a.startFallbackPoint);
        if (!self.authVisible()) {
            if (log) log.info('已点击「开始」，授权弹窗消失');
            return true;
        }
        // 兜底：无障碍点击 android:id/button1
        var btn = self._safe(function () { return id(a.startBtnId).findOnce(); }, null);
        if (btn) self._safe(function () { btn.click(); }, null);
        if (!btn) {
            var kws = a.startKeywords || [];
            for (var i = 0; i < kws.length; i++) {
                var el = widget.find(kws[i], 500);
                if (el) { automator.clickWidget(el); break; }
            }
        }
        common.sleep(500, 300);
        if (!self.authVisible()) {
            if (log) log.info('已通过无障碍点击「开始」，授权弹窗消失');
            return true;
        }
        return false;
    };

    /**
     * 申请截图权限（完整流程）
     * @returns {boolean}
     */
    this.request = function () {
        if (self.canCapture()) {
            if (log) log.info('截图权限已就绪');
            return true;
        }
        if (log) log.info('=== 前置步骤：申请屏幕捕获权限 ===');
        var a = config.capture.auth;
        var state = { clicked: false, done: false };

        // 守候线程必须先启动，抓住一闪而过的授权框
        var guard = null;
        try {
            guard = threads.start(function () {
                var deadline = Date.now() + (a.guardTimeoutMs || 10000);
                while (Date.now() < deadline && !state.done) {
                    var visible = false;
                    try {
                        if (packageName('com.android.systemui').text('开始').findOnce()
                            || id(a.resourceId).findOnce()) visible = true;
                    } catch (e) {}
                    if (visible) {
                        automator.shellTap(a.startFallbackPoint);
                        state.clicked = true;
                        if (log) log.info('守候线程点击了授权框「开始」');
                        state.done = true;
                        break;
                    }
                    sleep(150);
                }
                state.done = true;
            });
        } catch (e) {
            if (log) log.warn('守候线程启动失败: ' + e);
        }

        // 主线程触发授权框
        var ok = false;
        try { ok = images.requestScreenCapture(false); } catch (e) {
            try { ok = requestScreenCapture(false); } catch (e2) {
                if (log) log.warn('requestScreenCapture 异常: ' + e2);
            }
        }
        // 等待守候线程完成（不再固定 1.2 秒）
        var wait = Date.now() + 6000;
        while (Date.now() < wait && !state.clicked) common.sleep(200);
        if (guard) self._safe(function () { guard.interrupt(); }, null);

        // 申请后强制重新探测（清掉申请前的失败缓存）
        self.resetCaptureCache(false);
        if (self.canCapture()) { if (log) log.info('截图权限已就绪'); return true; }

        // 补点一次
        if (state.clicked || self.authVisible()) {
            self.clickAuthStart();
            common.sleep(800, 400);
        }
        self.resetCaptureCache(false);
        if (self.canCapture()) { if (log) log.info('截图权限已就绪'); return true; }

        if (log) log.warn('截图权限未自动获取。请在 AutoJs6 设置中开启「投影媒体权限/屏幕捕获」，或使用 Shizuku/root 后重试');
        return false;
    };

    /**
     * 检测屏幕右侧红色「去完成」按钮（返回伪元素数组）
     * @returns [{x,y,y1,y2,n,bounds(),click()}]
     */
    // 【阻塞修复】图像识别节流缓存：缓存上次结果，间隔内直接复用，
    // 避免多级返回/每轮判定时反复做 1080x2400 全屏逐像素扫描。
    var _goDoCache = { at: 0, result: [] };
    this.invalidateGoDo = function () { _goDoCache.at = 0; _goDoCache.result = []; };

    this.detectGoDo = function () {
        var g = config.capture.godo;
        // 默认关闭图像兜底：控件可读时绝不进入全屏扫描
        if (g.enabled === false) return [];
        var now = Date.now();
        var cd = g.cooldownMs || 3000;
        if (_goDoCache.at > 0 && (now - _goDoCache.at) < cd) {
            return _goDoCache.result;
        }
        var img = self._safe(function () { return images.captureScreen(); }, null);
        if (!img) return [];
        var w = img.getWidth(), h = img.getHeight();
        var x0 = Math.floor(w * g.xRatioMin);
        var rowxs = {};
        self._safe(function () {
            for (var y = 0; y < h; y++) {
                var xs = [];
                for (var x = x0; x < w; x++) {
                    var col = img.getPixel(x, y);
                    var r = (col >> 16) & 0xff, gg = (col >> 8) & 0xff, b = col & 0xff;
                    if (r > g.rMin && gg < g.gMax && b < g.bMax
                        && (r - gg) > g.minDiff && (r - b) > g.minDiff) xs.push(x);
                }
                if (xs.length >= g.minPixelsPerRow) rowxs[y] = xs;
            }
        }, '');
        self._safe(function () { img.recycle(); }, null);

        var ys = [];
        for (var k in rowxs) { if (Object.prototype.hasOwnProperty.call(rowxs, k)) ys.push(parseInt(k, 10)); }
        ys.sort(function (a, b) { return a - b; });
        var groups = [];
        if (ys.length) {
            var s = ys[0], p = ys[0];
            for (var i = 1; i < ys.length; i++) {
                if (ys[i] - p <= g.groupGapY) p = ys[i];
                else { groups.push([s, p]); s = ys[i]; p = ys[i]; }
            }
            groups.push([s, p]);
        }
        var res = [];
        for (var m = 0; m < groups.length; m++) {
            var a = groups[m][0], b2 = groups[m][1];
            var cxs = [];
            for (var y2 = a; y2 <= b2; y2++) {
                if (rowxs[y2]) cxs = cxs.concat(rowxs[y2]);
            }
            var cx = cxs.length
                ? Math.floor(cxs.reduce(function (s, x) { return s + x; }, 0) / cxs.length)
                : Math.floor((x0 + w) / 2);
            var cy = Math.floor((a + b2) / 2);
            (function (px, py, y1, y2, n) {
                var half = Math.max(adapter.distance(40), Math.floor((y2 - y1) / 2) + 14);
                res.push({
                    x: px, y: py, y1: y1, y2: y2, n: n,
                    bounds: function () {
                        return {
                            left: px - g.fakeBtnHalfWidth, top: py - half,
                            right: px + g.fakeBtnHalfWidth, bottom: py + half,
                            centerX: function () { return px; },
                            centerY: function () { return py; },
                            width: function () { return g.fakeBtnHalfWidth * 2; },
                            height: function () { return half * 2; },
                        };
                    },
                    click: function () { automator.clickPoint({ x: px, y: py, absolute: true }, 500); },
                });
            })(cx, cy, a, b2, cxs.length);
        }
        _goDoCache.at = Date.now();
        _goDoCache.result = res;
        return res;
    };
}

module.exports = function (runtime, global) { return new ScreenCapture(runtime, global); };
