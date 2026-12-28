/**
 * 任务基类（参考 Unify-Sign BaseSignRunner）
 * 提供：任务命名、每日去重、重试、统一日志前缀。
 */
function BaseTaskRunner(deps) {
    var self = this;
    var log = deps.log;
    var storage = deps.storage;
    var name = '未命名任务';

    this.setName = function (n) { name = n || name; return self; };
    this.getName = function () { return name; };

    this.info = function (msg) { log.info('[' + name + '] ' + msg); };
    this.warn = function (msg) { log.warn('[' + name + '] ' + msg); };
    this.error = function (msg) { log.error('[' + name + '] ' + msg); };
    this.debug = function (msg) { log.debug('[' + name + '] ' + msg); };

    /** 每日任务是否已执行 */
    this.isExecuted = function (taskKey) {
        return storage.didToday('done_' + (taskKey || name));
    };

    /** 标记今日已执行 */
    this.setExecuted = function (taskKey) {
        storage.markToday('done_' + (taskKey || name));
    };

    /** 重试包装 */
    this.withRetry = function (fn, attempts, label) {
        var n = attempts || 2;
        for (var i = 0; i < n; i++) {
            try {
                var r = fn();
                if (r !== false) return r;
            } catch (e) {
                self.error((label || '操作') + '第' + (i + 1) + '次异常: ' + e);
            }
        }
        return false;
    };

    /** 子类实现 */
    this.exec = function () {
        self.warn('exec() 未实现');
        return false;
    };
}

// 直接导出构造函数，供子类通过 BaseTaskRunner.call(this, deps) 继承
module.exports = BaseTaskRunner;
