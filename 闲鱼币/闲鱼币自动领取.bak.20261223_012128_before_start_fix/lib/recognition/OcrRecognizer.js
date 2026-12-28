/**
 * OcrRecognizer - OCR 识别器（多引擎可切换：mlkit / paddle）
 *
 * 参考 Ant-Manor：OCR 用于识别文字类元素（倒计时、完成度、任务名）。
 * 引擎按配置的 engines 顺序回退；任一引擎可用即返回。
 * 本模块不直接依赖具体 OCR 插件，通过全局函数动态探测，避免加载失败导致脚本崩溃。
 */
function OcrRecognizer(deps) {
    var self = this;
    var cfg = deps.config || {};
    var adapter = deps.adapter;
    var log = deps.log;

    this.name = 'ocr';

    /** 探测可用的 OCR 引擎（按配置优先级） */
    function engines() {
        var ocr = cfg.recognition && cfg.recognition.ocr;
        var list = (ocr && ocr.engines) || [ocr && ocr.engine].filter(Boolean) || ['mlkit'];
        return list.length ? list : ['mlkit'];
    }

    function detectEngine(name) {
        // AutoJs6 + mlkit/paddle 插件的全局入口各异，按常见约定探测
        if (name === 'mlkit') {
            if (typeof mlkit !== 'undefined' && mlkit && typeof mlkit.ocr === 'function') return 'mlkit';
            if (typeof mlkitOcr !== 'undefined' && mlkitOcr) return 'mlkit';
        }
        if (name === 'paddle') {
            if (typeof paddle !== 'undefined' && paddle && typeof paddle.ocr === 'function') return 'paddle';
            if (typeof PaddleOCR !== 'undefined' && PaddleOCR) return 'paddle';
        }
        return null;
    }

    this.available = function () {
        var list = engines();
        for (var i = 0; i < list.length; i++) {
            if (detectEngine(list[i])) return true;
        }
        return false;
    };

    /**
     * 【新增】指定区域 OCR，返回所有识别项 [{x,y,text,score}]。
     * 供弹窗关闭器做多区域扫描与置信度筛选。
     */
    this.findInRegion = function (regionName, keywords) {
        var ocr = cfg.recognition && cfg.recognition.ocr;
        if (!ocr || !ocr.regions || !ocr.regions[regionName]) return [];
        var region = ocr.regions[regionName];
        var list = engines();
        var results = null;
        for (var i = 0; i < list.length; i++) {
            var eng = detectEngine(list[i]);
            if (!eng) continue;
            try {
                var img = images.captureScreen();
                if (!img) continue;
                var x0 = Math.round(region.x * (adapter ? adapter.scaleX : 1));
                var y0 = Math.round(region.y * (adapter ? adapter.scaleY : 1));
                var w = Math.round(region.w * (adapter ? adapter.scaleX : 1));
                var h = Math.round(region.h * (adapter ? adapter.scaleY : 1));
                var sub = images.clip(img, x0, y0, w, h);
                results = (eng === 'mlkit' ? mlkit.ocr(sub) : paddle.ocr(sub));
                img.recycle();
                if (sub && sub.recycle) sub.recycle();
                if (results && results.length) break;
            } catch (e) {
                if (log) log.warn('OCR 区域 ' + regionName + ' 引擎 ' + eng + ' 异常: ' + e);
            }
        }
        if (!results || !results.length) return [];
        var out = [];
        for (var r = 0; r < results.length; r++) {
            var item = results[r];
            var text = item.text || (typeof item === 'string' ? item : '');
            if (keywords && keywords.length) {
                var matched = false;
                for (var k = 0; k < keywords.length; k++) {
                    if (text.indexOf(keywords[k]) >= 0) { matched = true; break; }
                }
                if (!matched) continue;
            }
            var b = item.bounds;
            var cx = b ? Math.round(b.centerX ? b.centerX() : (b.left + b.right) / 2) : 0;
            var cy = b ? Math.round(b.centerY ? b.centerY() : (b.top + b.bottom) / 2) : 0;
            out.push({
                x: cx, y: cy, text: text,
                score: typeof item.score === 'number' ? item.score : 1,
                width: b ? (b.right - b.left) : 0,
                height: b ? (b.bottom - b.top) : 0,
            });
        }
        return out;
    };

    /**
     * 在配置区域内 OCR 识别，返回命中文本对应的伪元素
     * @param target {name, regionName, textKeywords:[string]}
     */
    this.find = function (target) {
        var ocr = cfg.recognition && cfg.recognition.ocr;
        if (!ocr || !ocr.regions) return [];
        var region = ocr.regions[target.regionName || target.name];
        if (!region) return [];
        var list = engines();
        var results = null;
        for (var i = 0; i < list.length; i++) {
            var eng = detectEngine(list[i]);
            if (!eng) continue;
            try {
                var img = images.captureScreen();
                if (!img) continue;
                var x0 = Math.round(region.x * (adapter ? adapter.scaleX : 1));
                var y0 = Math.round(region.y * (adapter ? adapter.scaleY : 1));
                var w = Math.round(region.w * (adapter ? adapter.scaleX : 1));
                var h = Math.round(region.h * (adapter ? adapter.scaleY : 1));
                var sub = images.clip(img, x0, y0, w, h);
                results = (eng === 'mlkit' ? mlkit.ocr(sub) : paddle.ocr(sub));
                img.recycle();
                if (sub && sub.recycle) sub.recycle();
                if (results && results.length) break;
            } catch (e) {
                if (log) log.warn('OCR 引擎 ' + eng + ' 异常: ' + e);
            }
        }
        if (!results || !results.length) return [];
        var keys = target.textKeywords || (target.name ? [target.name] : []);
        var hit = null;
        for (var r = 0; r < results.length; r++) {
            var text = results[r].text || (typeof results[r] === 'string' ? results[r] : '');
            for (var k = 0; k < keys.length; k++) {
                if (text.indexOf(keys[k]) >= 0) { hit = results[r]; break; }
            }
            if (hit) break;
        }
        if (!hit || !hit.bounds) return [];
        var b = hit.bounds;
        var cx = Math.round(b.centerX ? b.centerX() : (b.left + b.right) / 2);
        var cy = Math.round(b.centerY ? b.centerY() : (b.top + b.bottom) / 2);
        return [{
            x: cx, y: cy, _source: 'ocr',
            bounds: function () { return b; },
            click: function () { click(cx, cy); return true; },
        }];
    };
}

module.exports = function (deps) { return new OcrRecognizer(deps); };
