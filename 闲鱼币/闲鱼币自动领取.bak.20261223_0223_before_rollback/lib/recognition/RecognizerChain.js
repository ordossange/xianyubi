/**
 * RecognizerChain - 识别链编排器（YOLO → OCR → 颜色 → 控件，或按配置顺序）
 *
 * 设计原则：
 *   1. 默认链首是 widget（控件识别），命中即返回，零开销——保证现有行为与性能不变；
 *   2. 任一级识别失败自动降级到下一级，全部失败才用 fallbackPoints 人工保底坐标；
 *   3. 每级识别器独立 try/catch，单个识别器异常不影响整条链；
 *   4. 识别顺序、启用状态全部由 config.recognition 驱动，可扩展新识别器。
 *
 * 依赖（deps）：
 *   config, widget, capture, adapter, automator, log
 */
function RecognizerChain(deps) {
    var self = this;
    var cfg = deps.config || {};
    var log = deps.log;
    var stats = { total: 0, bySource: {}, fallback: 0, errors: 0 };

    function buildRecognizers() {
        var reg = cfg.recognition || {};
        // 双路径加载：优先按当前文件目录（AutoJs6 真机），失败再按项目根（测试桩）
        function loadRecognizer(name) {
            var f = null;
            try { f = require('./' + name + '.js'); } catch (e) {}
            if (!f) { try { f = require('../lib/recognition/' + name + '.js'); } catch (e) {} }
            return f;
        }
        var factories = {
            widget: loadRecognizer('WidgetRecognizer'),
            yolo: loadRecognizer('YoloRecognizer'),
            ocr: loadRecognizer('OcrRecognizer'),
            color: loadRecognizer('ColorRecognizer'),
        };
        var chain = reg.chain || ['widget', 'yolo', 'ocr', 'color'];
        var out = [];
        for (var i = 0; i < chain.length; i++) {
            var f = factories[chain[i]];
            if (!f) continue;
            try {
                var r = f(deps);
                if (r.available && !r.available()) continue; // 不可用则跳过
                out.push(r);
            } catch (e) {
                stats.errors++;
                if (log) log.warn('识别器 ' + chain[i] + ' 初始化失败: ' + e);
            }
        }
        return out;
    }

    var recognizers = buildRecognizers();

    /** 刷新识别器列表（配置变更后调用） */
    this.refresh = function () { recognizers = buildRecognizers(); };

    /**
     * 按识别链查找目标
     * @param target {name, keywords, rootId, regionName, colorName, labels, textKeywords}
     * @returns [{x,y,bounds(),click(),_source}]
     */
    this.find = function (target) {
        stats.total++;
        for (var i = 0; i < recognizers.length; i++) {
            var r = recognizers[i];
            try {
                var res = r.find(target);
                if (res && res.length) {
                    stats.bySource[r.name] = (stats.bySource[r.name] || 0) + 1;
                    return res;
                }
            } catch (e) {
                stats.errors++;
                if (log) log.warn('识别器 ' + r.name + ' 查找异常: ' + e);
            }
        }
        // 全部失败 -> 人工保底坐标
        var reg = cfg.recognition || {};
        var fp = reg.fallbackPoints && reg.fallbackPoints[target.name];
        if (fp) {
            stats.fallback++;
            if (log) log.warn('识别链未命中，使用人工保底坐标: ' + target.name);
            var x = Math.round(fp.x), y = Math.round(fp.y);
            return [{
                x: x, y: y, _source: 'fallback',
                bounds: function () {
                    return {
                        left: x - 30, top: y - 20, right: x + 30, bottom: y + 20,
                        centerX: function () { return x; },
                        centerY: function () { return y; },
                    };
                },
                click: function () {
                    if (deps.automator) deps.automator.clickPoint({ x: x, y: y, absolute: true }, 500);
                    else click(x, y);
                    return true;
                },
            }];
        }
        return [];
    };

    /** 便捷：查找第一个结果 */
    this.findFirst = function (target) {
        var r = self.find(target);
        return r.length ? r[0] : null;
    };

    /** 【新增】转发 OCR 区域识别，供弹窗关闭器使用 */
    this.findOcrInRegion = function (regionName, keywords) {
        for (var i = 0; i < recognizers.length; i++) {
            if (recognizers[i].name === 'ocr' && recognizers[i].findInRegion) {
                return recognizers[i].findInRegion(regionName, keywords);
            }
        }
        return [];
    };

    this.getStats = function () { return stats; };
    this.getRecognizers = function () {
        var names = [];
        for (var i = 0; i < recognizers.length; i++) names.push(recognizers[i].name);
        return names;
    };
}

module.exports = function (deps) { return new RecognizerChain(deps); };
