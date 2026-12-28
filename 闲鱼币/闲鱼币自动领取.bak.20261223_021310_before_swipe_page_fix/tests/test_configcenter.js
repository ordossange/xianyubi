/**
 * 配置中心单元测试
 */
var CC = require('./core/ConfigCenter.js');

function ok(name, cond, extra) {
    if (cond) print('PASS cfg: ' + name);
    else print('FAIL cfg: ' + name + (extra !== undefined ? ' -> ' + extra : ''));
}

function makeDeps(baseCfg) {
    var store = {};
    return {
        config: baseCfg,
        storage: {
            get: function (k, d) { return store[k] === undefined ? d : store[k]; },
            put: function (k, v) { store[k] = v; },
        },
        log: { warn: function () {}, info: function () {} },
    };
}

/* 确保 device.getAndroidId 存在（测试桩） */
if (typeof device !== 'undefined' && !device.getAndroidId) {
    device.getAndroidId = function () { return 'test-device-id'; };
}

/* 1) 合并优先级：local > imported(default) > base，session 最高 */
(function () {
    var base = { schedule: { taskMaxRound: 80 }, recognition: { mode: 'auto' } };
    var deps = makeDeps(base);
    deps.storage.put('config_override', { schedule: { taskMaxRound: 50 } });
    var cc = CC(deps);
    var m = cc.merge();
    ok('本地覆盖生效', m.schedule.taskMaxRound === 50, m.schedule.taskMaxRound);
    ok('基础配置保留', m.recognition.mode === 'auto', m.recognition.mode);
    cc.setSessionOverride({ schedule: { taskMaxRound: 30 } });
    m = cc.merge();
    ok('会话覆盖最高', m.schedule.taskMaxRound === 30, m.schedule.taskMaxRound);
    cc.clearSessionOverride();
    ok('清除会话覆盖', cc.merge().schedule.taskMaxRound === 50);
})();

/* 2) 配置校验 */
(function () {
    var base = { recognition: { chain: ['widget', 'bad'], fallbackPoints: { A: { x: 10, y: 20 } } } };
    var cc = CC(makeDeps(base));
    var v = cc.validate(base);
    ok('校验未知识别器', !v.ok && v.errors.length >= 1, v.errors.join('|'));
    var good = { recognition: { chain: ['widget'], fallbackPoints: { A: { x: 10, y: 20 } } } };
    ok('校验合法配置', cc.validate(good).ok);
})();

/* 3) 导出/导入 + 设备绑定 */
(function () {
    var base = { recognition: { chain: ['widget'], fallbackPoints: { A: { x: 5, y: 6 } } } };
    var cc = CC(makeDeps(base));
    var path = '/sdcard/test_cfg.cfg';
    var exported = cc.exportConfig(base, path);
    ok('导出成功', exported === true);
    var loaded = cc.loadImported(path);
    ok('导入成功', loaded !== null && loaded.recognition.fallbackPoints.A.x === 5, loaded ? loaded.recognition.fallbackPoints.A.x : 'null');
    // 设备变更 -> 导入失败
    device.getAndroidId = function () { return 'other-device'; };
    var loaded2 = cc.loadImported(path);
    ok('设备不匹配拒绝导入', loaded2 === null, loaded2 ? 'loaded' : 'null');
    device.getAndroidId = function () { return 'test-device-id'; };
})();

/* 4) 损坏配置回退 */
(function () {
    var cc = CC(makeDeps({}));
    __mock.files['/sdcard/broken.cfg'] = 'garbage-not-valid';
    ok('损坏配置返回null', cc.loadImported('/sdcard/broken.cfg') === null);
})();

/* 5) 运行时数据管理 */
(function () {
    var RS = require('./core/RuntimeStore.js');
    var st = {};
    var rs = RS({
        storage: {
            get: function (k, d) { return st[k] === undefined ? d : st[k]; },
            put: function (k, v) { st[k] = v; },
        },
        config: { runtime: { exportFile: '/sdcard/rt.json' } },
        log: { warn: function () {}, info: function () {} },
    });
    rs.recordRun({ done: 3, skipped: 1, failed: 0, reason: '到底' });
    var s = rs.get();
    ok('运行时累计完成', s.doneTotal === 3 && s.skippedTotal === 1, JSON.stringify(s));
    rs.recordRun({ done: 2, reason: '停止' });
    ok('运行时二次累计', rs.get().doneTotal === 5 && rs.get().runs === 2);
    ok('运行时导出', rs.exportFile() === true);
    ok('运行时导入', rs.importFile() === true);
})();
