/**
 * 单例模块加载器（参考 AutoScriptBase）
 * 用法：
 *   var singletonRequire = require('./lib/SingletonRequirer.js')(runtime, global);
 *   var logUtils = singletonRequire('LogUtils');
 */
function SingletonRequirer(runtime, global) {
    var cache = {};

    this.get = function (name) {
        if (cache[name]) return cache[name];
        var path = name;
        if (path.indexOf('/') < 0 && path.indexOf('.js') < 0) {
            path = './' + name + '.js';
        }
        // 依次尝试相对路径：调用方可能是 lib/ 内或项目根目录，
        // AutoJs6 的 require 对不存在文件会抛错，可安全 fallback。
        var candidates = [
            path,
            './lib/' + name + '.js',
            '../lib/' + name + '.js',
            './core/' + name + '.js',
        ];
        var mod = null;
        for (var i = 0; i < candidates.length; i++) {
            try {
                var m = require(candidates[i]);
                if (m) { mod = m; break; }
            } catch (e) {}
        }
        if (!mod) throw new Error('模块加载失败: ' + name);
        // 模块统一导出工厂函数 (runtime, global) => instance
        if (typeof mod === 'function') {
            mod = mod(runtime, global);
        }
        cache[name] = mod;
        return mod;
    };

    // 兼容 AutoScriptBase 习惯的调用方式
    this.require = this.get;
}

module.exports = function (runtime, global) {
    return new SingletonRequirer(runtime, global);
};
