/**
 * 悬浮窗状态显示（参考 AutoScriptBase FloatyUtil）
 * 固定到右上角，避免遮挡闲鱼底部「我的」和币中心入口。
 */
function FloatyUtil(runtime, global) {
    var self = this;
    var config = null;
    var common = null;
    var win = null;
    var text = '';

    this.init = function (deps) {
        config = deps.config; common = deps.common;
        return self;
    };

    this.show = function (msg) {
        text = msg || '';
        if (!config.floaty || config.floaty.enabled === false) return;
        if (win) {
            self._update();
            return;
        }
        try {
            win = floaty.window(
                <frame gravity="center" bg="#90000000" padding="12">
                    <text id="txt" text="" textColor="#ffffff" textSize="13" maxLines="1"/>
                </frame>
            );
            try { win.setAdjustEnabled(false); } catch (e) {}
            self._position();
            self._update();
        } catch (e) {
            win = null;
        }
    };

    this._position = function () {
        try {
            var w = win.getWidth() || 150, h = win.getHeight() || 40;
            var x = common.deviceWidth() - w - (config.floaty.xMargin || 16);
            win.setPosition(Math.round(x), config.floaty.y || 100);
        } catch (e) {}
    };

    this._update = function () {
        try {
            if (win && win.txt) {
                (typeof ui !== 'undefined' && ui.run ? ui.run(function () { win.txt.setText(text); }) : win.txt.setText(text));
            }
        } catch (e) {}
    };

    this.set = function (msg) { text = msg || ''; self._update(); };

    this.close = function () {
        if (win) {
            try {
                (typeof ui !== 'undefined' && ui.run ? ui.run(function () { win.close(); }) : win.close());
            } catch (e) {}
        }
        win = null;
    };
}

module.exports = function (runtime, global) { return new FloatyUtil(runtime, global); };
