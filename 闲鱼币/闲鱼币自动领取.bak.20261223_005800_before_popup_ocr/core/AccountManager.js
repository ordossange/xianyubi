/**
 * AccountManager - 多账号支持（增量能力，业务路径默认不启用）
 *
 * 参考 Ant-Manor 的大小号循环：按账号列表切换 App 用户并重跑任务。
 * 本项目默认单账号；此模块只提供账号切换钩子与循环调度，不改动现有执行流程。
 */
function AccountManager(deps) {
    var self = this;
    var storage = deps.storage;
    var log = deps.log;
    var KEY = 'accounts';

    function load() {
        var a = storage.get(KEY, []);
        if (typeof a === 'string') { try { a = JSON.parse(a); } catch (e) { a = []; } }
        return a && a.length ? a : [];
    }

    this.list = function () { return load(); };
    this.add = function (account) {
        var a = load();
        a.push(account);
        storage.put(KEY, a);
    };
    this.clear = function () { storage.remove(KEY); };

    /**
     * 循环执行：对每个账号调用 switchFn(account) 后执行 runFn()
     * @param switchFn 切换账号（由业务注入，如切闲鱼/淘宝账号）
     * @param runFn    执行任务（如 executor.exec()）
     * @returns 结果数组
     */
    this.runAll = function (switchFn, runFn) {
        var accounts = load();
        var results = [];
        for (var i = 0; i < accounts.length; i++) {
            try {
                if (switchFn) switchFn(accounts[i]);
                var r = runFn(accounts[i]);
                results.push({ account: accounts[i].name || i, ok: r !== false });
            } catch (e) {
                if (log) log.warn('账号 ' + (accounts[i].name || i) + ' 执行异常: ' + e);
                results.push({ account: accounts[i].name || i, ok: false, error: String(e) });
            }
        }
        return results;
    };
}

module.exports = function (deps) { return new AccountManager(deps); };
