/**
 * 分级日志工具（参考 AutoScriptBase LogUtils）
 *  - 级别：debug < info < warn < error
 *  - 同时输出到控制台、内存（供 GUI 展示）、文件（可轮转）
 *  - 所有写入均捕获异常，日志系统永不让业务流程中断
 */
function LogUtils(runtime, global) {
    var self = this;
    var cfg = null;
    var lines = [];
    var LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };

    this.setConfig = function (config) { cfg = config; };

    this._level = function () {
        return cfg && cfg.log ? (cfg.log.level || 'info') : 'info';
    };

    this._should = function (level) {
        return (LEVELS[level] || 20) >= (LEVELS[self._level()] || 20);
    };

    this._prefix = function (level) {
        var t;
        try { t = new Date().toLocaleTimeString(); } catch (e) { t = ''; }
        return '[' + t + '][' + String(level).toUpperCase() + '] ';
    };

    this._writeFile = function (line) {
        if (!cfg || !cfg.log || cfg.log.toFile === false) return;
        try {
            if (typeof files === 'undefined') return;
            var path = cfg.log.file || '/sdcard/Download/xianyu_coin_run.log';
            if (!files.exists(path)) {
                var fallback = cfg.log.fileFallback || '/sdcard/xianyu_coin_run.log';
                try {
                    files.append(path, '');
                } catch (e1) {
                    path = fallback;
                    files.append(path, '');
                }
            }
            // 简易轮转：超过阈值时备份一次
            var maxKB = cfg.log.maxFileKB || 512;
            try {
                if (files.exists(path) && files.read(path).length > maxKB * 1024) {
                    files.copy(path, path + '.bak');
                    files.write(path, '');
                }
            } catch (e2) {}
            files.append(path, line + '\n');
        } catch (e) {}
    };

    this.log = function (level, msg) {
        if (!self._should(level)) return;
        var line = self._prefix(level) + msg;
        try { if (cfg && cfg.log && cfg.log.toConsole === false) {} else console.log(line); } catch (e) {}
        try {
            lines.push(line);
            var max = cfg && cfg.log ? (cfg.log.maxLines || 300) : 300;
            if (lines.length > max) lines.shift();
        } catch (e) {}
        self._writeFile(line);
    };

    this.debug = function (msg) { self.log('debug', msg); };
    this.info = function (msg) { self.log('info', msg); };
    this.warn = function (msg) { self.log('warn', msg); };
    this.error = function (msg) { self.log('error', msg); };

    /** 兼容旧脚本的 log() 调用 */
    this.println = function (msg) { self.info(msg); };

    this.getLines = function () { return lines.slice(); };
    this.clear = function () { lines = []; };

    /**
     * 【新增】每次运行前清空全部日志（内存 + 文件），确保日志只保留本次运行记录。
     * 清空后写入一条起始标记，便于追溯本次运行的起点。
     */
    this.clearAll = function (tag) {
        lines = [];
        try {
            if (cfg && cfg.log && cfg.log.toFile !== false && typeof files !== 'undefined') {
                var path = cfg.log.file || '/sdcard/Download/xianyu_coin_run.log';
                try {
                    if (!files.exists(path)) files.append(path, '');
                    else files.write(path, '');
                } catch (e) {
                    var fallback = cfg.log.fileFallback || '/sdcard/xianyu_coin_run.log';
                    try { files.write(fallback, ''); } catch (e2) {}
                }
            }
        } catch (e) {}
        self.info('=== 日志已清空，开始记录本次运行' +
                  (tag ? '（' + tag + '）' : '') + ' ===');
    };

    this.printException = function (e, tag) {
        var msg = (tag || '异常') + ': ' + (e && e.message ? e.message : e);
        try { if (e && e.stack) msg += '\n' + String(e.stack).split('\n').slice(0, 6).join('\n'); } catch (x) {}
        self.error(msg);
    };
}

module.exports = function (runtime, global) { return new LogUtils(runtime, global); };
