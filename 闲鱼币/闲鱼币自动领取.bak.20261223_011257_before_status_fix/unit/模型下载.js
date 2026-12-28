/**
 * YOLO 模型下载 - 独立辅助工具（增量）
 * 参考 Ant-Manor 的 独立工具/庄园模型下载.js
 *
 * 从指定 URL 下载 YOLO 模型到 config.recognition.yolo.modelDir。
 * 默认 URL 可留空，用户手动填入（避免内置不可信地址）。
 */
"ui";

var ConfigCenter = require('../core/ConfigCenter.js');
var MainExecutor = require('../core/MainExecutor.js');

ui.layout(
    <vertical bg="#14141c" padding="12">
        <text text="YOLO 模型下载" textSize="16sp" textColor="#FF7A00" gravity="center" marginBottom="6"/>
        <text text="模型目录" textSize="11sp" textColor="#8a8a9c" marginTop="4"/>
        <text id="dirText" text="-" textSize="11sp" textColor="#cfcfdb"/>
        <text text="模型文件 URL（留空则仅显示目录）" textSize="11sp" textColor="#8a8a9c" marginTop="8"/>
        <input id="urlInput" w="*" textSize="11sp" hint="https://.../model.bin"/>
        <button id="downloadBtn" text="下载" w="*" bg="#FF7A00" textColor="#fff" textSize="13sp" radius="6" marginTop="10"/>
        <text id="status" text="" textSize="11sp" textColor="#cfcfdb" marginTop="8"/>
    </vertical>
);

var ex = null;
try {
    ex = MainExecutor(runtime, global);
    var cfg = ex.getConfig();
    ui.dirText.attr('text', cfg.recognition.yolo.modelDir);
} catch (e) {
    ui.status.attr('text', '初始化失败: ' + e);
}

ui.downloadBtn.on('click', function () {
    var url = ui.urlInput.attr('text');
    if (!url) { toast('请先填写模型 URL'); return; }
    if (!ex) return;
    var dir = ex.getConfig().recognition.yolo.modelDir;
    try {
        if (!files.exists(dir)) files.mkdir(dir);
        var name = url.substring(url.lastIndexOf('/') + 1) || 'model.bin';
        var target = dir + '/' + name;
        ui.status.attr('text', '下载中...');
        threads.start(function () {
            try {
                var res = http.get(url);
                files.write(target, res.body.bytes());
                ui.run(function () { ui.status.attr('text', '已下载: ' + target); });
                toast('模型下载完成');
            } catch (e) {
                ui.run(function () { ui.status.attr('text', '下载失败: ' + e); });
            }
        });
    } catch (e) {
        ui.status.attr('text', '下载失败: ' + e);
    }
});
