/**
 * 第三方 APP 未登录卡启动页退出逻辑 单元测试
 */
var XianyuCoinRunner = require('./core/XianyuCoinRunner.js');
var OCR = require('./lib/recognition/OcrRecognizer.js');

function ok(name, cond, extra) {
    if (cond) print('PASS tp: ' + name);
    else print('FAIL tp: ' + name + (extra !== undefined ? ' -> ' + extra : ''));
}

/* 1) OCR 裁剪图相对坐标必须加上区域偏移 x0/y0 */
(function () {
    var cfg = {
        recognition: {
            ocr: {
                engines: ['mlkit'],
                regions: { R: { x: 0, y: 1700, w: 1080, h: 700 } },
            },
        },
    };
    var globalStub = {
        mlkit: {
            ocr: function (sub) {
                return [{ text: '不同意', score: 0.95,
                    bounds: { left: 80, top: 50, right: 200, bottom: 100,
                        centerX: function () { return 140; },
                        centerY: function () { return 75; } } }];
            },
        },
        images: {
            captureScreen: function () {
                return { getWidth: function () { return 1080; },
                         getHeight: function () { return 2400; },
                         recycle: function () {} };
            },
            clip: function (img, x, y, w, h) { return { x: x, y: y, w: w, h: h }; },
        },
    };
    // 挂载到全局供 OcrRecognizer 动态探测
    global.mlkit = globalStub.mlkit;
    global.images = globalStub.images;
    var ocr = OCR({
        config: cfg, adapter: { scaleX: 1, scaleY: 1 },
        log: { warn: function () {} },
    });
    var hits = ocr.findInRegion('R', ['不同意']);
    ok('OCR识别出拒绝词', hits.length === 1 && hits[0].text === '不同意', hits.length);
    ok('OCR绝对坐标=偏移+相对', hits[0].x === 140 && hits[0].y === 1775,
       hits[0].x + ',' + hits[0].y);
})();

/* 2) 第三方前台：OCR识别「不同意」并点击退出 */
(function () {
    var cfg = JSON.parse(JSON.stringify(cfgA));
    var clicked = [];
    var fakePkg = 'com.other.unlogged.app';
    var autStub = {
        isXianyu: function () { return false; },
        foregroundPackage: function () { return fakePkg; },
        clickPoint: function (p) { clicked.push(p); },
        back: function () {},
        multiBack: function (checker) { return checker(); },
    };
    var wStub = { findAllByText: function () { return []; }, exists: function () { return false; } };
    var chainStub = {
        findOcrInRegion: function (box, keys) {
            return [{ text: '不同意', x: 300, y: 2100, score: 0.95, width: 140, height: 60 }];
        },
    };
    var r = XianyuCoinRunner({
        config: cfg, adapter: adapter, common: common, widget: wStub,
        automator: autStub, capture: SR.get('ScreenCapture'), floaty: SR.get('FloatyUtil'),
        scheduler: sched, log: log, storage: st, BaseTaskRunner: BaseTaskRunner,
        recognizerChain: chainStub,
    });
    autStub.isXianyu = function () { return clicked.length > 0; }; // 点击后回闲鱼
    var okExit = r.exitThirdPartyByDisagree();
    ok('第三方拒绝按钮点击退出', clicked.length === 1 && autStub.isXianyu(),
       'ok=' + okExit + ' clicks=' + clicked.length);
    ok('点击坐标来自OCR', clicked[0].x === 300 && clicked[0].y === 2100,
       clicked[0] ? clicked[0].x + ',' + clicked[0].y : 'none');
})();

/* 3) 闲鱼前台绝不点「不同意」 */
(function () {
    var cfg = JSON.parse(JSON.stringify(cfgA));
    var clicked = [];
    var r = XianyuCoinRunner({
        config: cfg, adapter: adapter, common: common, widget: w,
        automator: { isXianyu: function () { return true; },
                     foregroundPackage: function () { return 'com.taobao.idlefish'; },
                     clickPoint: function (p) { clicked.push(p); } },
        capture: SR.get('ScreenCapture'), floaty: SR.get('FloatyUtil'),
        scheduler: sched, log: log, storage: st, BaseTaskRunner: BaseTaskRunner,
        recognizerChain: { findOcrInRegion: function () {
            return [{ text: '不同意', x: 300, y: 2100, score: 0.99 }];
        } },
    });
    ok('闲鱼前台不触发拒绝点击', r.exitThirdPartyByDisagree() === false && clicked.length === 0);
})();

/* 4) OCR只识别到「同意」时绝不点击（禁止词防护） */
(function () {
    var cfg = JSON.parse(JSON.stringify(cfgA));
    var clicked = [];
    var pkg = 'com.other.app';
    var autStub = {
        isXianyu: function () { return false; },
        foregroundPackage: function () { return pkg; },
        clickPoint: function (p) { clicked.push(p); },
        back: function () {},
        multiBack: function (checker) { return checker(); },
    };
    var r = XianyuCoinRunner({
        config: cfg, adapter: adapter, common: common,
        widget: { findAllByText: function () { return []; }, exists: function () { return false; } },
        automator: autStub, capture: SR.get('ScreenCapture'), floaty: SR.get('FloatyUtil'),
        scheduler: sched, log: log, storage: st, BaseTaskRunner: BaseTaskRunner,
        recognizerChain: { findOcrInRegion: function () {
            return [{ text: '同意并继续', x: 700, y: 2100, score: 0.99 }];
        } },
    });
    r.exitThirdPartyByDisagree();
    ok('禁止词同意不点击', clicked.length === 0, clicked.length);
})();

/* 5) 强恢复兜底：home + launchApp + enterTaskList */
(function () {
    var cfg = JSON.parse(JSON.stringify(cfgA));
    var calls = [];
    var r = XianyuCoinRunner({
        config: cfg, adapter: adapter, common: common, widget: w,
        automator: {
            home: function () { calls.push('home'); },
            launchApp: function () { calls.push('launchApp'); },
            isXianyu: function () { return false; },
            foregroundPackage: function () { return 'com.other'; },
            clickPoint: function () {}, back: function () {},
        },
        capture: SR.get('ScreenCapture'), floaty: SR.get('FloatyUtil'),
        scheduler: sched, log: log, storage: st, BaseTaskRunner: BaseTaskRunner,
    });
    r.forceReopenXianyu();
    ok('强恢复执行home+launchApp',
       calls.indexOf('home') >= 0 && calls.indexOf('launchApp') >= 0, calls.join(','));
})();
