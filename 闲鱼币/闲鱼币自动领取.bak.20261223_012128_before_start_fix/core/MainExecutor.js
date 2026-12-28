/**
 * 主执行器：装配依赖、合并配置、异常兜底、调度入口
 *
 * 参考 AutoScriptBase main.js 的 dev_mode 异常包裹策略：
 *   开发模式直接抛错便于定位；生产模式捕获后记录并可选重启。
 */
function MainExecutor(runtime, global) {
    var self = this;

    var createConfig = require('../config.js');
    var SingletonRequirer = require('../lib/SingletonRequirer.js')(runtime, global);
    var deviceProfiles = require('../devices/profiles.js');

    var config = createConfig(runtime, global);
    var log = SingletonRequirer.get('LogUtils');
    var storage = SingletonRequirer.get('Storage');
    var common = SingletonRequirer.get('CommonFunction');
    var adapter = SingletonRequirer.get('DeviceAdapter');
    var widget = SingletonRequirer.get('WidgetUtils');
    var automator = SingletonRequirer.get('Automator');
    var capture = SingletonRequirer.get('ScreenCapture');
    var floaty = SingletonRequirer.get('FloatyUtil');

    // 【新增】识别链（增量能力，不改动现有依赖装配）
    var recognizerChain = null;
    try {
        var CreateChain = require('../lib/recognition/RecognizerChain.js');
        recognizerChain = CreateChain({
            config: config, widget: widget, capture: capture,
            adapter: adapter, automator: automator, log: log,
        });
    } catch (e) {
        log.warn('识别链初始化失败（不影响主流程）: ' + e);
    }

    log.setConfig(config);

    // 合并本地覆盖（unit/设备信息采集.js 或 GUI 保存的配置）
    var overrides = {};
    try { overrides = storage.get('config_override', {}); } catch (e) {}
    if (typeof overrides === 'string') {
        try { overrides = JSON.parse(overrides); } catch (e) { overrides = {}; }
    }

    adapter.init(config, {
        common: common, log: log,
        profiles: deviceProfiles(), overrides: overrides,
    });

    widget.init({ common: common, log: log });
    automator.init({ adapter: adapter, common: common, widget: widget, log: log, config: config });
    capture.init({ adapter: adapter, common: common, widget: widget, automator: automator, log: log, config: config });
    floaty.init({ config: config, common: common });

    var deps = {
        runtime: runtime, global: global,
        config: config, adapter: adapter, common: common, widget: widget,
        automator: automator, capture: capture, floaty: floaty,
        log: log, storage: storage,
        recognizerChain: recognizerChain,
        BaseTaskRunner: require('../core/BaseTaskRunner.js'),
    };
    var scheduler = require('../core/TaskScheduler.js')(deps);
    deps.scheduler = scheduler;

    var CreateRunner = require('../core/XianyuCoinRunner.js');
    var runner = CreateRunner(deps);

    this.getConfig = function () { return config; };
    this.getScheduler = function () { return scheduler; };
    this.getLog = function () { return log; };
    this.getAdapter = function () { return adapter; };
    this.getRunner = function () { return runner; };
    this.getRecognizerChain = function () { return recognizerChain; };
    this.getStorage = function () { return storage; };

    /** 执行入口（可重复调用，内部有锁） */
    this.exec = function () {
        var s = scheduler;
        s.reset();
        if (!s.acquire('xianyu_coin')) return false;

        var success = false;
        try {
            if (!s.randomDelay()) { s.release(); return false; }
            success = runner.exec();
            if (success) s.markDailyDone('xianyu_coin');
        } catch (e) {
            s.incrErrors();
            log.printException(e, '任务执行异常');
        } finally {
            try { floaty.close(); } catch (e) {}
            s.release();
        }
        return success;
    };

    this.stop = function () { scheduler.stop(); };

    /** 保存配置覆盖（供 GUI / unit 调用） */
    this.saveOverride = function (obj) {
        storage.put('config_override', obj);
        log.info('配置已保存，下次启动生效');
    };
}

module.exports = function (runtime, global) {
    return new MainExecutor(runtime, global);
};
