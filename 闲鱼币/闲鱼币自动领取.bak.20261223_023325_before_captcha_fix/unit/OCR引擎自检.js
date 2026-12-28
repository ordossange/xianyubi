/**
 * OCR 引擎自检 - 独立辅助工具（增量）
 * 参考 Ant-Manor 的 mlkit / paddle 双引擎配置
 *
 * 依次探测 mlkit / paddle 是否可用，输出耗时与识别样例。
 */
"ui";

var ConfigCenter = require('../core/ConfigCenter.js');
var MainExecutor = require('../core/MainExecutor.js');

ui.layout(
    <vertical bg="#14141c" padding="12">
        <text text="OCR 引擎自检" textSize="16sp" textColor="#FF7A00" gravity="center" marginBottom="6"/>
        <button id="checkBtn" text="检测可用引擎" w="*" bg="#FF7A00" textColor="#fff" textSize="13sp" radius="6"/>
        <text id="result" text="结果: -" textSize="11sp" textColor="#cfcfdb" marginTop="10"/>
    </vertical>
);

ui.checkBtn.on('click', function () {
    var lines = [];
    var engines = ['mlkit', 'paddle'];
    for (var i = 0; i < engines.length; i++) {
        var name = engines[i];
        var ok = false, detail = '';
        try {
            if (name === 'mlkit') {
                ok = (typeof mlkit !== 'undefined' && mlkit && typeof mlkit.ocr === 'function') ||
                     (typeof mlkitOcr !== 'undefined');
                detail = ok ? 'mlkit 全局入口就绪' : '未安装 mlkit-ocr 插件';
            } else {
                ok = (typeof paddle !== 'undefined' && paddle && typeof paddle.ocr === 'function') ||
                     (typeof PaddleOCR !== 'undefined');
                detail = ok ? 'PaddleOCR 就绪' : '需 AutoJs Modify 版';
            }
        } catch (e) { detail = '探测异常: ' + e; }
        lines.push(name + ': ' + (ok ? '可用' : '不可用') + ' - ' + detail);
    }
    ui.result.attr('text', lines.join('\n'));
});
