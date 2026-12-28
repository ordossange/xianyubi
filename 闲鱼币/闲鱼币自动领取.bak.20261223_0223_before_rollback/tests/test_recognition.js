/**
 * 识别链单元测试（quickjs 环境，由 run_tests.py 注入）
 */
var RC = require('./lib/recognition/RecognizerChain.js');

function ok(name, cond, extra) {
    if (cond) print('PASS recog: ' + name);
    else print('FAIL recog: ' + name + (extra !== undefined ? ' -> ' + extra : ''));
}

/* 1) 默认配置下识别链仅 widget 可用（其余未启用），保证零开销 */
(function () {
    var w = {
        findAllByText: function (k) {
            return k === '去完成' ? [{ x: 900, y: 300, _source: 'widget' }] : [];
        },
    };
    var chain = RC({
        config: { recognition: { chain: ['widget'] } },
        widget: w, log: { warn: function () {}, info: function () {} },
    });
    var names = chain.getRecognizers();
    ok('默认仅widget识别器', names.length === 1 && names[0] === 'widget', names.join(','));
    var r = chain.find({ name: '去完成', keywords: ['去完成'] });
    ok('widget命中返回', r.length === 1 && r[0]._source === 'widget', r.length);
})();

/* 2) widget 未命中 -> 逐级降级 -> 全部失败 -> fallbackPoints 保底 */
(function () {
    var chain = RC({
        config: {
            recognition: {
                chain: ['widget'],
                fallbackPoints: { '赚更多': { x: 970, y: 1372 } },
            },
        },
        widget: { findAllByText: function () { return []; } },
        automator: { clickPoint: function () {} },
        log: { warn: function () {}, info: function () {} },
    });
    var r = chain.find({ name: '赚更多', keywords: ['赚更多'] });
    ok('全失败走人工保底', r.length === 1 && r[0]._source === 'fallback', r.length);
    ok('保底坐标正确', r[0].x === 970 && r[0].y === 1372, r[0].x + ',' + r[0].y);
})();

/* 3) 识别器异常被隔离，不中断链 */
(function () {
    var chain = RC({
        config: { recognition: { chain: ['widget'], fallbackPoints: { '目标': { x: 10, y: 20 } } } },
        widget: {
            findAllByText: function () { throw new Error('模拟控件异常'); },
        },
        automator: { clickPoint: function () {} },
        log: { warn: function () {}, info: function () {} },
    });
    var r = chain.find({ name: '目标', keywords: ['目标'] });
    ok('异常隔离后仍保底', r.length === 1 && r[0]._source === 'fallback', r.length);
    ok('异常被记录', chain.getStats().errors >= 1, chain.getStats().errors);
})();

/* 4) 统计按来源累计 */
(function () {
    var chain = RC({
        config: { recognition: { chain: ['widget'] } },
        widget: { findAllByText: function () { return [{ x: 1, y: 2 }]; } },
        log: { warn: function () {}, info: function () {} },
    });
    chain.find({ name: 'A', keywords: ['A'] });
    chain.find({ name: 'A', keywords: ['A'] });
    var s = chain.getStats();
    ok('统计总数', s.total === 2, s.total);
    ok('统计按来源', s.bySource.widget === 2, s.bySource.widget);
})();
