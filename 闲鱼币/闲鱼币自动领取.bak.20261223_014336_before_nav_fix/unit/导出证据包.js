/**
 * 导出证据包 - 独立辅助工具（增量）
 * 参考 Ant-Manor 的证据化排障（日志 + 截图 + 配置快照）
 *
 * 打包：运行日志、当前截图、合并配置摘要、运行时数据 -> /sdcard/Download/xianyu_evidence_<时间戳>/
 */
"ui";

var MainExecutor = require('../core/MainExecutor.js');
var ConfigCenter = require('../core/ConfigCenter.js');
var RuntimeStore = require('../core/RuntimeStore.js');

ui.layout(
    <vertical bg="#14141c" padding="12">
        <text text="导出证据包" textSize="16sp" textColor="#FF7A00" gravity="center" marginBottom="6"/>
        <button id="exportBtn" text="导出" w="*" bg="#FF7A00" textColor="#fff" textSize="13sp" radius="6"/>
        <text id="status" text="" textSize="11sp" textColor="#cfcfdb" marginTop="10"/>
    </vertical>
);

ui.exportBtn.on('click', function () {
    var ex = null;
    try {
        ex = MainExecutor(runtime, global);
        var d = new Date();
        var stamp = d.getFullYear() + '' + (d.getMonth() + 1) + '' + d.getDate() + '_' +
                    d.getHours() + '' + d.getMinutes() + '' + d.getSeconds();
        var dir = '/sdcard/Download/xianyu_evidence_' + stamp;
        if (!files.exists(dir)) files.mkdir(dir);

        // 1. 日志快照
        try {
            var lines = ex.getLog().getLines().join('\n');
            files.write(dir + '/runtime.log', lines);
        } catch (e) {}

        // 2. 截图
        try {
            var img = images.captureScreen();
            if (img) { images.save(img, dir + '/screenshot.png'); img.recycle(); }
        } catch (e) {}

        // 3. 配置摘要（不含敏感）
        try {
            var cc = ConfigCenter({
                config: ex.getConfig(),
                storage: { get: function (k, dv) { return dv; }, put: function () {} },
                log: ex.getLog(),
            });
            files.write(dir + '/config.json', JSON.stringify(cc.merge(), null, 2));
        } catch (e) {}

        // 4. 运行时数据
        try {
            var rs = RuntimeStore({
                storage: { get: function () { return null; }, put: function () {} },
                config: ex.getConfig(), log: ex.getLog(),
            });
            files.write(dir + '/runtime.json', JSON.stringify(rs.get(), null, 2));
        } catch (e) {}

        ui.status.attr('text', '已导出: ' + dir);
        toast('证据包已导出');
    } catch (e) {
        ui.status.attr('text', '导出失败: ' + e);
    }
});
