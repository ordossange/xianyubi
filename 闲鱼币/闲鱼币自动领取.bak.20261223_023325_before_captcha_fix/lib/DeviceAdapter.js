/**
 * 设备适配层（本项目兼容性的核心）
 *
 * 职责：
 *   1. 读取真机分辨率 / SDK / 屏幕方向，做最低版本校验；
 *   2. 把 config 中按「参考分辨率」填写的坐标换算到真机；
 *   3. 按分辨率加载机型预设（devices/profiles.js），再叠加本地覆盖；
 *   4. 提供安全的坐标钳制，避免点到屏幕外。
 *
 * 业务代码只调用 adapter.point(x, y) / adapter.getConfig()，
 * 不直接写 device.width/height，从而天然适配不同机型。
 */
function DeviceAdapter(runtime, global) {
    var self = this;
    var config = null;
    var common = null;
    var log = null;
    var profiles = null;
    var overrides = null;
    var info = { width: 0, height: 0, sdk: 0, key: '', scaleX: 1, scaleY: 1, portrait: true };

    this.init = function (baseConfig, deps) {
        config = baseConfig;
        common = deps.common;
        log = deps.log;
        profiles = deps.profiles || {};
        overrides = deps.overrides || {};

        info.width = common.deviceWidth();
        info.height = common.deviceHeight();
        info.sdk = common.sdkInt();
        info.portrait = common.isPortrait();
        info.key = info.width + 'x' + info.height;

        var d = config.device || {};
        info.scaleX = info.width / (d.refWidth || 1080);
        info.scaleY = info.height / (d.refHeight || 2376);

        self._applyProfiles();
        self._applyOverrides();

        var msg = '设备信息: ' + info.key + ' sdk=' + info.sdk +
                  ' 缩放=' + info.scaleX.toFixed(3) + 'x/' + info.scaleY.toFixed(3) +
                  ' 方向=' + (info.portrait ? '竖屏' : '横屏');
        if (log) log.info(msg);

        if (info.sdk && info.sdk < (d.minSdk || 24)) {
            if (log) log.warn('Android ' + info.sdk + ' 低于最低要求 API ' + (d.minSdk || 24) + '，可能出现兼容问题');
        }
        if (!info.portrait && d.requirePortrait !== false) {
            if (log) log.warn('检测到横屏，脚本按竖屏设计，请锁定竖屏后重试');
        }
        return self;
    };

    this.getInfo = function () { return info; };

    /** 深度合并 src 到 dst（不修改 src） */
    this._deepMerge = function (dst, src) {
        if (!src || typeof src !== 'object') return dst;
        for (var k in src) {
            if (!Object.prototype.hasOwnProperty.call(src, k)) continue;
            var v = src[k];
            if (v && typeof v === 'object' && !Array.isArray(v)) {
                if (!dst[k] || typeof dst[k] !== 'object') dst[k] = {};
                self._deepMerge(dst[k], v);
            } else {
                dst[k] = v;
            }
        }
        return dst;
    };

    this._applyProfiles = function () {
        var mode = (config.device && config.device.scaleMode) || 'auto';
        if (mode === 'fixed') return; // 固定坐标模式不叠加预设
        var p = profiles[info.key];
        if (p) {
            if (log) log.info('应用机型预设: ' + info.key);
            self._deepMerge(config, p);
        } else if (info.width > info.height) {
            // 异常宽高比兜底
            var w = profiles['wide'];
            if (w) self._deepMerge(config, w);
        }
    };

    this._applyOverrides = function () {
        if (!overrides || typeof overrides !== 'object') return;
        if (log) log.info('应用本地覆盖配置');
        self._deepMerge(config, overrides);
    };

    /**
     * 坐标换算：参考分辨率 → 真机
     * 机型预设/本地覆盖若提供了绝对坐标（与缩放结果差异大），仍以缩放为准；
     * 若需要绝对坐标，可在配置里对该点单独标记 absolute:true。
     */
    this.point = function (p) {
        if (!p || typeof p.x !== 'number' || typeof p.y !== 'number') return { x: 0, y: 0 };
        if (p.absolute) return { x: Math.round(p.x), y: Math.round(p.y) };
        var mode = (config.device && config.device.scaleMode) || 'auto';
        var x = mode === 'fixed' ? p.x : p.x * info.scaleX;
        var y = mode === 'fixed' ? p.y : p.y * info.scaleY;
        return self.clamp(x, y);
    };

    this.clamp = function (x, y) {
        var m = (config.device && config.device.clampMargin) || 4;
        var w = info.width || 1080, h = info.height || 2376;
        x = Math.max(m, Math.min(w - m, Math.round(x)));
        y = Math.max(m, Math.min(h - m, Math.round(y)));
        return { x: x, y: y };
    };

    /** 比例位置（0~1）转真机坐标，用于「屏幕右侧 40%」这类逻辑 */
    this.ratio = function (rx, ry) {
        return self.clamp(rx * (info.width || 1080), ry * (info.height || 2376));
    };

    /** 距离换算：参考像素 → 真机像素（取 x/y 缩放均值） */
    this.distance = function (v) {
        var mode = (config.device && config.device.scaleMode) || 'auto';
        if (mode === 'fixed') return Math.round(v);
        return Math.round(v * (info.scaleX + info.scaleY) / 2);
    };

    this.getConfig = function () { return config; };

    /** 生成可粘贴到 profiles.js 的预设片段（供 unit/设备信息采集.js） */
    this.generateProfileSnippet = function () {
        return '"' + info.key + '": {\n' +
               '    nav: { /* 运行本脚本重新采集坐标后填写 */ },\n' +
               '    capture: { auth: { startFallbackPoint: { x: 845, y: 1754 } } }\n' +
               '},';
    };
}

module.exports = function (runtime, global) { return new DeviceAdapter(runtime, global); };
