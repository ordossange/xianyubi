/**
 * 机型配置预设
 *
 * 每个预设以「宽x高」为 key（如 "1080x2400"）。
 * 字段与 config.js 同结构，启动时由 DeviceAdapter 深度合并到 config，
 * 优先级：config 默认 < 机型预设 < 本地 storages 覆盖。
 *
 * 新增机型：运行 unit/设备信息采集.js，把输出的 profile 片段粘贴到这里，
 *          或直接在脚本 GUI 里保存覆盖（推荐，无需改代码）。
 */
function deviceProfiles() {
    return {
        // 参考机型（已验证）
        "1080x2376": {
            nav: {
                homeMePoint: { x: 954, y: 2353 },
                meSwipeFrom: { x: 540, y: 1750 },
                meSwipeTo: { x: 540, y: 900 },
                meCoinCandidates: [
                    { x: 130, y: 1554 }, { x: 130, y: 1609 },
                    { x: 182, y: 1676 }, { x: 264, y: 1805 },
                ],
            },
            coinCenter: {
                entries: [
                    { name: "前进获得闲鱼币", x: 540, y: 1342 },
                    { name: "赚更多", x: 970, y: 1462 },
                ],
            },
            capture: { auth: { startFallbackPoint: { x: 845, y: 1754 } } },
        },

        // 魅族 16x / 1080x2160（bjc5233 参考项目验证机型，最小宽度 380）
        "1080x2160": {
            nav: {
                homeMePoint: { x: 954, y: 2137 },
                meSwipeFrom: { x: 540, y: 1600 },
                meSwipeTo: { x: 540, y: 820 },
            },
        },

        // 常见 720p 机型
        "720x1600": {
            nav: {
                homeMePoint: { x: 636, y: 1582 },
                meSwipeFrom: { x: 360, y: 1180 },
                meSwipeTo: { x: 360, y: 600 },
            },
        },

        // Redmi M2007J17C (gauguinpro) / MIUI V14 / Android 12 — ADB 真机实测 2026-12-22
        // 注意：底部 Tab 在 y=2132~2179，而非屏幕底部 2400；导航栏占约 220px。
        "1080x2400": {
            nav: {
                // content-desc="我的，未选中状态" bounds [860,2132][1058,2179]
                homeMePoint: { x: 959, y: 2155 },
                meSwipeFrom: { x: 540, y: 1750 },
                meSwipeTo: { x: 540, y: 900 },
                // personal_my_community_coin_root bounds [22,1885][407,2132]
                meCoinCandidates: [
                    { x: 214, y: 2008 }, { x: 108, y: 1933 }, { x: 150, y: 1981 },
                ],
                meCoinRootId: "com.taobao.idlefish:id/personal_my_community_coin_root",
                meTabDesc: "我的，未选中状态",
            },
            coinCenter: {
                centerKeywords: ["7327", "公告", "攻略", "7天圈数挑战", "闲鱼币"],
                entries: [
                    { name: "赚更多", x: 970, y: 1372 },
                    { name: "前进获得闲鱼币", x: 540, y: 1342 },
                ],
                goDoText: "去完成",
            },
            capture: { auth: { startFallbackPoint: { x: 845, y: 1772 } } },
            schedule: { scrollY: 1800 },
        },

        // 折叠屏/平板等异常宽高比：强制按比例缩放，禁用固定坐标
        "wide": {
            device: { scaleMode: "auto" },
        },
    };
}

module.exports = deviceProfiles;
