/**
 * SwipeGuard 滑动页面白名单与安全轨迹 单元测试
 */
var SG = require('./core/SwipeGuard.js');

function ok(name, cond, extra) {
    if (cond) print('PASS swipe: ' + name);
    else print('FAIL swipe: ' + name + (extra !== undefined ? ' -> ' + extra : ''));
}

function make(pageText, browse) {
    return SG({
        config: {
            browse: { safeTopRatio: 0.22, safeBottomRatio: 0.88, minSwipeRatio: 0.12,
                      productKeywords: ['加入购物车', '立即购买', '宝贝详情'] },
            navigation: { taskListKeywords: ['去完成', '领取奖励'],
                          postDetailKeywords: ['发评论', '点赞', '收藏'] },
        },
        widget: { visibleText: function () { return pageText; } },
        automator: { isXianyu: function () { return true; },
                     foregroundPackage: function () { return 'com.taobao.idlefish'; } },
        log: { info: function () {} },
    });
}

/* 1) 页面分类 */
(function () {
    ok('任务列表分类', make('去完成 领取奖励', true).classifyPage() === 'task_list');
    ok('帖子详情分类', make('发评论 点赞 收藏', true).classifyPage() === 'post_detail');
    ok('商品详情分类', make('加入购物车 立即购买', true).classifyPage() === 'product_detail');
    ok('浏览目标页分类', make('活动页面 浏览好物', true).classifyPage() === 'browse_target');
})();

/* 2) 滑动许可：仅浏览类任务 + 浏览目标页 */
(function () {
    var isBrowse = function (d) { return d === '浏览商品'; };
    ok('浏览类+目标页允许', make('活动页面', true).allowSwipe('浏览商品', isBrowse) === true);
    ok('任务列表禁止滑动', make('去完成', true).allowSwipe('浏览商品', isBrowse) === false);
    ok('帖子页禁止滑动', make('发评论', true).allowSwipe('浏览商品', isBrowse) === false);
    ok('商品页禁止滑动', make('立即购买', true).allowSwipe('浏览商品', isBrowse) === false);
    ok('非浏览类禁止滑动', make('活动页面', true).allowSwipe('签到', isBrowse) === false);
})();

/* 3) 第三方前台禁止滑动 */
(function () {
    var g = SG({
        config: { browse: {}, navigation: {} },
        widget: { visibleText: function () { return '任意页面'; } },
        automator: { isXianyu: function () { return false; },
                     foregroundPackage: function () { return 'com.other.app'; } },
        log: { info: function () {} },
    });
    ok('第三方页禁止滑动', g.allowSwipe('浏览商品', function () { return true; }) === false);
})();

/* 4) 安全轨迹：绝不落入顶部通知栏区（y<0.22h）与底部导航区（y>0.88h） */
(function () {
    var g = make('活动页面', true);
    var h = 2400;
    var b = g.safeBounds(h);
    ok('安全上界=528', b.top === 528, b.top);
    ok('安全下界=2112', b.bottom === 2112, b.bottom);
    // 模拟旧代码的危险轨迹：终点 y=60、回滑起点 y=60
    var p = g.safePath(1000, 60, h);
    ok('危险终点被钳制', p.toY >= b.top && p.toY <= b.bottom, p.toY);
    ok('起点保持在安全区', p.fromY >= b.top && p.fromY <= b.bottom, p.fromY);
    var back = g.safePath(p.toY, p.fromY, h);
    ok('回滑起点不在顶部边缘', back.fromY >= b.top, back.fromY);
    ok('记录钳制次数', g.getStats().clamped >= 1, g.getStats().clamped);
})();

/* 5) 禁止原因统计可追溯 */
(function () {
    var g = make('发评论', true);
    var isBrowse = function () { return true; };
    g.allowSwipe('X', isBrowse);
    g.allowSwipe('X', isBrowse);
    ok('拒绝原因统计', g.getStats().byReason.on_post_detail === 2,
       JSON.stringify(g.getStats().byReason));
})();
