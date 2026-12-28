/**
 * 区域校验悬浮窗 - 独立辅助工具（增量）
 * 参考 Ant-Manor 的 蚂蚁新村悬浮窗显示-音量上键关闭.js
 *
 * 读取 config.recognition.ocr.regions / color.regions，
 * 用悬浮窗在每个区域画半透明框，验证区域是否对准目标。
 * 音量上键关闭。
 */
"ui";

var ConfigCenter = require('../core/ConfigCenter.js');
var MainExecutor = require('../core/MainExecutor.js');

ui.layout(
    <vertical bg="#14141c" padding="12">
        <text text="区域校验悬浮窗" textSize="16sp" textColor="#FF7A00" gravity="center" marginBottom="6"/>
        <text text="显示配置中的 OCR/颜色区域框，按音量上键关闭" textSize="10sp" textColor="#8a8a9c" gravity="center" marginBottom="8"/>
        <button id="showBtn" text="显示区域框" w="*" bg="#FF7A00" textColor="#fff" textSize="13sp" radius="6"/>
        <text id="info" text="" textSize="11sp" textColor="#cfcfdb" marginTop="10"/>
    </vertical>
);

var regions = [];
var floatyWindows = [];

function collectRegions() {
    var ex = MainExecutor(runtime, global);
    var cc = ConfigCenter({
        config: ex.getConfig(), storage: { get: function (k, d) { return d; }, put: function () {} },
        log: ex.getLog(),
    });
    var cfg = cc.merge();
    var rec = cfg.recognition || {};
    var out = [];
    var ocr = (rec.ocr && rec.ocr.regions) || {};
    var color = (rec.color && rec.color.regions) || {};
    for (var k in ocr) out.push({ name: 'OCR:' + k, box: ocr[k] });
    for (var k2 in color) out.push({ name: 'Color:' + k2, box: color[k2] });
    return out;
}

ui.showBtn.on('click', function () {
    regions = collectRegions();
    if (!regions.length) {
        ui.info.attr('text', '未配置任何区域，请先在「可视化配置」中设置');
        return;
    }
    var lines = [];
    for (var i = 0; i < regions.length; i++) {
        var r = regions[i];
        lines.push(r.name + ': [' + r.box.x + ',' + r.box.y + ',' + r.box.w + ',' + r.box.h + ']');
        try {
            // 避免 XML 字面量（部分解析器不兼容），用纯 JS 创建悬浮窗
            var w = floaty.window(
                '<frame bg="#66FF0000" w="' + r.box.w + '" h="' + r.box.h + '"/>'
            );
            w.setPosition(r.box.x, r.box.y);
            floatyWindows.push(w);
        } catch (e) {}
    }
    ui.info.attr('text', lines.join('\n'));
    toast('已显示 ' + regions.length + ' 个区域框，按音量上键关闭');
    events.observeKey();
    events.on('key_down', function (keyCode) {
        if (keyCode === KeyEvent.KEYCODE_VOLUME_UP) {
            for (var j = 0; j < floatyWindows.length; j++) {
                try { floatyWindows[j].close(); } catch (e) {}
            }
            floatyWindows = [];
            toast('区域框已关闭');
        }
    });
});
