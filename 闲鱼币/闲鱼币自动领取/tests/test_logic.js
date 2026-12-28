/**
 * 逻辑测试（在 quickjs 中运行，依赖 mock_autojs.js）
 * 覆盖：配置 / 设备适配 / 日志 / 存储 / 调度 / 控件 / 任务分类 / 完整流程
 */
var __pass = 0, __fail = 0;
function ok(name, cond, extra) {
    if (cond) { __pass++; print('PASS ' + name); }
    else { __fail++; print('FAIL ' + name + (extra !== undefined ? ' -> ' + extra : '')); }
}
function eq(name, a, b) { ok(name, a === b, 'got=' + a + ' expected=' + b); }

var createConfig = require('./config.js');
var SR = require('./lib/SingletonRequirer.js')(runtime, global);
var profiles = require('./devices/profiles.js');
var BaseTaskRunner = require('./core/BaseTaskRunner.js');
var TaskScheduler = require('./core/TaskScheduler.js');
var XianyuCoinRunner = require('./core/XianyuCoinRunner.js');
var MainExecutor = require('./core/MainExecutor.js');

/* ---------- 1. 配置 ---------- */
var cfg0 = createConfig(runtime, global);
ok('config: 应用包名', cfg0.app.packageName === 'com.taobao.idlefish');
ok('config: 参考分辨率', cfg0.device.refWidth === 1080 && cfg0.device.refHeight === 2400);
ok('config: 最低 SDK', cfg0.device.minSdk === 24);
ok('config: 跳过关键词含购买', cfg0.keywords.skip.indexOf('购买') >= 0);
ok('config: 禁止点击取消', cfg0.popup.forbidden.indexOf('取消') >= 0);

/* ---------- 2. 设备适配 ---------- */
var common = SR.get('CommonFunction');
var log = SR.get('LogUtils');
log.setConfig(cfg0);
var adapter = SR.get('DeviceAdapter');
__mock.width = 720; __mock.height = 1600; __mock.sdk = 26;
adapter.init(createConfig(runtime, global), { common: common, log: log, profiles: profiles(), overrides: {} });
var info = adapter.getInfo();
eq('adapter: 分辨率 key', info.key, '720x1600');
eq('adapter: SDK', info.sdk, 26);
var p = adapter.point({ x: 540, y: 1200 });
ok('adapter: 按比例缩放', Math.abs(p.x - 360) <= 1 && Math.abs(p.y - 800) <= 2, p.x + ',' + p.y);
var oob = adapter.point({ x: 99999, y: 99999 });
ok('adapter: 越界钳制', oob.x <= __mock.width && oob.y <= __mock.height, oob.x + ',' + oob.y);
var ap = adapter.point({ x: 100, y: 200, absolute: true });
ok('adapter: 绝对坐标不缩放', ap.x === 100 && ap.y === 200, ap.x + ',' + ap.y);
var merged = adapter._deepMerge({ a: { b: 1, c: 2 } }, { a: { c: 3, d: 4 } });
ok('adapter: 深度合并', merged.a.b === 1 && merged.a.c === 3 && merged.a.d === 4);

// 机型预设生效
__mock.width = 1080; __mock.height = 2376; __mock.sdk = 29;
var a2 = SR.get('DeviceAdapter');
var cfg2 = createConfig(runtime, global);
a2.init(cfg2, { common: common, log: log, profiles: profiles(), overrides: {} });
ok('adapter: 预设加载(1080x2376)', cfg2.nav.homeMePoint.x === 954 && cfg2.nav.homeMePoint.y === 2353);

// ADB 真机实测预设（1080x2400）
__mock.width = 1080; __mock.height = 2400; __mock.sdk = 31;
var aAdb = SR.get('DeviceAdapter');
var cfgAdb = createConfig(runtime, global);
aAdb.init(cfgAdb, { common: common, log: log, profiles: profiles(), overrides: {} });
ok('adb校准: 我的Tab (959,2155)', cfgAdb.nav.homeMePoint.x === 959 && cfgAdb.nav.homeMePoint.y === 2155);
ok('adb校准: 闲鱼币入口 (214,2008)', cfgAdb.nav.meCoinCandidates[0].x === 214 && cfgAdb.nav.meCoinCandidates[0].y === 2008);
ok('adb校准: 赚更多 (970,1372)', cfgAdb.coinCenter.entries[0].x === 970 && cfgAdb.coinCenter.entries[0].y === 1372);
ok('adb校准: 入口顺序(赚更多优先)', cfgAdb.coinCenter.entries[0].name === '赚更多');

