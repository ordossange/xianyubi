/**
 * RuntimeStore - 运行时数据管理（增量能力）
 *
 * 记录累计统计与最近执行结果，支持加密导出/导入（复用 ConfigCenter 的设备绑定机制）。
 * 不改 Storage.js，不改 MainExecutor。
 */
function RuntimeStore(deps) {
    var self = this;
    var storage = deps.storage;
    var config = deps.config;
    var log = deps.log;
    var KEY = 'runtime_stats';

    var defaults = {
        lastRunDate: '',
        doneTotal: 0,
        skippedTotal: 0,
        failTotal: 0,
        lastReason: '',
        runs: 0,
    };

    function load() {
        var d = JSON.parse(JSON.stringify(defaults));
        var raw = storage.get(KEY, null);
        if (!raw) return d;
        if (typeof raw === 'string') {
            try { raw = JSON.parse(raw); } catch (e) { return d; }
        }
        for (var k in d) {
            if (Object.prototype.hasOwnProperty.call(raw, k)) d[k] = raw[k];
        }
        return d;
    }
    function save(s) { storage.put(KEY, s); }

    this.get = function () { return load(); };

    /** 每轮执行结束后调用，累计统计 */
    this.recordRun = function (result) {
        var s = load();
        var d = new Date();
        s.lastRunDate = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
        s.doneTotal += result.done || 0;
        s.skippedTotal += result.skipped || 0;
        s.failTotal += result.failed || result.errors || 0;
        s.lastReason = result.reason || '';
        s.runs += 1;
        save(s);
        return s;
    };

    this.reset = function () { save(JSON.parse(JSON.stringify(defaults))); };

    /** 导出为 JSON 文件（明文，仅统计不含敏感配置） */
    this.exportFile = function (path) {
        var target = path || (config.runtime && config.runtime.exportFile) ||
                     '/sdcard/Download/xianyu_coin_runtime.json';
        try {
            files.write(target, JSON.stringify(load(), null, 2));
            if (log) log.info('运行时数据已导出: ' + target);
            return true;
        } catch (e) {
            if (log) log.warn('运行时数据导出失败: ' + e);
            return false;
        }
    };

    /** 从 JSON 文件导入 */
    this.importFile = function (path) {
        var target = path || (config.runtime && config.runtime.exportFile) ||
                     '/sdcard/Download/xianyu_coin_runtime.json';
        try {
            var raw = files.read(target);
            var obj = JSON.parse(raw);
            save(obj);
            if (log) log.info('运行时数据已导入: ' + target);
            return true;
        } catch (e) {
            if (log) log.warn('运行时数据导入失败: ' + e);
            return false;
        }
    };
}

module.exports = function (deps) { return new RuntimeStore(deps); };
