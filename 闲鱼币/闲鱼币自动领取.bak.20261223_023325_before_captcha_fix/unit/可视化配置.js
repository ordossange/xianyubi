/**
 * 可视化配置 - 增量工具（独立于 main.js，不改动现有入口）
 *
 * 功能：
 *   1. 查看当前合并后的配置摘要
 *   2. 编辑识别链 / OCR 引擎 / 区域 / 颜色 / 保底坐标（JSON 编辑）
 *   3. 导出 local_config.cfg（加密+设备绑定）
 *   4. 从 local_config.cfg 导入
 *   5. 复制设备 ID（用于跨设备说明）
 */
"ui";

ui.layout(
    <vertical bg="#14141c" padding="16">
        <text text="可视化配置 · 闲鱼币自动领取" textSize="18sp" textColor="#FF7A00" gravity="center" marginBottom="8"/>
        <text id="deviceInfo" text="设备: -" textSize="11sp" textColor="#8a8a9c" gravity="center" marginBottom="8"/>
        <text text="配置 JSON（识别链 / OCR / 颜色 / 保底坐标）" textSize="12sp" textColor="#cfcfdb" marginBottom="4"/>
        <scroll h="360" bg="#1c1c26" radius="6" padding="8">
            <input id="cfgInput" w="*" h="360" textSize="11sp" textColor="#cfcfdb"
                   bg="#1c1c26" inputType="textMultiLine" gravity="top"/>
        </scroll>
        <horizontal marginTop="10">
            <button id="saveBtn" text="保存到本地" w="*" textSize="12sp" bg="#FF7A00" textColor="#fff"/>
            <button id="exportBtn" text="导出配置" w="*" textSize="12sp" bg="#2a2a38" textColor="#d8d8e0" marginLeft="8"/>
            <button id="importBtn" text="导入配置" w="*" textSize="12sp" bg="#2a2a38" textColor="#d8d8e0" marginLeft="8"/>
        </horizontal>
        <horizontal marginTop="8">
            <button id="copyIdBtn" text="复制设备ID" w="*" textSize="12sp" bg="#2a2a38" textColor="#d8d8e0"/>
            <button id="validateBtn" text="校验配置" w="*" textSize="12sp" bg="#2a2a38" textColor="#d8d8e0" marginLeft="8"/>
        </horizontal>
        <text id="status" text="" textSize="11sp" textColor="#4CAF50" marginTop="10"/>
    </vertical>
);

var ConfigCenter = require('../core/ConfigCenter.js');
var MainExecutor = require('../core/MainExecutor.js');

var executor = null;
var cc = null;

function init() {
    try {
        executor = MainExecutor(runtime, this);
        cc = ConfigCenter({
            config: executor.getConfig(),
            storage: {
                get: function () { return {}; },
                put: function () {},
            },
            log: executor.getLog(),
        });
        ui.deviceInfo.attr('text', '设备ID: ' + cc.getDeviceId() + ' | 分辨率: ' + cc.getResolutionKey());
        var merged = executor.getConfig();
        ui.cfgInput.attr('text', JSON.stringify(merged.recognition, null, 2));
    } catch (e) {
        ui.status.attr('text', '初始化失败: ' + e);
    }
}

ui.saveBtn.on('click', function () {
    try {
        var obj = JSON.parse(ui.cfgInput.attr('text'));
        executor.saveOverride({ recognition: obj });
        ui.status.attr('text', '已保存，下次启动生效');
    } catch (e) {
        ui.status.attr('text', 'JSON 解析失败: ' + e);
    }
});

ui.exportBtn.on('click', function () {
    try {
        var cfg = executor.getConfig();
        cfg.recognition = JSON.parse(ui.cfgInput.attr('text'));
        var ok = cc.exportConfig(cfg);
        ui.status.attr('text', ok ? '已导出: ' + cc.getConfigFilePath() : '导出失败');
    } catch (e) {
        ui.status.attr('text', '导出失败: ' + e);
    }
});

ui.importBtn.on('click', function () {
    try {
        var imported = cc.loadImported();
        if (!imported) { ui.status.attr('text', '导入失败：文件不存在或设备不匹配'); return; }
        ui.cfgInput.attr('text', JSON.stringify(imported.recognition || imported, null, 2));
        ui.status.attr('text', '已导入（点"保存到本地"生效）');
    } catch (e) {
        ui.status.attr('text', '导入异常: ' + e);
    }
});

ui.copyIdBtn.on('click', function () {
    setClip(cc.getDeviceId());
    ui.status.attr('text', '设备ID已复制');
});

ui.validateBtn.on('click', function () {
    try {
        var obj = JSON.parse(ui.cfgInput.attr('text'));
        var v = cc.validate({ recognition: obj });
        ui.status.attr('text', v.ok ? '校验通过' : '校验失败: ' + v.errors.join('; '));
    } catch (e) {
        ui.status.attr('text', 'JSON 解析失败: ' + e);
    }
});

init();