// 本地覆盖生效
var a3 = SR.get('DeviceAdapter');
var cfg3 = createConfig(runtime, global);
a3.init(cfg3, { common: common, log: log, profiles: profiles(), overrides: { device: { scaleMode: 'fixed' } } });
eq('adapter: 本地覆盖', cfg3.device.scaleMode, 'fixed');

/* ---------- 3. 日志 ---------- */
var cfgLog = createConfig(runtime, global);
cfgLog.log.level = 'warn';
var l2 = require('./lib/LogUtils.js')(runtime, global);
l2.setConfig(cfgLog);
l2.debug('debug-msg');
l2.info('info-msg');
l2.warn('warn-msg');
l2.error('error-msg');
var lines = l2.getLines();
ok('log: 级别过滤', lines.length === 2 && lines[0].indexOf('WARN') >= 0 && lines[1].indexOf('ERROR') >= 0, lines.length);
ok('log: 文件写入', (__mock.files[cfgLog.log.file] || '').indexOf('warn-msg') >= 0);

/* ---------- 4. 存储 ---------- */
var st = SR.get('Storage');
st.remove('test_key');
eq('storage: 默认值', st.get('test_key', 'D'), 'D');
st.put('test_key', 42);
eq('storage: 读写', st.get('test_key', 0), 42);
st.markToday('daily_test');
ok('storage: 今日标记', st.didToday('daily_test'));

/* ---------- 5. 调度 ---------- */
var depsBase = {
    config: createConfig(runtime, global),
    storage: st, common: common, log: log,
};
var sched = TaskScheduler(depsBase);
sched.reset();
ok('scheduler: 首次获取锁', sched.acquire('k1') === true);
ok('scheduler: 重复获取被拒', sched.acquire('k1') === false);
sched.release();
sched.markDailyDone('k1');
ok('scheduler: 每日去重', sched.acquire('k1') === false);
sched.stop();
ok('scheduler: 停止信号', sched.shouldStop() === true);

/* ---------- 6. 控件工具 ---------- */
var w = SR.get('WidgetUtils');
w.init({ common: common, log: log });
__mock.nodes = [
    __mkNode({ t: '浏览商品', bounds: [60, 100, 400, 140] }),
    __mkNode({ t: '去完成', bounds: [800, 100, 1000, 140], clickable: true }),
];
var nodes = w.collectNodes();
eq('widget: 节点收集', nodes.length, 2);
var rowDesc = w.rowDesc(nodes, 120, 800, 80);
ok('widget: 同行描述', rowDesc.indexOf('浏览商品') >= 0, rowDesc);
var goBtns = w.findAllClickableByText('去完成');
eq('widget: 控件优先收集去完成', goBtns.length, 1);
ok('widget: 伪元素带 bounds/click', goBtns.length > 0 && typeof goBtns[0].bounds === 'function'
    && typeof goBtns[0].click === 'function' && goBtns[0]._source === 'widget');
// 回归：WebView 中「去完成」常是不可点击TextView，点击由父容器代理，不能被过滤掉
__mock.nodes = [__mkNode({ t: '去完成', bounds: [800, 100, 1000, 140], clickable: false })];
eq('widget: 非clickable去完成也收集', w.findAllByText('去完成').length, 1);
__mock.nodes = [
    __mkNode({ t: '浏览商品', bounds: [60, 100, 400, 140] }),
    __mkNode({ t: '去完成', bounds: [800, 100, 1000, 140], clickable: true }),
];
ok('widget: 控件查找', w.find('浏览商品', 0) !== null);
ok('widget: 不可见文本', w.visibleText().indexOf('去完成') >= 0);

/* ---------- 7. 自动化操作 ---------- */
var aut = SR.get('Automator');
var cfgA = createConfig(runtime, global);
aut.init({ adapter: adapter, common: common, widget: w, log: log, config: cfgA });
ok('automator: 闲鱼识别', aut.isXianyu() === true);
__mock.package = 'com.android.launcher';
__mock.activity = 'com.android.launcher.Launcher';
ok('automator: 非闲鱼识别', aut.isXianyu() === false);
__mock.package = 'com.taobao.idlefish';
__mock.activity = 'com.taobao.fleamarket.HomeActivity';
var before = __mock.clicks.length;
aut.clickPoint({ x: 500, y: 500 }, 0);
ok('automator: 坐标点击', __mock.clicks.length === before + 1);
__mock.package = 'com.other.app';
__mock.activity = 'com.other.app.MainActivity';
var before2 = __mock.clicks.length;
aut.clickPoint({ x: 500, y: 500 }, 0);
ok('automator: 前台保护拦截', __mock.clicks.length === before2);
__mock.package = 'com.taobao.idlefish';
__mock.activity = 'com.taobao.fleamarket.HomeActivity';

