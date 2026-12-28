/**
 * 设备适配自检：验证坐标换算、机型预设、配置合并是否符合预期
 * 纯逻辑检查，不操作闲鱼，可安全运行。
 */
"ui";

ui.layout(
    <vertical bg="#14141c" padding="16">
        <text text="设备适配自检" textSize="18sp" textColor="#FF7A00" gravity="center" marginBottom="10"/>
        <button id="runBtn" text="运行自检" w="*" bg="#FF7A00" textColor="#fff" textSize="15sp" radius="8"/>
        <scroll id="s" w="*" h="440" bg="#1c1c26" radius="8" marginTop="10">
            <text id="out" text="" textSize="11sp" textColor="#cfcfdb"/>
        </scroll>
    </vertical>
);

ui.runBtn.on('click', function () {
    var out = [];
    function chk(name, cond, extra) {
        out.push((cond ? '✅ ' : '❌ ') + name + (extra ? ' → ' + extra : ''));
    }
    try {
        var ex = require('../core/MainExecutor.js')(runtime, global);
        var a = ex.getAdapter();
        var info = a.getInfo();
        var cfg = ex.getConfig();

        chk('分辨率读取', info.width > 0 && info.height > 0, info.key);
        chk('SDK 读取', info.sdk >= 24, 'API ' + info.sdk);
        chk('缩放系数有效', info.scaleX > 0 && info.scaleY > 0,
            info.scaleX.toFixed(3) + '/' + info.scaleY.toFixed(3));

        var p = a.point({ x: 540, y: 1200 });
        chk('中心点换算', p.x > 0 && p.x < info.width && p.y > 0 && p.y < info.height,
            '(' + p.x + ',' + p.y + ')');
        var oob = a.point({ x: 99999, y: 99999 });
        chk('越界坐标钳制', oob.x <= info.width && oob.y <= info.height,
            '(' + oob.x + ',' + oob.y + ')');
        var abs = a.point({ x: 100, y: 200, absolute: true });
        chk('绝对坐标保留', abs.x === 100 && abs.y === 200, '(' + abs.x + ',' + abs.y + ')');
        chk('配置加载', !!cfg.app && !!cfg.nav && !!cfg.keywords);
        chk('截图接口存在', typeof images !== 'undefined' && typeof images.captureScreen === 'function');
        chk('无障碍接口存在', typeof selector === 'function' && typeof click === 'function');
    } catch (e) {
        out.push('❌ 自检异常: ' + e);
    }
    ui.out.attr('text', out.join('\n'));
    toast('自检完成');
});
