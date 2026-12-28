/**
 * SwipeGuard - 滑动页面白名单与安全轨迹守门
 *
 * 【解决两类问题】
 *   1. 系统手势误触发：向下滑动起点/终点落入屏幕顶部边缘（通知栏下拉区）
 *      或底部边缘（系统导航手势区）时，会拉出通知栏/任务栏。
 *      -> 所有滑动轨迹强制钳制在安全内容区 [safeTop, safeBottom]，
 *         且禁止在顶部安全区以上起手向下滑。
 *   2. 滑动发生位置错误：
 *      - 任务列表页禁止上下滑动（不得在列表上滚动模拟浏览）；
 *      - 帖子详情页、商品详情页禁止上下滑动；
 *      - 仅当「已通过 isBrowseTask 判定为浏览类任务」且「当前处于浏览目标页」时才允许滑动。
 *
 * 依赖（deps）：config, widget, automator, log
 */
function SwipeGuard(deps) {
    var self = this;
    var cfg = deps.config || {};
    var widget = deps.widget;
    var automator = deps.automator;
    var log = deps.log;

    var sc = cfg.swipe || {};
    var seq = 0;
    var stats = { checks: 0, allowed: 0, denied: 0, clamped: 0, byReason: {} };

    function trace(event, data) {
        var d = data || {};
        var parts = ['[SWIPE T' + seq + ']', event];
        for (var k in d) {
            if (Object.prototype.hasOwnProperty.call(d, k)) parts.push(k + '=' + d[k]);
        }
        var line = parts.join(' ');
        if (log) log.info(line);
        return line;
    }

    function deny(reason, extra) {
        stats.denied++;
        stats.byReason[reason] = (stats.byReason[reason] || 0) + 1;
        trace('deny', { reason: reason, extra: extra || '' });
        return false;
    }

    /** 页面分类：foreign / task_list / post_detail / product_detail / browse_target */
    this.classifyPage = function () {
        if (automator && automator.isXianyu && !automator.isXianyu()) return 'foreign';
        var vt = widget && widget.visibleText ? widget.visibleText() : '';
        var listKeys = (cfg.navigation && cfg.navigation.taskListKeywords) || ['去完成', '领取奖励'];
        for (var i = 0; i < listKeys.length; i++) {
            if (vt.indexOf(listKeys[i]) >= 0) return 'task_list';
        }
        var postKeys = (cfg.navigation && cfg.navigation.postDetailKeywords) || [];
        for (var j = 0; j < postKeys.length; j++) {
            if (vt.indexOf(postKeys[j]) >= 0) return 'post_detail';
        }
        var prodKeys = sc.productKeywords ||
            ['加入购物车', '立即购买', '宝贝详情', '商品详情', '选规格', '店铺', '评价', '加入闲鱼'];
        for (var k = 0; k < prodKeys.length; k++) {
            if (vt.indexOf(prodKeys[k]) >= 0) return 'product_detail';
        }
        return 'browse_target';
    };

    /** 是否允许当前页面滑动（浏览类任务 + 浏览目标页） */
    this.allowSwipe = function (desc, isBrowseTask) {
        seq++;
        stats.checks++;
        if (automator && automator.isXianyu && !automator.isXianyu()) {
            return deny('foreign_app', automator.foregroundPackage ? automator.foregroundPackage() : '');
        }
        if (isBrowseTask && isBrowseTask(desc) === false) return deny('not_browse_task');
        var page = self.classifyPage();
        if (page === 'task_list') return deny('on_task_list');
        if (page === 'post_detail') return deny('on_post_detail');
        if (page === 'product_detail') return deny('on_product_detail');
        stats.allowed++;
        trace('allow', { page: page, desc: (desc || '').substring(0, 40) });
        return true;
    };

    /** 安全区上下界（真实屏幕像素） */
    this.safeBounds = function (h) {
        var topRatio = sc.safeTopRatio || 0.22;   // 顶部 22% 禁滑（避免拉出通知栏）
        var botRatio = sc.safeBottomRatio || 0.88; // 底部 12% 禁滑（避免系统导航手势）
        return {
            top: Math.round(h * topRatio),
            bottom: Math.round(h * botRatio),
        };
    };

    /**
     * 生成安全滑动路径：起点与终点均在安全区内，且保持最小滑动距离
     * @returns {fromY, toY} 真实屏幕坐标
     */
    this.safePath = function (fromY, toY, h) {
        var b = self.safeBounds(h);
        var minDist = Math.round(h * (sc.minSwipeRatio || 0.12));
        var f = Math.max(b.top, Math.min(b.bottom, Math.round(fromY)));
        var t = Math.max(b.top, Math.min(b.bottom, Math.round(toY)));
        if (f !== Math.round(fromY) || t !== Math.round(toY)) stats.clamped++;
        // 距离过小则按方向补足，保证是页面内有效滚动
        if (Math.abs(f - t) < minDist) {
            if (f >= t) t = Math.max(b.top, f - minDist);
            else f = Math.min(b.bottom, t + minDist);
        }
        trace('path', { fromY: f, toY: t, safeTop: b.top, safeBottom: b.bottom });
        return { fromY: f, toY: t };
    };

    this.getStats = function () { return stats; };
}

module.exports = function (deps) { return new SwipeGuard(deps); };