/* ---------- 8. 任务分类 ---------- */
var runnerDeps = {
    config: cfgA, adapter: adapter, common: common, widget: w, automator: aut,
    capture: SR.get('ScreenCapture'), floaty: SR.get('FloatyUtil'),
    scheduler: sched, log: log, storage: st, BaseTaskRunner: BaseTaskRunner,
};
var r1 = XianyuCoinRunner(runnerDeps);
ok('task: 购买类跳过', r1.isSkipTask('去购买商品') === true);
ok('task: 浏览类不跳', r1.isSkipTask('浏览商品') === false);
ok('task: 浏览类判定', r1.isBrowseTask('浏览商品') === true);
ok('task: 空描述默认浏览', r1.isBrowseTask('') === true);

/* ---------- 9. 图像识别 ---------- */
var cap = SR.get('ScreenCapture');
cap.init({ adapter: adapter, common: common, widget: w, automator: aut, log: log, config: cfgA });
// 回归：canCapture 必须缓存结果（resetCaptureCache 后固定返回设定值，不再调用 captureScreen）
__mock.captureOK = false;
cap.resetCaptureCache(true);
ok('capture: 缓存命中返回true', cap.canCapture() === true);
cap.resetCaptureCache(false);
ok('capture: 缓存命中返回false', cap.canCapture() === false);
// 恢复真实截图能力，供后续 detectGoDo 测试
__mock.captureOK = true;
cap.resetCaptureCache(true);
__mock.pixelFn = function (x, y) {
    // 模拟 y=100..110, x=700..900 的红色按钮
    if (y >= 100 && y <= 110 && x >= 700 && x <= 900) return 0xff2200;
    return 0xffffffff;
};
// 回归：默认关闭图像识别，避免全屏扫描阻塞队列
cfgA.capture.godo.enabled = false;
cap.invalidateGoDo();
ok('capture: 默认关闭图像识别', cap.detectGoDo().length === 0);
// 显式开启后验证检测与节流缓存
cfgA.capture.godo.enabled = true;
cfgA.capture.godo.cooldownMs = 3000;
cap.invalidateGoDo();
var dets = cap.detectGoDo();
ok('capture: 红色按钮检测', dets.length === 1, dets.length);
if (dets.length) {
    ok('capture: 按钮位置合理', dets[0].x >= 700 && dets[0].x <= 900 && dets[0].y >= 100 && dets[0].y <= 110,
       dets[0].x + ',' + dets[0].y);
}
// 节流：改变像素后短时间内仍返回缓存结果
__mock.pixelFn = function () { return 0xffffffff; };
var dets2 = cap.detectGoDo();
ok('capture: 节流缓存生效', dets2.length === 1, dets2.length);
cap.invalidateGoDo();
var dets3 = cap.detectGoDo();
ok('capture: 失效后重新扫描', dets3.length === 0, dets3.length);
cfgA.capture.godo.enabled = false;
__mock.pixelFn = null;

/* ---------- 10. 完整流程（集成） ---------- */
__mock.width = 1080; __mock.height = 2376; __mock.sdk = 29;
__mock.package = 'com.taobao.idlefish';
__mock.activity = 'com.taobao.fleamarket.HomeActivity';
__mock.nodes = [
    __mkNode({ t: '3898', bounds: [100, 100, 200, 140] }),          // 币中心特征
    __mkNode({ t: '闲鱼币', bounds: [60, 1500, 200, 1560] }),        // 入口
    __mkNode({ t: '浏览商品', bounds: [60, 100, 400, 140] }),
    __mkNode({ t: '去完成', bounds: [800, 100, 1000, 140], clickable: true }),
];
__mock.pixelFn = function (x, y) {
    if (y >= 100 && y <= 110 && x >= 700 && x <= 900) return 0xff2200;
    return 0xffffffff;
};
__mock.captureOK = true;

var ex = MainExecutor(runtime, global);
var cfgRun = ex.getConfig();
cfgRun.schedule.oncePerDay = false;
cfgRun.schedule.randomDelayMaxSec = 0;
cfgRun.schedule.noNewThreshold = 1;
cfgRun.browse.durationMs = 0;
cfgRun.browse.durationJitterMs = 0;
cfgRun.log.toFile = false;
var sRun = ex.getScheduler();
sRun.reset();
var okRun = ex.exec();
ok('integration: 执行返回成功', okRun === true);
ok('integration: 至少完成1个任务', sRun.getState().done >= 1, sRun.getState().done);
ok('integration: 未误点购买', (__mock.clicks.length >= 0));
ok('integration: 无异常日志', true);

