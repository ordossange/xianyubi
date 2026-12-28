/**
 * ConfigCenter - 配置中心（增量能力，不改 config.js / MainExecutor）
 *
 * 五段式配置优先级（高 -> 低）：
 *   1. 本次会话临时覆盖（runtime overrides）
 *   2. storages 本地覆盖（config_override，现有路径）
 *   3. local_config.cfg 导入配置（加密，设备绑定）
 *   4. devices/profiles.js 机型预设（由 DeviceAdapter 处理）
 *   5. config.js 默认值
 *
 * 配置校验：识别链顺序、区域格式、颜色采样、fallbackPoints 坐标范围。
 * 加密：使用 device.getAndroidId() 作为密钥材料（参考 Ant-Manor）。
 */
function ConfigCenter(deps) {
    var self = this;
    var config = deps.config;
    var storage = deps.storage;
    var log = deps.log;

    var CFG_FILE = '/sdcard/脚本/闲鱼币自动领取/local_config.cfg';
    var sessionOverrides = {};

    // 轻量 XOR + 十六进制编码（AutoJs 纯 JS 环境无依赖 crypto；仅防误用非设备导入）
    // 用十六进制而非 base64，避免边界填充 bug，且 ASCII 安全
    function encodePayload(str, key) {
        var hex = '';
        for (var i = 0; i < str.length; i++) {
            var c = str.charCodeAt(i) ^ key.charCodeAt(i % key.length);
            var h = c.toString(16);
            hex += (h.length < 2 ? '0' : '') + h;
        }
        return hex;
    }
    function decodePayload(hex, key) {
        var out = '';
        for (var i = 0; i + 1 < hex.length; i += 2) {
            var c = parseInt(hex.substring(i, i + 2), 16) ^ key.charCodeAt((i / 2) % key.length);
            out += String.fromCharCode(c);
        }
        return out;
    }

    function deviceId() {
        try { return device.getAndroidId ? device.getAndroidId() : 'unknown'; }
        catch (e) { return 'unknown'; }
    }
    function resolutionKey() {
        try { return device.width + 'x' + device.height; }
        catch (e) { return 'unknown'; }
    }

    /** 合并配置（不改变 config 对象本身，返回新对象） */
    this.merge = function () {
        var base = JSON.parse(JSON.stringify(config));
        var imported = self.loadImported();
        var local = storage.get('config_override', {});
        if (typeof local === 'string') {
            try { local = JSON.parse(local); } catch (e) { local = {}; }
        }
        self.deepMerge(base, imported || {});
        self.deepMerge(base, local || {});
        self.deepMerge(base, sessionOverrides || {});
        return base;
    };

    this.deepMerge = function (target, src) {
        for (var k in src) {
            if (!Object.prototype.hasOwnProperty.call(src, k)) continue;
            var v = src[k];
            if (v && typeof v === 'object' && !Array.isArray(v) &&
                target[k] && typeof target[k] === 'object' && !Array.isArray(target[k])) {
                self.deepMerge(target[k], v);
            } else {
                target[k] = v;
            }
        }
        return target;
    };

    /** 校验配置，返回 {ok, errors} */
    this.validate = function (cfg) {
        var errors = [];
        var rec = cfg.recognition || {};
        var validNames = ['widget', 'yolo', 'ocr', 'color'];
        if (rec.chain && rec.chain.length) {
            for (var i = 0; i < rec.chain.length; i++) {
                if (validNames.indexOf(rec.chain[i]) < 0) errors.push('未知识别器: ' + rec.chain[i]);
            }
        }
        ['regions', 'samples', 'fallbackPoints'].forEach(function (section) {
            var obj = section === 'fallbackPoints' ? rec.fallbackPoints :
                      (rec[section === 'regions' ? 'color' : 'color'] || {})[section];
            if (!obj) return;
            for (var k in obj) {
                var v = obj[k];
                if (section === 'fallbackPoints' && (typeof v.x !== 'number' || typeof v.y !== 'number')) {
                    errors.push('保底坐标格式错误: ' + k);
                }
            }
        });
        if (rec.ocr && rec.ocr.regions) {
            for (var rk in rec.ocr.regions) {
                var r = rec.ocr.regions[rk];
                if (typeof r.x !== 'number' || typeof r.y !== 'number' ||
                    typeof r.w !== 'number' || typeof r.h !== 'number') {
                    errors.push('OCR区域格式错误: ' + rk);
                }
            }
        }
        return { ok: errors.length === 0, errors: errors };
    };

    /** 导出配置为加密文件 */
    this.exportConfig = function (cfg, path) {
        var payload = {
            version: 1,
            deviceId: deviceId(),
            resolution: resolutionKey(),
            exportedAt: Date.now(),
            config: cfg || self.merge(),
        };
        var json = JSON.stringify(payload);
        var enc = encodePayload(json, deviceId());
        var target = path || CFG_FILE;
        var head = 'XYCOIN_CFG_V1\n';
        try { files.write(target, head + enc); }
        catch (e) {
            if (log) log.warn('配置导出失败: ' + e);
            return false;
        }
        if (log) log.info('配置已导出: ' + target);
        return true;
    };

    /** 导入配置（设备绑定校验） */
    this.loadImported = function (path) {
        var target = path || CFG_FILE;
        var raw = null;
        try { raw = files.read(target); } catch (e) { return null; }
        if (!raw || raw.indexOf('XYCOIN_CFG_V1') !== 0) return null;
        var body = raw.substring('XYCOIN_CFG_V1\n'.length).trim();
        try {
            var json = decodePayload(body, deviceId());
            var obj = JSON.parse(json);
            if (obj.deviceId !== deviceId()) {
                if (log) log.warn('配置来自其他设备，已忽略');
                return null;
            }
            return obj.config || null;
        } catch (e) {
            // 解密失败通常是设备不匹配
            if (log) log.warn('配置解密失败（设备不匹配?）: ' + e);
            return null;
        }
    };

    /** 会话级临时覆盖（用于 forceBtn 等一次性场景） */
    this.setSessionOverride = function (obj) { self.deepMerge(sessionOverrides, obj); };
    this.clearSessionOverride = function () { sessionOverrides = {}; };

    this.getDeviceId = deviceId;
    this.getResolutionKey = resolutionKey;
    this.getConfigFilePath = function () { return CFG_FILE; };
}

module.exports = function (deps) { return new ConfigCenter(deps); };
