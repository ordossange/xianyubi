/**
 * ADB 真机验证流程的 AutoJs6 等价实现
 *
 * 来源：2026-12-22 在 Redmi M2007J17C (1080x2400, density 440) 上
 *       用 adb shell uiautomator dump + input tap 逐步跑通的流程。
 *
 * ADB 步骤 <-> AutoJs 步骤（坐标完全一致，参考分辨率 1080x2400）：
 *   1. adb shell am start -n com.taobao.idlefish/...InitActivity
 *      -> app.launch("com.taobao.idlefish")
 *   2. input tap 959 2155            -> clickPoint(959,2155)  底部「我的」
 *      （控件：content-desc="我的，未选中状态" bounds [860,2132][1058,2179]）
 *   3. input tap 214 2008            -> clickPoint(214,2008)  个人页「闲鱼币」
 *      （控件：id=personal_my_community_coin_root bounds [22,1885][407,2132]）
 *   4. input tap 970 1372            -> clickPoint(970,1372)  币中心「赚更多」
 *   5. 验证出现「去完成」            -> 检查 text("去完成") 控件
 *
 * 本脚本只做导航验证，不执行任何任务/领奖，可安全反复运行。
 */
"ui";

ui.layout(
    <vertical bg="#14141c" padding="16">
        <text text="ADB 等价流程验证" textSize="18sp" textColor="#FF7A00" gravity="center" marginBottom="8"/>
        <text text="1080x2400 · 点「开始」后请勿操作手机" textSize="11sp" textColor="#8a8a9c" gravity="center" marginBottom="10"/>
        <button id="runBtn" text="开始验证" w="*" bg="#FF7A00" textColor="#fff" textSize="15sp" radius="8"/>
        <scroll id="logScroll" w="*" h="400" bg="#1c1c26" radius="8" marginTop="10">
            <text id="logText" text="" textSize="11sp" textColor="#cfcfdb"/>
        </scroll>
    </vertical>
);

var lines = [];
function log(s) {
    lines.push(s);
    ui.logText.attr('text', lines.join('\n'));
    console.log('[验证] ' + s);
}

// 与 ADB 完全一致的坐标（1080x2400）
var P = {
    meTab: { x: 959, y: 2155 },
    coinEntry: { x: 214, y: 2008 },
    earnMore: { x: 975, y: 1380 },
};

function tap(p, note) {
    log('点击 ' + note + ' (' + p.x + ',' + p.y + ')');
    click(p.x, p.y);
    sleep(1200);
}

function existsText(t) {
    try { return !!text(t).findOnce(); } catch (e) { return false; }
}

function verify() {
    lines = [];
    log('=== ADB 等价流程验证开始 ===');

    try { log('分辨率: ' + device.width + 'x' + device.height); } catch (e) {}

    // 步骤1：启动闲鱼（等价 adb shell am start ... InitActivity）
    log('步骤1 启动闲鱼 com.taobao.idlefish');
    app.launch('com.taobao.idlefish');
    sleep(2500);

    // 步骤2：底部「我的」（等价 input tap 959 2155）
    // 控件优先：content-desc="我的，未选中状态"
    var me = null;
    try { me = desc('我的，未选中状态').findOnce(); } catch (e) {}
    if (me) {
        log('步骤2 控件命中「我的，未选中状态」，点击控件');
        me.click();
    } else {
        tap(P.meTab, '底部「我的」');
    }
    sleep(1500);
    log('  验证「我的」页: ' + (existsText('闲鱼币') ? 'OK' : '未发现闲鱼币'));

    // 步骤3：个人页「闲鱼币」（等价 input tap 214 2008）
    var coinRoot = null;
    try { coinRoot = id('com.taobao.idlefish:id/personal_my_community_coin_root').findOnce(); } catch (e) {}
    if (coinRoot) {
        log('步骤3 控件命中 personal_my_community_coin_root，点击控件');
        coinRoot.click();
    } else {
        tap(P.coinEntry, '个人页「闲鱼币」');
    }
    sleep(2500);
    var act = '';
    try { act = device.getCurrentActivity() || ''; } catch (e) {}
    log('  当前 Activity: ' + act);
    log('  验证币中心: ' + (act.toLowerCase().indexOf('webview') >= 0 ? 'OK' : '未进入 WebHybridActivity'));

    // 步骤4：币中心「赚更多」（等价 input tap 970 1372）
    tap(P.earnMore, '币中心「赚更多」');
    sleep(2500);

    // 步骤5：验证任务列表
    var goDo = null;
    try { goDo = text('去完成').findOnce(); } catch (e) {}
    log('步骤5 验证任务列表「去完成」: ' + (goDo ? 'OK' : '未发现'));
    if (goDo) {
        var b = goDo.bounds();
        log('  首个「去完成」bounds [' + b.left + ',' + b.top + '][' + b.right + ',' + b.bottom + ']');
    }
    log('=== 验证结束 ===');
    return !!goDo;
}

ui.runBtn.on('click', function () {
    ui.runBtn.attr('enabled', false);
    threads.start(function () {
        try { verify(); } catch (e) { log('异常: ' + e); }
        ui.run(function () { ui.runBtn.attr('enabled', true); });
    });
});
