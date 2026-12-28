/**
 * 调试工具：dump 当前页面控件信息（text / desc / id / class / bounds）
 * 用途：适配新机型或新版闲鱼时，确认控件文案与坐标。
 * 输出同时写入 /sdcard/Download/xianyu_layout_dump.txt
 */
"ui";

ui.layout(
    <vertical bg="#14141c" padding="16">
        <text text="当前页面布局信息" textSize="18sp" textColor="#FF7A00" gravity="center" marginBottom="10"/>
        <button id="dumpBtn" text="采集当前页面（3秒后）" w="*" bg="#FF7A00" textColor="#fff" textSize="14sp" radius="8"/>
        <scroll id="s" w="*" h="420" bg="#1c1c26" radius="8" marginTop="10">
            <text id="out" text="" textSize="10sp" textColor="#cfcfdb"/>
        </scroll>
    </vertical>
);

function dump() {
    var lines = [];
    lines.push('=== ' + new Date().toLocaleString() + ' ===');
    try {
        lines.push('前台: ' + currentPackage());
        lines.push('Activity: ' + device.getCurrentActivity());
        lines.push('分辨率: ' + device.width + 'x' + device.height);
    } catch (e) {}
    try {
        var all = selector().find();
        for (var i = 0; i < all.size(); i++) {
            var el = all.get(i);
            var t = (el.text() || '').trim();
            var d = (el.desc() || '').trim();
            var idv = el.id() || '';
            var cls = el.className() || '';
            var b = el.bounds();
            if (!t && !d && !idv) continue;
            lines.push('[' + i + '] ' + 't=' + t + ' d=' + d + ' id=' + idv +
                       ' cls=' + cls + ' bounds=[' + b.left + ',' + b.top + '][' + b.right + ',' + b.bottom + ']' +
                       ' click=' + el.clickable());
        }
    } catch (e) {
        lines.push('dump 异常: ' + e);
    }
    var text = lines.join('\n');
    ui.out.attr('text', text);
    try { files.append('/sdcard/Download/xianyu_layout_dump.txt', text + '\n'); } catch (e) {}
    toast('已采集 ' + lines.length + ' 行');
}

ui.dumpBtn.on('click', function () {
    toast('3 秒后采集，请切到目标页面');
    setTimeout(dump, 3000);
});
