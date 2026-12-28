/**
 * 本地存储封装（参考 AutoScriptBase LockableStorage 的简化版）
 * 用于：每日执行记录、设备 profile 覆盖、运行统计
 */
function Storage(runtime, global) {
    var self = this;
    var store = null;

    try {
        if (typeof storages !== 'undefined') {
            store = storages.create('xianyu_coin_auto');
        }
    } catch (e) {
        store = null;
    }

    // 内存兜底，保证无 storages 环境也能运行
    var mem = {};

    this.get = function (key, defaultValue) {
        try {
            var v = store ? store.get(key, defaultValue) : mem[key];
            return v === undefined ? defaultValue : v;
        } catch (e) {
            return mem[key] === undefined ? defaultValue : mem[key];
        }
    };

    this.put = function (key, value) {
        try { if (store) store.put(key, value); } catch (e) {}
        mem[key] = value;
    };

    this.remove = function (key) {
        try { if (store) store.remove(key); } catch (e) {}
        delete mem[key];
    };

    this.today = function () {
        try {
            var d = new Date();
            return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
        } catch (e) { return 'unknown'; }
    };

    this.markToday = function (key) { self.put(key, self.today()); };
    this.didToday = function (key) { return self.get(key, '') === self.today(); };

    this.incr = function (key, step) {
        var v = self.get(key, 0);
        v = (typeof v === 'number' ? v : 0) + (step || 1);
        self.put(key, v);
        return v;
    };
}

module.exports = function (runtime, global) { return new Storage(runtime, global); };
