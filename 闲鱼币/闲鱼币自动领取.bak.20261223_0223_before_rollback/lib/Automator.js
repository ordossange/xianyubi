/**
 * 自动化操作封装：点击 / 滑动 / 返回 / 应用切换
 *
 * 兼容策略（Android 7.0+）：
 *   1. 控件点击优先（无障碍）；
 *   2. 坐标点击经 DeviceAdapter 换算，带前台包名保护；
 *   3. shell input tap 作为系统安全弹窗的兜底（需 Shizuku/root）；
 *   4. 返回区分「闲鱼内 / 第三方 / 淘宝系双击退出」。
 */
function Automator(runtime, global) {
    var self = this;
    var adapter = null;
    var common = null;
    var widget = null;
    var log = null;
    var config = null;

    this.init = function (deps) {
        adapter = deps.adapter; common = deps.common; widget = deps.widget;
        log = deps.log; config = deps.config;
        return self;
    };

    this._safe = function (fn, fallback) { try { return fn(); } catch (e) { return fallback; } };

    /** 前台包名（只读，兼容多种 API） */
    this.foregroundPackage = function () {
        var p = self._safe(function () {
            var v = device.getCurrentPackageName;
            if (typeof v === 'function') v = v.call(device);
            return v;
        }, '');
        if (!p) p = self._safe(function () { return currentPackage(); }, '');
        return p ? String(p).toLowerCase() : '';
    };

    this.currentActivity = function () {
        return self._safe(function () { return (device.getCurrentActivity() || '').toLowerCase(); }, '');
    };

    this.isXianyu = function () {
        var act = self.currentActivity();
        var kws = config.app.activityKeywords || [];
        for (var i = 0; i < kws.length; i++) {
            if (act.indexOf(kws[i]) >= 0) return true;
        }
        var pkg = self.foregroundPackage();
        if (pkg && pkg.indexOf(config.app.packageName) >= 0) return true;
        return false;
    };

    /** 坐标点击（自动换算 + 前台保护） */
    this.clickPoint = function (p, delay, allowNonApp) {
        var pt = adapter.point(p);
        var pkg = self.foregroundPackage();
        if (!allowNonApp && pkg && !self.isXianyu()) {
            var sys = pkg.indexOf('systemui') >= 0 || pkg.indexOf('chooser') >= 0
                    || pkg.indexOf('resolver') >= 0 || pkg.indexOf('launcher') >= 0
                    || pkg.indexOf('permission') >= 0;
            if (!sys) {
                if (log) log.warn('坐标点击被拦截：前台=' + pkg + ' 点(' + pt.x + ',' + pt.y + ')');
                return false;
            }
        }
        self._safe(function () { click(pt.x, pt.y); }, null);
        common.sleep(delay || 600, 200);
        return true;
    };

    /** 控件点击 */
    this.clickWidget = function (el, delay) {
        if (!el) return false;
        var ok = self._safe(function () { el.click(); return true; }, false);
        if (ok) common.sleep(delay || 500, 200);
        return ok;
    };

    /** shell 底层点击（系统安全弹窗兜底） */
    this.shellTap = function (p) {
        var pt = adapter.point(p);
        var r = self._safe(function () { return shell('input tap ' + pt.x + ' ' + pt.y, false); }, null);
        if (log) log.debug('shell tap(' + pt.x + ',' + pt.y + ') code=' + (r && r.code));
        common.sleep(500, 300);
        return true;
    };

    /** 滑动（坐标自动换算） */
    this.swipe = function (fromX, fromY, toX, toY, duration) {
        var a = adapter.point({ x: fromX, y: fromY });
        var b = adapter.point({ x: toX, y: toY });
        self._safe(function () { swipe(a.x, a.y, b.x, b.y, duration || 400); }, null);
        common.sleep(500, 300);
    };

    /**
     * 【新增】绝对坐标滑动（不再经 adapter.point 二次缩放），
     * 用于已按真实屏幕尺寸计算并钳制到安全区的浏览滑动，
     * 避免不同分辨率手机上滑动点越界触发系统手势。
     */
    this.swipeAbs = function (fromX, fromY, toX, toY, duration) {
        self._safe(function () {
            swipe(Math.round(fromX), Math.round(fromY),
                  Math.round(toX), Math.round(toY), duration || 400);
        }, null);
        common.sleep(500, 300);
    };

    this.back = function (delay) {
        self._safe(function () { back(); }, null);
        common.sleep(delay || config.schedule.backDelay || 550, 200);
    };

    this.home = function () {
        self._safe(function () { home(); }, null);
        common.sleep(400, 300);
    };

    this.launchApp = function () {
        self._safe(function () { app.launch(config.app.packageName); }, null);
        common.sleep(1800, 1000);
    };

    /**
     * 多级返回：区分第三方 App / 闲鱼内 / 淘宝系双击退出
     * @returns {boolean} 是否已到达目标（由 checker 判断）
     */
    this.multiBack = function (checker, maxAttempts) {
        var attempts = maxAttempts || 6;
        var tps = config.keywords.taobaoPackages || [];
        for (var i = 0; i < attempts; i++) {
            if (checker()) return true;
            // 【阻塞修复】先判包名：只有淘宝系才需要读全树文本判断「再按一次返回键」，
            // 避免每次返回都做一次 selector().find() 全树遍历。
            var pkg = self.foregroundPackage();
            var taobao = false;
            for (var k = 0; k < tps.length; k++) {
                if (pkg.indexOf(tps[k]) >= 0) { taobao = true; break; }
            }
            self.back();
            if (taobao) {
                var vt = widget.visibleText();
                var prompts = config.keywords.doubleBackPrompt || [];
                for (var j = 0; j < prompts.length; j++) {
                    if (vt.indexOf(prompts[j]) >= 0) {
                        self.back(300); // 再按一次才真正退出
                        break;
                    }
                }
            }
            if (checker()) return true;
        }
        return checker();
    };
}

module.exports = function (runtime, global) { return new Automator(runtime, global); };