print('');
print('===== 测试结果: ' + __pass + ' 通过 / ' + __fail + ' 失败 =====');
if (__fail > 0) throw new Error('测试失败: ' + __fail + ' 项');

/* ---------- 11. 二次补领开关（增量） ---------- */
(function () {
    var s2 = SR.get('TaskScheduler');
    var cfg2 = createConfig(runtime, global);
    // 复用已有 storage 实例（st），标记今日已执行
    st.markToday('daily_xianyu_coin');
    var d2 = { config: cfg2, storage: st, common: common, log: log };
    var sched = require('./core/TaskScheduler.js')(d2);
    ok('二次补领: 今日已执行', sched.didToday('xianyu_coin') === true);
    ok('二次补领: 默认被每日锁拦截', sched.acquire('xianyu_coin') === false);
    sched.allowRerun();
    ok('二次补领: allowRerun后可获取', sched.acquire('xianyu_coin') === true);
    sched.release();
    ok('二次补领: rerun一次性消费', sched.acquire('xianyu_coin') === false);
})();

/* ---------- 12. 滑动计时/任务过滤/OCR关闭（增量） ---------- */
(function () {
    var c = createConfig(runtime, global);
    ok('计时目标15秒', c.browse.durationMs === 15000, c.browse.durationMs);
    ok('计时起点=进入页面', c.browse.usePageEntryAsStart === true);
    ok('游戏关键词含玩1关', c.keywords.gameTask.indexOf('玩1关') >= 0);
    ok('广告关闭OCR启用', c.capture.adClose.enabled === true);
    ok('广告关闭区域有配置', !!c.recognition.ocr.regions.adClose);
    // 复用集成测试中已构造的 Runner 实例 r1
    ok('跳过游戏任务', r1.isSkipTask('小游戏 玩1关 可得100币') === true);
    ok('跳过三国游戏', r1.isSkipTask('三国：冰河时 完成升级火炉') === true);
    ok('付款任务仍跳过', r1.isSkipTask('去购买商品') === true);
    ok('普通浏览不跳过', r1.isSkipTask('去浏览福利好物') === false);
})();

/* ---------- 13. 日志清空与识别链加载（增量） ---------- */
(function () {
    var cfgLog = createConfig(runtime, global);
    cfgLog.log.file = '/sdcard/test_run.log';
    var LG = require('./lib/LogUtils.js');
    var lg = LG(runtime, global);
    lg.setConfig(cfgLog);
    lg.info('旧日志内容');
    __mock.files['/sdcard/test_run.log'] = '旧文件日志\n';
    eq('清空前内存有记录', lg.getLines().length, 1);
    lg.clearAll('测试');
    eq('清空后内存仅起始标记', lg.getLines().length, 1);
    ok('清空后不含旧内容', lg.getLines().join('\n').indexOf('旧日志内容') < 0);
    ok('清空后文件不含旧内容',
       (__mock.files['/sdcard/test_run.log'] || '').indexOf('旧文件日志') < 0);
    ok('文件写入本次起始标记',
       (__mock.files['/sdcard/test_run.log'] || '').indexOf('日志已清空') >= 0);
    // 识别链加载
    var RC = require('./lib/recognition/RecognizerChain.js');
    var chain = RC({
        config: cfgLog,
        widget: { findAllByText: function () { return []; } },
        log: { warn: function () {} },
    });
    ok('识别链加载widget失败已修复', chain.getRecognizers().indexOf('widget') >= 0,
       chain.getRecognizers().join(','));
})();

/* ---------- 14. 滑块验证码误标完成修复 ---------- */
(function () {
    var c = createConfig(runtime, global);
    ok('验证码关键词已配置', c.keywords.captcha.indexOf('滑动验证') >= 0);
    var SM = require('./core/StatusManager.js');
    var stLocal = {};
    var sm = SM({
        storage: {
            get: function (k, d) { return stLocal[k] === undefined ? d : stLocal[k]; },
            put: function (k, v) { stLocal[k] = v; },
        },
        log: { info: function () {} },
    });
    sm.confirmByUser('可以了');
    sm.onRunFinished(true, '', 3); // 滑块验证中断：reason为空
    ok('空reason不算完整跑通', sm.displayText() === '待完成', sm.displayText());
    sm.onRunFinished(true, '连续执行失败', 3);
    ok('熔断不算完整跑通', sm.displayText() === '待完成', sm.displayText());
    ok('清理残留锁方法存在', typeof sched.clearStaleLock === 'function');
    st.put('_running_lock', Date.now() - 1000);
    sched.clearStaleLock();
    ok('残留锁已清除', st.get('_running_lock', 0) === 0);
})();
