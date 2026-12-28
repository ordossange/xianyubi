/**
 * WidgetRecognizer - 控件识别器（默认首选，零成本）
 *
 * 复用现有 WidgetUtils，命中即返回。作为识别链第一优先级，
 * 保证现有行为与性能完全不变。
 */
function WidgetRecognizer(deps) {
    var self = this;
    var widget = deps.widget;

    this.name = 'widget';
    this.available = function () { return !!widget; };

    /**
     * @param target {name, keywords:[string], rootId, desc}
     * @returns [{x,y,bounds(),click(),_source:'widget'}]
     */
    this.find = function (target) {
        if (!widget) return [];
        var keys = target.keywords || (target.name ? [target.name] : []);
        for (var i = 0; i < keys.length; i++) {
            var btns = widget.findAllByText
                ? widget.findAllByText(keys[i]) : widget.findAllClickableByText(keys[i]);
            if (btns && btns.length) return btns;
        }
        if (target.rootId && widget.id) {
            var el = widget.id(target.rootId, 500);
            if (el) {
                var b = el.bounds();
                var x = Math.round(b.centerX()), y = Math.round(b.centerY());
                return [{
                    x: x, y: y, _source: 'widget',
                    bounds: function () { return b; },
                    click: function () { try { el.click(); } catch (e) { click(x, y); } return true; },
                }];
            }
        }
        return [];
    };
}

module.exports = function (deps) { return new WidgetRecognizer(deps); };
