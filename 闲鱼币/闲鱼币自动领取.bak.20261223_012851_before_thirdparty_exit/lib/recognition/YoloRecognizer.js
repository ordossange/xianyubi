/**
 * YoloRecognizer - YOLO 目标检测识别器（可选增强）
 *
 * 参考 Ant-Manor：YOLO 自动识别界面元素，无需手动配置区域/颜色。
 * 依赖支持 YOLO 的 AutoJS 版本 + 模型文件；未安装时 available()=false，识别链自动跳过。
 */
function YoloRecognizer(deps) {
    var self = this;
    var cfg = deps.config || {};
    var log = deps.log;

    this.name = 'yolo';

    this.available = function () {
        var y = cfg.recognition && cfg.recognition.yolo;
        if (!y || y.enabled !== true) return false;
        // 探测全局 YOLO 入口（不同 Modify 版本命名不同）
        if (typeof yolo !== 'undefined' && yolo) return true;
        if (typeof Yolo !== 'undefined' && Yolo) return true;
        return false;
    };

    /**
     * @param target {name, labels:[string]}
     */
    this.find = function (target) {
        if (!self.available()) return [];
        var y = cfg.recognition.yolo;
        var img = null;
        try { img = images.captureScreen(); } catch (e) { return []; }
        if (!img) return [];
        var boxes = [];
        try {
            var engine = (typeof yolo !== 'undefined' && yolo) ? yolo : Yolo;
            boxes = engine.detect(img, y.modelDir, target.labels || [target.name]);
        } catch (e) {
            if (log) log.warn('YOLO 识别异常: ' + e);
        }
        try { img.recycle(); } catch (e) {}
        if (!boxes || !boxes.length) return [];

        var res = [];
        for (var i = 0; i < boxes.length; i++) {
            (function (box) {
                var x = Math.round(box.x + box.w / 2);
                var y2 = Math.round(box.y + box.h / 2);
                res.push({
                    x: x, y: y2, score: box.score || 0, _source: 'yolo',
                    bounds: function () {
                        return {
                            left: box.x, top: box.y, right: box.x + box.w, bottom: box.y + box.h,
                            centerX: function () { return x; },
                            centerY: function () { return y2; },
                        };
                    },
                    click: function () { click(x, y2); return true; },
                });
            })(boxes[i]);
        }
        return res;
    };
}

module.exports = function (deps) { return new YoloRecognizer(deps); };
