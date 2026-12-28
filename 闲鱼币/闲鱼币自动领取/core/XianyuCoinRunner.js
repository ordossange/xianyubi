/**
 * 闲鱼币自动领取任务（核心业务层）
 *
 * 流程：
 *   1. 申请截图权限（失败不阻断，仅影响图像兜底）
 *   2. 切主应用（处理分身选择框，绝不勾选「记住我的选择」）
 *   3. 进入闲鱼币中心（控件优先 / 坐标兜底 / 滑动查找）
 *   4. 每日签到 + 领取
 *   5. 进入任务列表（「前进获得闲鱼币 / 赚更多」）
 *   6. 遍历任务：购买类跳过，浏览类模拟人工浏览后领奖
 *   7. 滚动加载更多，直到无新任务
 *
 * 所有坐标均经 DeviceAdapter 换算，所有等待/点击均捕获异常。
 */
function XianyuCoinRunner(deps) {
    var self = this;
    var BaseTaskRunner = deps.BaseTaskRunner;
    BaseTaskRunner.call(self, deps);

    var config = deps.config;
    var adapter = deps.adapter;
    var common = deps.common;
    var widget = deps.widget;
    var automator = deps.automator;
    var capture = deps.capture;
    var floaty = deps.floaty;
    var scheduler = deps.scheduler;
    var log = deps.log;

    self.setName('闲鱼币自动领取');

    var popupCounts = {};

    // 【精准修复】滑动页面白名单与安全轨迹（仅用于 runBrowseTask，不改导航/循环）
    var CreateSwipeGuard = require('../core/SwipeGuard.js');
    var swipeGuard = CreateSwipeGuard({
        config: config, widget: widget, automator: automator, log: log,
    });

    // 【新增】弹窗关闭器（OCR + 控件 + 误判防护 + 可追溯日志）
    var popupCloser = null;
    try {
        var CreatePopupCloser = require('../core/PopupCloser.js');
        var ocrRecognizer = null;
        if (deps.recognizerChain && deps.recognizerChain.getRecognizers) {
            var names = deps.recognizerChain.getRecognizers();
            if (names.indexOf('ocr') >= 0 && deps.recognizerChain.findOcrInRegion) {
                ocrRecognizer = deps.recognizerChain;
            }
        }
        popupCloser = CreatePopupCloser({
            config: config, widget: widget, automator: automator, adapter: adapter,
            common: common, log: log, scheduler: scheduler,
            ocrFind: ocrRecognizer ? function (regionName, keys) {
                return ocrRecognizer.findOcrInRegion(regionName, keys);
            } : null,
        });
    } catch (e) {
        log.warn('弹窗关闭器初始化失败（回退旧弹窗逻辑）: ' + e);
    }

    /* ---------------- 工具 ---------------- */

    function kw(name) { return (config.keywords && config.keywords[name]) || []; }

    function visibleText() { return widget.visibleText(); }

    function inCoinCenter() {
        var act = automator.currentActivity();
        if (act.indexOf('webview') >= 0) return true;
        var keys = config.coinCenter.centerKeywords || [];
        for (var i = 0; i < keys.length; i++) {
            if (widget.exists(keys[i])) return true;
        }
        return false;
    }

    function inGamePage() {
        var keys = kw('game');
        for (var i = 0; i < keys.length; i++) {
            if (widget.exists(keys[i])) return true;
        }
        return false;
    }

    /**
     * 【阻塞修复】纯控件快速判定，绝不触发图像识别。
     * 供 multiBack / TaskLoop 每轮判定使用——原实现每次判定都可能触发
     * 全屏逐像素扫描，多级返回时被调用十余次，是队列停滞的主因。
     */
    function inTaskListFast() {
        if (inGamePage()) return false;
        var keys = kw('goDo');
        for (var i = 0; i < keys.length; i++) {
            if (widget.exists(keys[i])) return true;
        }
        // 任务列表完成态也算在列表内（避免误判后反复返回）
        var claimKeys = kw('claim');
        for (var j = 0; j < claimKeys.length; j++) {
            if (widget.exists(claimKeys[j])) return true;
        }
        return false;
    }

    /** 完整判定：控件优先；仅当控件连续多次读不到时才允许图像兜底（且受节流控制） */
    var widgetMissCount = 0;
    function inTaskList() {
        if (inTaskListFast()) { widgetMissCount = 0; return true; }
        widgetMissCount++;
        var threshold = config.schedule.widgetMissBeforeOcr || 3;
        if (widgetMissCount < threshold) return false;
        if (capture.canCapture() && capture.detectGoDo().length > 0) {
            widgetMissCount = 0;
            return true;
        }
        return false;
    }

    /** 获取当前屏幕「去完成」按钮：控件优先，图像兜底（同样受 miss 阈值与节流控制） */
    function findGoDoButtons() {
        var keys = kw('goDo');
        for (var i = 0; i < keys.length; i++) {
            var btns = widget.findAllClickableByText(keys[i]);
            if (btns.length > 0) {
                widgetMissCount = 0;
                self.debug('「去完成」来自控件: ' + btns.length + ' 个');
                return btns;
            }
        }
        var threshold = config.schedule.widgetMissBeforeOcr || 3;
        if (widgetMissCount < threshold) return [];
        if (!capture.canCapture()) return [];
        var imgBtns = capture.detectGoDo();
        if (imgBtns.length) {
            widgetMissCount = 0;
            self.debug('「去完成」来自图像识别: ' + imgBtns.length + ' 个');
        }
        return imgBtns;
    }

    function isDoneState() {
        var keys = kw('done');
        for (var i = 0; i < keys.length; i++) {
            if (widget.exists(keys[i])) return true;
        }
        return false;
    }

    /* ---------------- 弹窗 ---------------- */

    /** 【阻塞修复】进入新任务时重置弹窗计数，避免累计后永久跳过弹窗处理 */
    this.resetPopupState = function () { popupCounts = {}; };

    /**
     * 【新增】滑块验证码检测：命中时绝不尝试自动破解/拖动，
     * 立即中断自动流程并提示用户手动完成，防止风控升级与误标完成。
     */
    this.isCaptchaVisible = function () {
        var keys = kw('captcha');
        if (!keys.length) return false;
        try {
            var vt = visibleText();
            for (var i = 0; i < keys.length; i++) {
                if (vt.indexOf(keys[i]) >= 0) {
                    self.warn('[CAPTCHA] 检测到滑块验证码: ' + keys[i]);
                    return true;
                }
            }
        } catch (e) {}
        return false;
    };

    this.handlePopups = function (maxRound) {
        // 【新增】验证码优先判定：排除滑块验证后才处理弹窗
        if (self.isCaptchaVisible()) return;
        // 【新增】优先走 OCR 弹窗关闭器（结构化日志、误判防护、重试降级）
        if (popupCloser) {
            try {
                var r = popupCloser.close(maxRound);
                if (r && r.closed) return;
                // 关闭器未命中按钮时，回退原控件逻辑（保证已验证路径不受影响）
                self.debug('弹窗关闭器未命中，回退控件弹窗逻辑');
            } catch (e) {
                self.warn('弹窗关闭器异常，回退旧逻辑: ' + e);
            }
        }
        var rounds = maxRound || (config.popup.maxRound || 3);
        var forbidden = config.popup.forbidden || [];
        for (var i = 0; i < rounds; i++) {
            if (scheduler.shouldStop()) break;
            var vt = visibleText();
            if (!vt) break;

            var hit = null;
            var groups = [config.popup.confirm || [], config.popup.close || []];
            for (var g = 0; g < groups.length && !hit; g++) {
                for (var j = 0; j < groups[g].length; j++) {
                    if (vt.indexOf(groups[g][j]) >= 0) { hit = groups[g][j]; break; }
                }
            }
            if (!hit) break;
            // 禁止词优先：命中禁止词（如「取消」「停止」）绝不点击
            var blocked = false;
            for (var k = 0; k < forbidden.length; k++) {
                if (hit.indexOf(forbidden[k]) >= 0) { blocked = true; break; }
            }
            if (blocked) { self.debug('弹窗含禁止词，跳过: ' + hit); break; }

            popupCounts[hit] = (popupCounts[hit] || 0) + 1;
            if (popupCounts[hit] > (config.popup.maxSameKeyword || 4)) {
                self.warn('弹窗「' + hit + '」多次点击无效，放弃');
                popupCounts[hit] = 0;
                break;
            }
            // 前台保护：绝不在 AutoJs6 自己的界面点弹窗（会误触「停止」）
            var pkg = automator.foregroundPackage();
            if (pkg && pkg.indexOf('autojs') >= 0) {
                self.warn('前台为 AutoJs6，跳过弹窗点击');
                break;
            }
            self.info('处理弹窗: ' + hit);
            widget.clickAny([hit], 800);
        }
    };

    /* ---------------- 应用切换 / 分身 ---------------- */

    this.openApp = function () {
        self.info('切换到闲鱼主应用');
        automator.home();
        automator.launchApp();
        self.handlePopups();

        // 分身选择框：按实时 icon center 点击第一个「闲鱼」主应用
        var chooser = config.chooser || {};
        var act = automator.currentActivity();
        var vt = visibleText();
        var isChooser = act.indexOf('chooser') >= 0 || vt.indexOf('分身') >= 0
                        || vt.indexOf('选择') >= 0;
        if (isChooser) {
            self.info('检测到应用选择框，点击主应用图标');
            var icons = [];
            try { icons = id(chooser.iconId).find(); } catch (e) {}
            var clicked = false;
            if (icons && icons.size && icons.size() > 0) {
                // 第一个图标 = 主应用；只点图标，绝不读/点「记住我的选择」
                var el = icons.get(0);
                var b = el.bounds();
                automator.clickPoint({ x: b.centerX(), y: b.centerY(), absolute: true }, 1000);
                clicked = true;
            } else {
                // 兜底：按文案匹配
                var keys = chooser.iconKeywords || [];
                for (var i = 0; i < keys.length; i++) {
                    var e2 = widget.find(keys[i], 600);
                    if (e2) { automator.clickWidget(e2, 1000); clicked = true; break; }
                }
            }
            if (!clicked) self.warn('未能定位主应用图标，继续尝试后续流程');
            self.handlePopups();
        }
        common.sleep(800, 600);
        self.handlePopups();
    };

    /* ---------------- 进入币中心 ---------------- */

    /**
     * 进入「我的」页：控件优先，坐标兜底
     */
    function gotoMeTab() {
        // ADB 实测：底部 Tab 的可点击节点是 content-desc="我的，未选中状态"，
        // 而 text="我的" 的 TextView bounds 为 [0,0][0,0]，点它无效。
        var meDesc = config.nav.meTabDesc || '我的，未选中状态';
        var me = widget.desc(meDesc, 1500) || widget.find('我的', 600);
        if (me) {
            automator.clickWidget(me, 1200);
            self.info('点击底部「我的」（控件: ' + meDesc + '）');
            return true;
        }
        // ADB 实测中心 (959,2155)，注意不是屏幕底部 2353
        self.info('点击底部「我的」（坐标兜底 ' + config.nav.homeMePoint.x + ',' + config.nav.homeMePoint.y + '）');
        return automator.clickPoint(config.nav.homeMePoint, 1500);
    }

    /**
     * 在个人页上滑找「闲鱼币」入口
     */
    function findCoinEntry() {
        var nav = config.nav;
        var keys = nav.meCoinKeywords || [];

        // ADB 实测：可点击入口是 resource-id=personal_my_community_coin_root，
        // bounds [22,1885][407,2132]，中心 (214,2008)。优先用 id 点，避免坐标偏移。
        if (nav.meCoinRootId) {
            var root = widget.id(nav.meCoinRootId, 1200);
            if (root) {
                self.info('找到闲鱼币入口（id: ' + nav.meCoinRootId + '）');
                automator.clickWidget(root, 1200);
                return { clicked: true };
            }
        }
        // 坐标首选：ADB 已验证点 (214,2008) 可进入币中心
        if (automator.isXianyu()) {
            var first = nav.meCoinCandidates && nav.meCoinCandidates[0];
            if (first && automator.clickPoint(first, 900) && inCoinCenter()) {
                self.info('闲鱼币入口命中 ADB 验证坐标 (' + first.x + ',' + first.y + ')');
                return { clicked: true };
            }
        }

        for (var round = 0; round <= (nav.maxUpScrolls || 4); round++) {
            for (var i = 0; i < keys.length; i++) {
                var el = widget.find(keys[i], 700);
                if (el) {
                    self.info('找到闲鱼币入口（控件）: ' + keys[i]);
                    return el;
                }
            }
            // 坐标候选（仅当确实在闲鱼时尝试，避免误点别的 App）
            if (automator.isXianyu()) {
                var cands = nav.meCoinCandidates || [];
                var vt = visibleText();
                // 有顶部锚点说明还没滑到位置，继续滑
                var anchors = nav.personalTopAnchors || [];
                var atTop = false;
                for (var a = 0; a < anchors.length; a++) {
                    if (vt.indexOf(anchors[a]) >= 0) { atTop = true; break; }
                }
                if (!atTop && round > 0) {
                    for (var c = 0; c < cands.length; c++) {
                        if (automator.clickPoint(cands[c], 900)) {
                            if (inCoinCenter()) {
                                self.info('闲鱼币入口命中坐标候选 ' + c);
                                return { clicked: true };
                            }
                        }
                    }
                }
            }
            if (round < (nav.maxUpScrolls || 4)) {
                automator.swipe(nav.meSwipeFrom.x, nav.meSwipeFrom.y,
                                nav.meSwipeTo.x, nav.meSwipeTo.y, 400);
                common.sleep(nav.scrollWaitMin || 1200, (nav.scrollWaitMax || 2000) - (nav.scrollWaitMin || 1200));
            }
        }
        // 下滑回顶部再试一轮
        for (var d = 0; d < (nav.maxDownScrolls || 6); d++) {
            automator.swipe(nav.meSwipeTo.x, nav.meSwipeTo.y,
                            nav.meSwipeFrom.x, nav.meSwipeFrom.y, 400);
            common.sleep(500, 400);
            for (var k = 0; k < keys.length; k++) {
                var e3 = widget.find(keys[k], 400);
                if (e3) return e3;
            }
        }
        return null;
    }

    this.gotoCoinCenter = function () {
        self.info('尝试进入闲鱼币中心');
        if (inCoinCenter()) { self.info('已在闲鱼币中心'); return true; }
        if (!automator.isXianyu()) {
            self.warn('前台非闲鱼，先启动应用');
            automator.launchApp();
            self.handlePopups();
        }
        if (!gotoMeTab()) { self.error('未能进入「我的」页'); return false; }
        self.handlePopups();

        var entry = findCoinEntry();
        if (!entry) { self.error('未找到闲鱼币入口'); return false; }
        if (entry.clicked !== true) automator.clickWidget(entry, 1200);
        common.sleep(1000, 800);
        self.handlePopups();

        var cc = config.coinCenter;
        var start = Date.now();
        while (Date.now() - start < (cc.waitMs || 4000)) {
            if (inCoinCenter()) { self.info('已进入闲鱼币中心'); return true; }
            common.sleep(400, 200);
        }
        self.error('未检测到币中心特征，停止后续坐标点击');
        return false;
    };

    /* ---------------- 签到 / 领取 ---------------- */

    this.doSign = function () {
        self.info('开始每日签到');
        var hit = widget.clickAny(kw('sign'), 2000);
        if (hit) {
            self.info('点击签到: ' + hit);
            common.sleep(900, 600);
            self.handlePopups();
            widget.clickAny(kw('claim'), 1200);
            common.sleep(600, 400);
            self.handlePopups();
        } else if (isDoneState()) {
            self.info('今日已签到/已领取');
        } else {
            self.info('未找到签到按钮（可能已签到或入口不同）');
        }
    };

    this.dailyClaim = function () {
        self.info('开始每日领取');
        var hit = widget.clickAny(kw('claim'), 2000);
        if (hit) {
            self.info('点击领取: ' + hit);
            common.sleep(800, 500);
            self.handlePopups();
        } else if (isDoneState()) {
            self.info('今日已领取');
        }
    };

    /* ---------------- 进入任务列表 ---------------- */

    this.enterTaskList = function () {
        self.info('尝试进入任务列表');
        if (inTaskList()) { self.info('已在任务列表'); return true; }
        if (inGamePage()) {
            self.info('检测到游戏页，返回币中心');
            automator.back();
            common.sleep(900, 500);
            self.handlePopups();
        }
        if (!inCoinCenter() && !this.gotoCoinCenter()) return false;
        this.doSign();

        var entries = config.coinCenter.entries || [];
        for (var i = 0; i < entries.length; i++) {
            if (scheduler.shouldStop()) break;
            var e = entries[i];
            if (!automator.isXianyu()) {
                self.warn('点入口前前台非闲鱼，跳过: ' + e.name);
                continue;
            }
            self.info('点击币中心入口: ' + e.name);
            automator.clickPoint(e, 1500);
            self.handlePopups();

            var ok = false;
            for (var r = 0; r < 10; r++) {
                if (scheduler.shouldStop()) break;
                if (inTaskList()) { ok = true; break; }
                common.sleep(400, 200);
                self.handlePopups();
            }
            if (ok) { self.info('已进入任务列表'); return true; }

            // 未进入：判断上下文
            if (automator.isXianyu()) {
                automator.back();
                common.sleep(700, 500);
                self.handlePopups();
            } else {
                // 【修复】入口跳到未登录第三方 APP：先识别「不同意」退出，再强恢复
                self.warn('入口跳到外部应用，尝试识别「不同意」退出');
                if (self.exitThirdPartyByDisagree()) {
                    if (inTaskList()) return true;
                    automator.multiBack(function () { return inTaskListFast(); }, 3);
                    if (inTaskList()) return true;
                }
                if (!inCoinCenter()) {
                    if (!self.forceReopenXianyu()) return false;
                    if (!this.gotoCoinCenter()) return false;
                }
            }
        }
        self.error('未找到任务列表入口');
        return false;
    };

    /* ---------------- 返回任务列表 ---------------- */

    /**
     * 【新增】广告页关闭按钮 OCR 识别：动态识别右上角关闭按钮中心坐标并点击。
     * 不同安卓设备分辨率不同，坐标由 OCR 结果决定，绝不写死。
     */
    this.closeAdByOcr = function () {
        var ac = config.capture && config.capture.adClose;
        if (!ac || ac.enabled === false) return false;
        var attempts = ac.maxAttempts || 2;
        for (var a = 0; a < attempts; a++) {
            var btn = null;
            // 优先用识别链（OCR 引擎多引擎回退），target 用配置区域
            if (deps.recognizerChain) {
                var res = deps.recognizerChain.find({
                    name: '广告关闭',
                    regionName: 'adClose',
                    textKeywords: ac.keywords,
                    keywords: ac.keywords,
                });
                if (res && res.length) btn = res[0];
            }
            // 兜底：直接控件查找关闭文案（某些广告页是原生 TextView）
            if (!btn) {
                for (var k = 0; k < ac.keywords.length; k++) {
                    var els = widget.findAllByText ? widget.findAllByText(ac.keywords[k]) : [];
                    if (els.length) { btn = els[0]; break; }
                }
            }
            if (!btn) return false;
            self.info('OCR/控件识别到广告关闭按钮 (' + btn.x + ',' + btn.y + ')，点击退出');
            try { btn.click(); } catch (e) {
                automator.clickPoint({ x: btn.x, y: btn.y, absolute: true }, 500);
            }
            common.sleep(700, 400);
            self.handlePopups();
            if (inTaskListFast() || automator.isXianyu()) return true;
        }
        return false;
    };

    /**
     * 【新增】第三方 APP 未登录卡启动页：识别「不同意」等拒绝按钮并点击退出。
     *
     * 识别思路（为什么选 OCR 优先 + 控件兜底）：
     *   - 第三方启动页/登录授权弹窗多为 WebView 或自定义弹窗，控件树文字常不可读；
     *     且按钮位置随机型分辨率、APP 版本变化，写死坐标在冷门机型必然失效。
     *   - 因此用 OCR 在配置的多个区域（底部按钮栏/中部/右上角）动态识别
     *     「不同意/暂不登录/拒绝」等关键词，取归一化坐标点击；
     *     若原生控件可读则优先用控件点击（更快更准）。
     *   - 安全边界：仅在前台非闲鱼时执行；命中 forbidden（同意/允许/授权等）绝不点击。
     */
    this.exitThirdPartyByDisagree = function () {
        var tc = config.capture && config.capture.thirdPartyExit;
        if (!tc || tc.enabled === false) return false;
        // 安全边界：绝不在闲鱼自己界面点「不同意」
        if (automator.isXianyu()) return false;

        var traceId = 'TP_' + Date.now();
        self.info('[EXIT ' + traceId + '] 第三方启动页检测: pkg=' +
                  automator.foregroundPackage());
        var regions = [];
        for (var rn in tc.regions) {
            if (Object.prototype.hasOwnProperty.call(tc.regions, rn)) {
                regions.push({ name: rn, box: tc.regions[rn], weight: tc.regions[rn].weight || 0 });
            }
        }
        regions.sort(function (a, b) { return b.weight - a.weight; });

        var attempts = tc.maxAttempts || 2;
        for (var a = 0; a < attempts; a++) {
            // 1) 控件精确命中（原生弹窗最快最准）
            var btn = null;
            for (var k = 0; k < tc.keywords.length && !btn; k++) {
                var els = widget.findAllByText ? widget.findAllByText(tc.keywords[k]) : [];
                for (var n = 0; n < els.length; n++) {
                    var txt = tc.keywords[k];
                    var blocked = false;
                    for (var f = 0; f < tc.forbidden.length; f++) {
                        if (txt.indexOf(tc.forbidden[f]) >= 0) { blocked = true; break; }
                    }
                    if (!blocked) { btn = els[n]; break; }
                }
            }
            if (btn) {
                self.info('[EXIT ' + traceId + '] 控件识别拒绝按钮 (' + btn.x + ',' + btn.y + ')');
            } else if (deps.recognizerChain && deps.recognizerChain.findOcrInRegion) {
                // 2) OCR 多区域识别（按权重降序，置信度 + 禁止词过滤）
                for (var ri = 0; ri < regions.length && !btn; ri++) {
                    var reg = regions[ri];
                    var hits;
                    try {
                        hits = deps.recognizerChain.findOcrInRegion(reg.box, tc.keywords);
                    } catch (e) {
                        self.warn('[EXIT ' + traceId + '] OCR 区域 ' + reg.name + ' 异常: ' + e);
                    }
                    if (!hits || !hits.length) {
                        self.debug('[EXIT ' + traceId + '] OCR 区域 ' + reg.name + ' 无命中');
                        continue;
                    }
                    var best = null;
                    for (var h = 0; h < hits.length; h++) {
                        var it = hits[h];
                        var score = typeof it.score === 'number' ? it.score : 1;
                        if (score < (tc.minConfidence || 0.6)) continue;
                        var fb = false;
                        for (var f2 = 0; f2 < tc.forbidden.length; f2++) {
                            if (it.text.indexOf(tc.forbidden[f2]) >= 0) { fb = true; break; }
                        }
                        if (fb) continue;
                        if (!best || score > best.score) best = it;
                    }
                    if (best) {
                        self.info('[EXIT ' + traceId + '] OCR 识别拒绝按钮「' + best.text +
                                  '」(' + best.x + ',' + best.y + ') score=' + best.score +
                                  ' region=' + reg.name);
                        btn = {
                            x: best.x, y: best.y,
                            click: function () {
                                automator.clickPoint({ x: best.x, y: best.y, absolute: true }, 500);
                            },
                        };
                    }
                }
            }
            if (!btn) {
                self.warn('[EXIT ' + traceId + '] 未识别到拒绝按钮，尝试返回键');
                automator.back();
                common.sleep(600, 300);
                if (automator.isXianyu() || inTaskListFast()) return true;
                continue;
            }
            try { btn.click(); } catch (e) {
                automator.clickPoint({ x: btn.x, y: btn.y, absolute: true }, 500);
            }
            common.sleep(900, 400);
            var backToXianyu = automator.isXianyu();
            self.info('[EXIT ' + traceId + '] 点击后前台=' + automator.foregroundPackage() +
                      ' 回闲鱼=' + backToXianyu);
            if (backToXianyu) {
                return automator.multiBack(function () { return inTaskListFast(); }, 3);
            }
        }
        return false;
    };

    /** 【新增】兜底强恢复：任意场景卡死时重启闲鱼主应用并重新进入任务列表 */
    this.forceReopenXianyu = function () {
        self.warn('[EXIT] 启动强恢复：重启闲鱼主应用');
        try {
            automator.home();
            automator.launchApp();
            self.handlePopups();
            return self.enterTaskList();
        } catch (e) {
            self.error('[EXIT] 强恢复异常: ' + e);
            return false;
        }
    };

    this.returnToTaskList = function () {
        // 分层退出链：快速判定 -> 多级返回 -> 第三方「不同意」/广告关闭 -> 强恢复
        if (inTaskListFast()) return true;
        var maxAttempts = config.schedule.recoverMaxAttempts || 4;
        var ok = automator.multiBack(function () { return inTaskListFast(); }, maxAttempts);
        if (ok) return true;

        // 第三方 APP 未登录/启动页卡住 -> 识别「不同意」退出
        if (!automator.isXianyu()) {
            self.warn('前台非闲鱼（' + automator.foregroundPackage() +
                      '），尝试识别「不同意」退出启动页');
            if (self.exitThirdPartyByDisagree()) return true;
        }
        // 广告页关闭按钮 OCR
        self.warn('常规返回未回任务列表，尝试 OCR 识别广告关闭按钮');
        if (self.closeAdByOcr()) {
            return automator.multiBack(function () { return inTaskListFast(); }, maxAttempts);
        }
        // 最终保底：强恢复重开闲鱼，避免任何设备/场景永久卡死
        return self.forceReopenXianyu();
    };

    /* ---------------- 任务分类 ---------------- */

    this.isSkipTask = function (desc) {
        if (!desc) return false;
        // 付款/消费类跳过
        var keys = kw('skip');
        for (var i = 0; i < keys.length; i++) {
            if (desc.indexOf(keys[i]) >= 0) return true;
        }
        // 【新增】游戏类跳过（日志实测被误当浏览任务，导致卡住）
        var gameKeys = kw('gameTask');
        for (var g = 0; g < gameKeys.length; g++) {
            if (desc.indexOf(gameKeys[g]) >= 0) return true;
        }
        return false;
    };

    /**
     * 【新增】点击「去完成」后，判断目标页是否已进入（计时基准）
     * 以倒计时悬浮窗特征词 或 页面 Activity 变化 为准
     */
    function waitPageEntry(maxWaitMs) {
        var start = Date.now();
        var act0 = automator.currentActivity ? automator.currentActivity() : '';
        var cds = config.browse.countdownKeywords || [];
        while (Date.now() - start < (maxWaitMs || 5000)) {
            // 倒计时悬浮窗特征词出现 -> 视为已进入
            for (var i = 0; i < cds.length; i++) {
                if (widget.exists(cds[i])) return true;
            }
            // Activity 从 WebView 变化（跳到广告/第三方页）也视为已进入
            var act = automator.currentActivity ? automator.currentActivity() : '';
            if (act !== act0 && act.indexOf('webview') < 0) return true;
            common.sleep(150, 100);
        }
        // 超时也返回 true（页面已稳定），避免卡住
        return true;
    }

    this.isBrowseTask = function (desc) {
        if (!desc) return true;
        if (self.isSkipTask(desc)) return false;
        var keys = kw('browse');
        for (var i = 0; i < keys.length; i++) {
            if (desc.indexOf(keys[i]) >= 0) return true;
        }
        // 非跳过类默认按浏览做
        return true;
    };

    /* ---------------- 单个浏览任务 ---------------- */

    this.runBrowseTask = function (btn, desc) {
        if (!automator.isXianyu()) {
            self.warn('执行前前台非闲鱼，跳过本次点击');
            return false;
        }
        try { btn.click(); } catch (e) {
            var b = btn.bounds();
            automator.clickPoint({ x: b.centerX(), y: b.centerY(), absolute: true }, 800);
        }
        self.info('已点击去完成，等待跳转');
        // 【阻塞修复】单任务总超时：任何阶段超时都放弃该任务，不让队列停滞
        var taskStart = Date.now();
        var taskTimeout = config.schedule.taskTimeoutMs || 60000;
        function timedOut() {
            return (Date.now() - taskStart) > taskTimeout || scheduler.shouldStop();
        }
        common.sleep(1000, 800);
        self.handlePopups();

        var br = config.browse;
        // 【计时修复】以「进入目标页/倒计时出现」为计时基准，而非 sleep 后
        var enterAt = Date.now();
        if (br.usePageEntryAsStart !== false) {
            waitPageEntry(br.maxStartupWaitMs || 5000);
            enterAt = Date.now();
        }
        var dur = br.durationMs + common.randomBetween(0, br.durationJitterMs || 0);
        var start = enterAt;
        floaty.set('任务浏览中（目标 ' + Math.round(dur/1000) + '秒）');
        var round = 0;
        var w = common.deviceWidth(), h = common.deviceHeight();
        if (self.isCaptchaVisible()) {
            self.warn('[CAPTCHA] 浏览前检测到滑块验证，停止自动操作');
            return false;
        }
        var pageAllowed = swipeGuard.allowSwipe(desc, self.isBrowseTask);
        self.info('[SWIPE] 页面许可=' + pageAllowed + ' 页面=' + swipeGuard.classifyPage());
        // 【精准修复】仅浏览类任务的目标页允许滑动；任务列表/帖子页/商品页/第三方页禁滑；
        // 轨迹钳制在安全区，绝不再出现 y=60 起手触发系统下拉通知栏
        while (Date.now() - start < dur && !timedOut()) {
          if (!pageAllowed || !swipeGuard.allowSwipe(desc, self.isBrowseTask)) {
            pageAllowed = false;
            common.sleep(500, 200);
            common.keepAliveTick(config);
            continue;
          }
          if (round < (br.maxSwipeRounds || 40)) {
            round++;
            var rawFrom = common.randomBetween(Math.round(h * br.swipeRatioMin + h * 0.15),
                                               Math.round(h * br.swipeRatioMax + h * 0.15));
            var rawTo = rawFrom - common.randomBetween(Math.round(h * br.swipeRatioMin),
                                                       Math.round(h * br.swipeRatioMax));
            var path = swipeGuard.safePath(rawFrom, rawTo, h);
            automator.swipeAbs(Math.round(w / 2), path.fromY,
                               Math.round(w / 2), path.toY,
                               common.randomBetween(br.swipeDurationMin, br.swipeDurationMax));
            common.sleep(br.dwellMin, br.dwellMax - br.dwellMin);
            if (round % 2 === 0 && !timedOut() && swipeGuard.allowSwipe(desc, self.isBrowseTask)) {
                var back = swipeGuard.safePath(path.toY, path.fromY, h);
                automator.swipeAbs(Math.round(w / 2), back.fromY,
                                   Math.round(w / 2), back.toY, 400);
                common.sleep(br.dwellMin, br.dwellMax - br.dwellMin);
            }
            common.keepAliveTick(config);
            floaty.set('任务浏览中 ' + round + ' · ' +
                       Math.round((Date.now()-start)/1000) + '/' + Math.round(dur/1000) + '秒');
          } else {
            common.sleep(400, 200);
            common.keepAliveTick(config);
          }
        }
        self.info('浏览时长达标: ' + Math.round((Date.now()-start)/1000) + '秒（目标 ' +
                  Math.round(dur/1000) + '秒，滑动 ' + round + ' 轮，许可=' + pageAllowed + '）');

        if (timedOut()) {
            self.warn('单任务超时（' + taskTimeout + 'ms），放弃领奖并继续队列');
            return false;
        }

        floaty.set('返回任务列表');
        var returned = self.returnToTaskList();
        common.sleep(500, 300);
        self.handlePopups();

        if (timedOut()) { self.warn('超时：返回阶段耗尽，继续队列'); return false; }
        if (!returned) {
            // 【兜底】返回失败时再尝试一次强恢复，避免连续失败触发熔断
            self.warn('未能返回任务列表，尝试强恢复');
            if (!self.forceReopenXianyu()) { self.warn('强恢复失败，跳过领奖'); return false; }
        }
        if (!automator.isXianyu()) {
            self.warn('返回后前台非闲鱼，尝试「不同意」退出并强恢复');
            self.exitThirdPartyByDisagree();
            if (!automator.isXianyu() && !self.forceReopenXianyu()) {
                self.warn('非闲鱼无法恢复，跳过领奖');
                return false;
            }
        }
        widget.clickAny(kw('claim'), 1000);
        self.handlePopups();
        return true;
    };

    /* ---------------- 主循环 ---------------- */

    this.doCoinTasks = function () {
        self.info('开始完成闲鱼币任务');
        var s = config.schedule;
        var TaskLoop = require('../core/TaskLoop.js');

        // 任务循环引擎：把扫描/分类/执行/滚动/恢复/熔断交给独立状态机，
        // 业务层只提供适配钩子，保持循环逻辑可维护、可扩展、可单测。
        var loop = TaskLoop({
            config: s,
            shouldStop: function () { return scheduler.shouldStop(); },
            // 【阻塞修复】每轮判定用纯控件快速版，杜绝全屏图像扫描
            isInList: function () { return inTaskListFast(); },
            scanButtons: function () {
                if (!widget.exists(kw('goDo')[0] || '去完成')) common.sleep(200, 150);
                self.handlePopups();
                return findGoDoButtons();
            },
            getRowDesc: function (btn) {
                var b = btn.bounds();
                return widget.rowDesc(widget.collectNodes(), b.centerY(), b.left, 80);
            },
            isSkip: function (desc) { return self.isSkipTask(desc); },
            // 【阻塞修复】每个任务执行前重置弹窗计数，任务间状态隔离
            resetHook: function () { self.resetPopupState(); },
            execute: function (btn, desc) { return self.runBrowseTask(btn, desc); },
            recover: function () {
                if (self.returnToTaskList()) return true;
                return self.enterTaskList();
            },
            scroll: function () {
                // 仅用于「任务列表无新任务时加载更多」，轨迹钳制到安全区，避免触发系统手势
                var h = common.deviceHeight();
                var fy = adapter.point({ x: 540, y: s.scrollY || 1200 }).y;
                var ty = adapter.point({ x: 540, y: (s.scrollY || 1200) + (s.scrollAmount || 520) }).y;
                var p = swipeGuard.safePath(fy, ty, h);
                automator.swipeAbs(Math.round(common.deviceWidth() / 2), p.fromY,
                                   Math.round(common.deviceWidth() / 2), p.toY, 350);
            },
            onProgress: function (st) {
                floaty.set('完成 ' + st.done + ' / 跳过 ' + st.skipped + '（第 ' + st.round + ' 轮）');
            },
            log: function (level, msg) {
                if (level === 'error') self.error(msg);
                else if (level === 'warn') self.warn(msg);
                else if (level === 'debug') self.debug(msg);
                else self.info(msg);
            },
        });

        var result = loop.run();
        scheduler.setLastReason(result.reason);
        // 循环结束后一次性对齐统计到 scheduler（执行前已 reset 为 0）
        for (var i = 0; i < result.done; i++) scheduler.incrDone();
        for (var j = 0; j < result.skipped; j++) scheduler.incrSkipped();
        for (var k = 0; k < result.failed; k++) scheduler.incrErrors();
        for (var m = 0; m < result.total; m++) scheduler.incrTotal();

        self.info('闲鱼币任务执行完毕（完成 ' + result.done +
                  '，跳过 ' + result.skipped + '，失败 ' + result.failed +
                  '，' + result.reason + '）');
        return result;
    };

    /* ---------------- 入口 ---------------- */

    this.exec = function () {
        self.info('=== 开始执行 ===');
        floaty.show('闲鱼币自动领取 · 准备中');

        // 截图权限改为「按需」：控件已能读到「去完成」，不必每次启动都走授权等待。
        // 后续 findGoDoButtons() 在控件不可用时才会调用 capture.canCapture()/detectGoDo()。
        self.debug('跳过前置截图授权，优先使用控件识别');
        if (scheduler.shouldStop()) return false;

        self.openApp();
        if (scheduler.shouldStop()) return false;
        if (!self.enterTaskList()) { self.error('进入任务列表失败'); return false; }
        self.dailyClaim();
        if (scheduler.shouldStop()) return false;
        var res = self.doCoinTasks();
        // 【修复】滑块验证/熔断导致流程未跑完时，绝不标记完成、不写每日完成锁
        var normalReasons = ['连续无新任务，已到底', '达到最大滚动次数', '达到最大轮数'];
        var normal = false;
        for (var i = 0; i < normalReasons.length; i++) {
            if (res && res.reason && res.reason.indexOf(normalReasons[i]) >= 0) { normal = true; break; }
        }
        var captcha = self.isCaptchaVisible();
        if (!normal || captcha || scheduler.shouldStop()) {
            self.warn('=== 流程未全部完成（原因=' + (res ? res.reason : '无') +
                      '，验证码=' + captcha + '），不标记为完成 ===');
            return false;
        }
        self.info('=== 全部完成 ✅ ===');
        return true;
    };
}

module.exports = function (deps) {
    return new XianyuCoinRunner(deps);
};
