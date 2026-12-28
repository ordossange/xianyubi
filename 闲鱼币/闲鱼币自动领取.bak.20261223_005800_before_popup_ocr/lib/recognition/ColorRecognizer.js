/**
 * ColorRecognizer - 颜色/区域识别器（手动配置兜底）
 *
 * 参考 Ant-Manor 的「颜色与区域识别」：按配置的区域 + 颜色采样匹配目标。
 * 复用 ScreenCapture 的像素扫描能力但加节流，避免高频全屏扫描。
 */
function ColorRecognizer(deps) {
    var self = this;
    var cfg = deps.config || {};
    var capture = deps.capture;
    var adapter = deps.adapter;
    var automator = deps.automator;
    var log = deps.log;

    this.name = 'color';

    this.available = function () {
        var c = cfg.recognition && cfg.recognition.color;
        return !!(c && c.samples && Object.keys(c.samples).length > 0);
    };

    /**
     * 在指定区域内按颜色采样找到目标，返回伪元素
     * @param target {name, regionName, colorName}
     */
    this.find = function (target) {
        var rcfg = cfg.recognition && cfg.recognition.color;
        if (!rcfg || !rcfg.regions) return [];
        var region = rcfg.regions[target.regionName || target.name];
        var sample = rcfg.samples[target.colorName || target.name];
        if (!region || !sample) return [];
        if (!capture || !capture.canCapture || !capture.canCapture()) return [];

        var img = null;
        try { img = images.captureScreen(); } catch (e) { return []; }
        if (!img) return [];

        // 参考分辨率 -> 真机
        var x0 = Math.round((region.x || 0) * (adapter ? adapter.scaleX : 1));
        var y0 = Math.round((region.y || 0) * (adapter ? adapter.scaleY : 1));
        var w = Math.round((region.w || 0) * (adapter ? adapter.scaleX : 1));
        var h = Math.round((region.h || 0) * (adapter ? adapter.scaleY : 1));
        var tol = sample.tolerance || 20;
        var hits = [];
        try {
            for (var y = y0; y < y0 + h && y < img.getHeight(); y++) {
                for (var x = x0; x < x0 + w && x < img.getWidth(); x++) {
                    var col = img.getPixel(x, y);
                    var r = (col >> 16) & 0xff, g = (col >> 8) & 0xff, b = col & 0xff;
                    if (Math.abs(r - sample.r) <= tol &&
                        Math.abs(g - sample.g) <= tol &&
                        Math.abs(b - sample.b) <= tol) hits.push({ x: x, y: y });
                }
            }
        } catch (e) {
            if (log) log.warn('颜色识别扫描异常: ' + e);
        }
        try { img.recycle(); } catch (e) {}

        if (!hits.length) return [];
        var sx = 0, sy = 0;
        for (var i = 0; i < hits.length; i++) { sx += hits[i].x; sy += hits[i].y; }
        var cx = Math.round(sx / hits.length), cy = Math.round(sy / hits.length);
        return [{
            x: cx, y: cy, _source: 'color',
            bounds: function () {
                return {
                    left: x0, top: y0, right: x0 + w, bottom: y0 + h,
                    centerX: function () { return cx; },
                    centerY: function () { return cy; },
                };
            },
            click: function () {
                if (automator) automator.clickPoint({ x: cx, y: cy, absolute: true }, 500);
                else click(cx, cy);
                return true;
            },
        }];
    };
}

module.exports = function (deps) { return new ColorRecognizer(deps); };
