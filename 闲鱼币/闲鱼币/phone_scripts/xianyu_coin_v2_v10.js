/**
 * 闲鱼币自动化（AutoJs6）
 * 架构：KolaCore(通用层) -> XianyuCoinTask(任务层) -> Main(调度+GUI)
 *
 * 任务逻辑：
 *   1. 启动闲鱼 -> 我的 -> 上滑找「闲鱼币」 -> 进入闲鱼币中心。
 *   2. 币中心是 WebView，「赚更多 / 前进获得闲鱼币」读不到文字，按坐标点，
 *      进入带「去完成」的任务列表。
 *   3. 取「去完成」同行描述：含 购买/消费 类关键词 -> 跳过；浏览/逛/看类 -> 正常做。
 *   4. 浏览任务：点「去完成」 -> 等跳转 -> 模拟人工滑动(15~20s) -> 返回一次 -> 领奖 -> 下一个。
 *   5. 当前屏幕任务处理完，向上滚动任务列表继续，直到无更多任务。
 *
 * 运行：需先开启无障碍。任务在子线程执行，Main 负责 GUI 调度。
 */

"ui";

/* ============================================================
 * 【配置区】
 * ============================================================ */
const CONFIG = {
    xianyuPackage: "com.taobao.idlefish",
    xianyuName: "闲鱼",

    // 应用分身判断
    clone: {
        enabled: true,
        cloneUserIds: [10, 999],
    },

    // 主应用切换（分身优先主应用，chooser 内按控件实时 center 动态定位）
    //
    // 【绝对不要碰「记住我的选择」复选框】
    //   该复选框一旦被勾选，系统会把本次选择持久化，下次启动同类 Intent
    //   直接进入主应用、不再弹出选择框，也就无法再选择「主应用 / 分身」。
    //   而选择框本身正是脚本选择主应用的入口，被持久化跳过后整套逻辑就失效了。
    //   所以本脚本对 chooser 只做一件事：按实时 center 点击「闲鱼」主应用。
    //   复选框既不读取也不点击，不存在任何可能把它点亮的操作。
    mainAppSwitch: {
        iconKeywords: ["闲鱼"],
        iconId: "com.android.intentresolver:id/resolver_item_icon",       // 应用图标；第1个=主应用，第2个=分身
    },

    // 导航坐标（真机实测：1080x2376）
    nav: {
        homeMePoint: { x: 954, y: 2353 },       // 闲鱼首页底部「我的」（实测正确坐标）
        meSwipeFrom: { x: 540, y: 1750 },       // 个人页上滑起点
        meSwipeTo: { x: 540, y: 900 },          // 个人页上滑终点
        meCoinLivePoint: { x: 130, y: 1554 },   // 当前真机 dump bounds [61,1527][199,1581]
        meCoinPoint: { x: 130, y: 1609 },       // 备用实测 bounds [61,1582][199,1636]
        meCoinAltPoint: { x: 182, y: 1676 },    // 最新实测 bounds [61,1650][303,1701]
        meCoinCardPoint: { x: 264, y: 1805 },   // 最新实测可点击父 FrameLayout center
        meCoinKeywords: ["闲鱼币", "0.01元兑IP好物"],
        coinEntryTexts: ["闲鱼币", "0.01元兑IP好物"], // 两个入口都能进闲鱼币
        // 用户最新三份控件信息，滚动检测必须全部参与匹配：
        // 1/2 是两个可进入币中心的 TextView；3 是它们可点击的父 FrameLayout。
        coinControlSignatures: [
            { key: "coinText", text: "闲鱼币", cls: "TextView", clickable: false, bounds: [61, 1582, 199, 1636] },
            { key: "promoText", text: "0.01元兑IP好物", cls: "TextView", clickable: false, bounds: [61, 1650, 303, 1701] },
            { key: "coinCard", cls: "FrameLayout", clickable: true, bounds: [27, 1555, 500, 2055] }
        ],
        // 个人页顶部锚点：这些出现说明页面在顶部区域，从这里向上滚 1~2 次就能看到「闲鱼币」。
        personalTopAnchors: ["我的收藏", "历史浏览", "我的关注", "红包卡券"],
        // 用户 06:59 实测的四个顶部锚点精确签名（同一行 y=692..748）。
        personalAnchorSignatures: [
            { text: "我的收藏", bounds: [75, 692, 235, 748] },
            { text: "历史浏览", bounds: [331, 692, 491, 748] },
            { text: "我的关注", bounds: [587, 692, 747, 748] },
            { text: "红包卡券", bounds: [844, 692, 1004, 748] }
        ],
        maxDownScrolls: 6,          // 下滑回顶部锚点的最大次数
        maxUpScrolls: 4,            // 上滑找闲鱼币的硬上限
        scrollWaitMin: 3000,        // 每次滑动后随机等待下限
        scrollWaitMax: 5000,        // 每次滑动后随机等待上限
    },

    // 闲鱼币中心（WebView 内容，按坐标点）
    coinCenter: {
        centerKeywords: ["3898", "公告", "攻略", "7天圈数挑战"],
        entries: [
            { name: "赚更多", x: 970, y: 1462 },
            { name: "前进获得闲鱼币", x: 540, y: 1342 },
        ],
    },

    // 闲鱼游戏页特征（游戏页也有「去完成」按钮，需与任务列表区分）
    gameKeywords: ["闲鱼游戏","我的游戏币","赚游戏币"],

    // 任务按钮与文案
    goDoKeywords: ["去完成"],                    // 任务入口按钮
    claimKeywords: ["领取奖励", "领取", "立即领取", "收下", "点击领取"], // 领奖
    // 「领取奖励」也算任务列表状态：任务完成后「去完成」会变成它，
    // 不认它就会在已回到任务列表时继续乱按返回。
    taskListClaimKeywords: ["领取奖励", "点击领取", "立即领取"],
    // 淘宝等 App 第一次返回只弹「再按一次返回键…」提示，必须再按一次才退出。
    doubleBackPromptKeywords: ["再按一次返回键", "再按一次", "返回手机淘宝", "退出手机淘宝", "退出淘宝", "再点一次返回"],
    doubleBackExitPackages: ["com.taobao.taobao", "com.taobao.tao", "com.taobao.litetao"],
    signKeywords: ["签到", "每日签到", "立即签到", "签到领", "领取签到", "领取奖励"], // 签到
    skipKeywords: ["购买", "消费", "下单", "付款", "支付", "花钱", "充值", "兑换", "立即购买", "去购买", "去消费", "去付款", "去支付", "去下单", "去花钱", "去充值", "去兑换"], // 跳过：购买/消费类
    browseKeywords: ["浏览", "逛", "转", "看", "滑动", "逛一逛", "转一转", "看视频", "去浏览", "去逛", "去转", "去玩"], // 浏览类（正常做）

    // 完成态
    doneKeywords: ["已领取", "已完成", "已签到", "已领", "快去", "暂无", "没有更多"],

    // 弹窗
    // 【必须只放"页面文案不会产生歧义"的词】
    //   曾经包含「确认/确定/好的/同意」，结果闲鱼任务页/商品页上的
    //   「确认收货」「确认订单」「确认支付」等正文被 _visibleText 扫到，
    //   handlePopups 用 textContains 模糊命中后乱点，跳到别的页面 →
    //   任务列表打不开、日志里反复出现「处理弹窗: 确认」却点不掉。
    //   现在只保留明确的弹窗按钮文案；真正的系统弹窗另由 resource-id 精确处理。
    confirmKeywords: ["知道了", "同意并继续", "我知道了"],
    // 注意：不点"取消"——它会关掉"选择闲鱼主程序"弹窗、截图授权框，甚至误触停止按钮
    closeKeywords: ["关闭", "稍后", "暂不", "跳过", "以后再说"],

    // 系统截屏/录制授权弹窗（AutoJs6 首次截图时系统弹出，必须点"开始"而非"取消"）
    authDialog: {
        titleKeywords: ["要开始使用AutoJs6录制或投放", "录制或投放", "屏幕录制", "开始录制", "投屏"],
        startKeywords: ["开始", "允许", "立即开始"],
        resourceId: "com.android.systemui:id/screen_share_permission_dialog",
        titleId: "com.android.systemui:id/screen_share_dialog_title",
        startBtnId: "android:id/button1",
        startFallbackPoint: { x: 845, y: 1754 }, // "开始"按钮中心（实测 bounds [745,1673][945,1835]）
        waitDialogMs: 3500,   // 等待弹窗弹出的超时
        waitButtonMs: 2500,   // 等待"开始"按钮出现的超时
        waitGoneMs: 2500,     // 等待弹窗消失的超时
    },

    // 浏览任务参数
    browse: {
        taskDuration: 12000,    // 基础浏览时长(ms)
        durationJitter: 2000,   // 随机加时上限(ms)，实际 12~14 秒
        maxSwipeRounds: 40,
        swipeRatioMin: 0.22,
        swipeRatioMax: 0.65,
        swipeDurationMin: 300,
        swipeDurationMax: 650,
        dwellMin: 450,
        dwellMax: 1200,
    },

    // 行为参数
    taskMaxRound: 80,          // 最大任务轮数（防死循环）
    maxScroll: 40,             // 任务列表最大滚动次数
    taskListScrollY: 1200,     // 向下滚动触发点 y
    scrollDownAmount: 520,     // 每次向下滚动像素（加载新任务）
    findTimeout: 2500,
    actionDelayMin: 350,
    actionDelayMax: 800,
    backDelay: 550,

    // 运行日志：实时落盘，供 PC 端 watch_log.ps1 增量读取并显示到 VS Code 终端
    log: {
        file: "/sdcard/Download/xianyu_run.log",
        fileFallback: "/sdcard/xianyu_run.log",
    },

    // 保活
    keepAlive: { wakeup: true },
};

/* ============================================================
 * 【状态】跨线程共享
 * ============================================================ */
const AppState = {
    running: false,
    stopFlag: false,
    done: 0,
    skipped: 0,
    total: 0,
    logLines: [],
    maxLogLines: 120,
};

/* ============================================================
 * 【KolaCore】通用层：查找/点击/日志/保活/任务节点辅助
 * ============================================================ */
const KolaCore = {
    _floaty: null,
    _textNodes: null,
    // 截图权限状态机：idle / requesting / granted / denied
    // 防止用户点"取消"后各路径反复调用 requestScreenCapture 造成弹窗循环
    _captureState: "idle",

    /* ---------------- 基础工具 ---------------- */

    sleep(ms, jitter) {
        let t = ms || 800;
        if (jitter) t += Math.floor(Math.random() * jitter);
        sleep(t);
    },

    randomBetween(a, b) {
        return Math.floor(a + Math.random() * (b - a));
    },

    /** activity 名缓存（毫秒时间戳） */
    _actCache: "",
    _actCacheTs: 0,

    /**
     * 获取当前前台 activity 名（多写法兼容 + 短时缓存）。
     *
     * 【必要性】device.getCurrentActivity() 在部分机型/ROM 上不可用或直接抛异常，
     *   一旦拿不到就只能退回无障碍文本查询——币中心判定就会空等 44 秒
     *   （实测日志 03:15:20 -> 03:16:04），表现为"进入主程序后长时间无响应"。
     *   这里补一条 shell dumpsys 兜底，并缓存 500ms，轮询时几乎零开销。
     */
    currentActivityName() {
        let now = Date.now();
        if (this._actCacheTs && (now - this._actCacheTs) < 500) return this._actCache;
        let act = "";
        try {
            let v = device.getCurrentActivity;
            if (typeof v === "function") act = String(v.call(device) || "");
            else if (typeof v === "string") act = v;
        } catch (e) {}
        if (!act) {
            try {
                let r = shell("dumpsys activity activities | grep -E 'topResumedActivity|mResumedActivity' | head -2", true);
                let s = r && r.result ? String(r.result) : "";
                let m = s.match(/([A-Za-z0-9_.]+\/[A-Za-z0-9_.$]+)/);
                if (m) act = m[1];
            } catch (e) {}
        }
        this._actCache = act;
        this._actCacheTs = now;
        return act;
    },

    /* ---------------- 查找 ---------------- */

    findByText(keyword, timeout) {
        timeout = timeout || CONFIG.findTimeout;
        let t0 = Date.now();
        while (Date.now() - t0 < timeout) {
            let el = textContains(keyword).findOnce();
            if (el) return el;
            el = text(keyword).findOnce();
            if (el) return el;
            this.sleep(250);
        }
        return null;
    },

    findByDesc(keyword, timeout) {
        timeout = timeout || CONFIG.findTimeout;
        let t0 = Date.now();
        while (Date.now() - t0 < timeout) {
            let el = descContains(keyword).findOnce();
            if (el) return el;
            el = desc(keyword).findOnce();
            if (el) return el;
            this.sleep(250);
        }
        return null;
    },

    find(keyword, timeout) {
        return this.findByText(keyword, timeout) || this.findByDesc(keyword, timeout);
    },

    /* ---------------- 点击 ---------------- */

    click(keyword, timeout, useDesc) {
        timeout = timeout || CONFIG.findTimeout;
        // 精确文本优先，避免「确认」这类关键词模糊命中「确认收货」等无关控件；
        // 精确找不到再回退到模糊匹配与 desc。
        let el = null;
        try { el = text(keyword).findOnce(); } catch (e) {}
        if (!el) el = useDesc ? this.findByDesc(keyword, timeout) : this.findByText(keyword, timeout);
        if (!el) el = useDesc ? this.findByText(keyword, timeout) : this.findByDesc(keyword, timeout);
        if (!el) return false;
        // 可点击控件用原生 click（行为不变）；
        // 不可点击的 TextView（实测弹窗按钮/底部「我的」均为 clickable="false"）
        // 用控件实时 center 坐标点击，否则点了没反应 → 流程被挡、看起来像无响应。
        let clicked = false;
        try {
            if (el.clickable()) {
                el.click();
                clicked = true;
            }
        } catch (e) {}
        if (!clicked) {
            try {
                let b = el.bounds();
                if (b && b.width() > 0 && b.height() > 0) {
                    click(Math.round(b.centerX()), Math.round(b.centerY()));
                    clicked = true;
                }
            } catch (e) {}
        }
        if (!clicked) {
            try { el.click(); } catch (e) {}
        }
        this.sleep();
        return true;
    },

    clickPoint(x, y, delay) {
        click(x, y);
        this.sleep(delay || 600, delay ? delay + 400 : 1200);
    },

    /**
     * 安全坐标点击：仅当"能取到包名且明确不在闲鱼"时才拒绝，防止坐标落到别的App。
     * 取不到包名时放行（信任后续识别），避免因API差异导致流程卡死。
     * 系统选择弹窗(chooser/resolver)、桌面(launcher)、系统界面(systemui)视为可点击。
     */
    safeCoordClick(x, y, delay) {
        let pkg = this.foregroundPackage();
        if (pkg && !this.isXianyuByPackage()) {
            let sysUI = pkg.indexOf("chooser") >= 0 || pkg.indexOf("resolver") >= 0
                     || pkg.indexOf("launcher") >= 0 || pkg.indexOf("systemui") >= 0
                     || pkg.indexOf("permission") >= 0;
            if (!sysUI) {
                this.log("安全点击拦截：当前前台=" + pkg + "（非闲鱼），跳过坐标 (" + x + "," + y + ")");
                return false;
            }
        }
        this.clickPoint(x, y, delay);
        return true;
    },

    clickFirstMatch(keywords, timeout) {
        for (let kw of keywords) {
            if (this.shouldStop()) return null;
            if (this.click(kw, timeout || 1500)) return kw;
        }
        return null;
    },

    /** 找领奖控件：先精确且完整可见，再退到 desc/模糊文本 */
    findClaimElement(keyword, timeout) {
        let el = this.findVisibleText(keyword, timeout || 1000, 12);
        if (el) return el;
        try { el = text(keyword).findOnce(); } catch (e) {}
        if (!el) { try { el = desc(keyword).findOnce(); } catch (e) {} }
        if (!el) el = this.find(keyword, 250);
        return el;
    },

    /**
     * 自动领取奖励：
     * 先取「领取奖励」控件的 bounds 中心坐标，直接穿透点击；
     * 只有在取不到有效坐标时才退回原生 click，兼容 clickable=false 的 TextView。
     */
    claimReward(timeout) {
        if (!this.isXianyuByPackage()) {
            this.log("领奖前包名非闲鱼(" + (this.foregroundPackage() || "未知") + ")，跳过");
            return null;
        }
        for (let kw of CONFIG.claimKeywords) {
            if (this.shouldStop()) return null;
            let el = this.findClaimElement(kw, timeout || 1200);
            if (!el) continue;

            let x = -1, y = -1;
            try {
                let b = el.bounds();
                let w = device.width || 0, h = device.height || 0;
                if (b && b.width() > 0 && b.height() > 0) {
                    x = Math.round(b.centerX());
                    y = Math.round(b.centerY());
                    if ((w && (x < 0 || x > w)) || (h && (y < 0 || y > h))) {
                        x = -1;
                        y = -1;
                    }
                }
            } catch (e) {}

            if (x >= 0 && y >= 0) {
                this.log("点击领取奖励: " + kw + " (" + x + "," + y + ")");
                if (!this.safeCoordClick(x, y, 900)) return null;
                return kw;
            }

            this.log("领奖控件无有效坐标，尝试原生 click: " + kw);
            let clicked = false;
            try { if (el.clickable()) { el.click(); clicked = true; } } catch (e) {}
            if (!clicked) { try { el.click(); clicked = true; } catch (e) {} }
            if (clicked) {
                this.sleep(700, 1000);
                return kw;
            }
        }
        return null;
    },

    /* ---------------- 任务节点辅助 ---------------- */

    /** 红色像素检测「去完成」按钮（任务列表是 Flutter/WebView，uiautomator 读不到文字，改用 AutoJs 官方 images 图像识别） */
    detectGoDo() {
        let img;
        try { img = images.captureScreen(); } catch (e) {
            // 若权限已明确拒绝/授权，不再尝试处理授权弹窗（杜绝重复弹窗）
            let res = this.handleAuthDialog();
            if (res === "clicked") this.sleep(700, 400);
            try { img = images.captureScreen(); } catch (e2) { return []; }
        }
        if (!img) return [];
        let w = img.getWidth(), h = img.getHeight();
        let x0 = Math.floor(w * 0.6);
        let rowxs = {};
        for (let y = 0; y < h; y++) {
            let xs = [];
            for (let x = x0; x < w; x++) {
                let col = img.getPixel(x, y);
                let r = (col >> 16) & 0xff, g = (col >> 8) & 0xff, b = col & 0xff;
                if (r > 195 && g < 130 && b < 130 && (r - g) > 40 && (r - b) > 40) xs.push(x);
            }
            if (xs.length >= 3) rowxs[y] = xs;
        }
        let ys = Object.keys(rowxs).map(Number).sort((a, b) => a - b);
        let groups = [];
        if (ys.length) {
            let s = ys[0], p = ys[0];
            for (let i = 1; i < ys.length; i++) {
                if (ys[i] - p <= 14) p = ys[i];
                else { groups.push([s, p]); s = ys[i]; p = ys[i]; }
            }
            groups.push([s, p]);
        }
        let res = [];
        for (let g of groups) {
            let a = g[0], b = g[1];
            let cxs = [];
            for (let y = a; y <= b; y++) if (rowxs[y]) cxs = cxs.concat(rowxs[y]);
            let cx = cxs.length ? Math.floor(cxs.reduce((s, x) => s + x, 0) / cxs.length) : Math.floor(w * 0.8);
            let cy = Math.floor((a + b) / 2);
            res.push({ x: cx, y: cy, y1: a, y2: b, n: cxs.length });
        }
        try { img.recycle(); } catch (e) {}
        return res;
    },

    /** 获取当前屏幕所有「去完成」按钮（红色检测，返回带 bounds/click 的伪元素，供后续点击） */
    findAllGoDo() {
        let dets = this.detectGoDo();
        let arr = [];
        for (let d of dets) {
            let x = d.x, y = d.y;
            let half = Math.max(40, Math.floor((d.y2 - d.y1) / 2) + 14);
            arr.push({
                bounds: () => ({
                    left: x - 70, top: y - half, right: x + 70, bottom: y + half,
                    width: () => 140, height: () => half * 2,
                    centerX: () => x, centerY: () => y
                }),
                click: () => { click(x, y); },
                _det: d
            });
        }
        return arr;
    },

    /** 一次性收集当前屏幕所有有文案节点，供同行描述匹配 */
    collectTextNodes() {
        let arr = [];
        try {
            let all = selector().find();
            for (let el of all) {
                let t = (el.text() || "").trim();
                let d = (el.desc() || "").trim();
                if (!t && !d) continue;
                let b = el.bounds();
                if (b.width() <= 0 || b.height() <= 0) continue;
                arr.push({ t: t, d: d, y: b.centerY(), xRight: b.right, xLeft: b.left });
            }
        } catch (e) {}
        this._textNodes = arr;
        return arr;
    },

    /** 取「去完成」按钮同行左侧的任务描述文本 */
    getTaskRowDesc(btn) {
        let b = btn.bounds();
        let yc = b.centerY();
        let xLeft = b.left;
        let nodes = this._textNodes || this.collectTextNodes();
        let parts = [];
        for (let n of nodes) {
            if (n.t === "去完成") continue;
            if (Math.abs(n.y - yc) < 80 && n.xRight <= xLeft + 12) {
                if (n.t) parts.push(n.t);
                if (n.d) parts.push(n.d);
            }
        }
        return parts.join(" ");
    },

    /** 判断任务描述是否为购买/消费类（需跳过） */
    isSkipTask(desc) {
        if (!desc) return false;
        for (let kw of CONFIG.skipKeywords) {
            if (desc.indexOf(kw) >= 0) return true;
        }
        return false;
    },

    /** 判断任务描述是否为浏览类（正常做）；非跳过类默认按浏览做 */
    isBrowseTask(desc) {
        if (!desc) return true;
        if (this.isSkipTask(desc)) return false;
        for (let kw of CONFIG.browseKeywords) {
            if (desc.indexOf(kw) >= 0) return true;
        }
        return true;
    },

    /** 向下滚动任务列表，加载下方新任务 */
    scrollTaskListDown() {
        let y = CONFIG.taskListScrollY;
        let amt = CONFIG.scrollDownAmount;
        try {
            // 手指向下滚动，触发列表向下滚动加载新任务
            swipe(540, y, 540, y + amt, 350);
        } catch (e) {}
        this.sleep(600, 900);
    },

    /** 上滑（通用，手指向上，页面向下滚） */
    swipeUp(fromX, fromY, toX, toY) {
        try { swipe(fromX, fromY, toX, toY, 400); } catch (e) {}
        this.sleep(600, 900);
    },

    /** 下滑（通用，手指向下，页面回到顶部） */
    swipeDown(fromX, fromY, toX, toY) {
        try { swipe(fromX, fromY, toX, toY, 400); } catch (e) {}
        this.sleep(600, 900);
    },

    /** 每次滑动后随机等待 3~5 秒，再检测控件 */
    scrollWait() {
        let ms = this.randomBetween(CONFIG.nav.scrollWaitMin, CONFIG.nav.scrollWaitMax);
        this.sleep(ms, 0);
    },

    /** 取当前屏内可见的顶部锚点节点（允许部分露出），用于动态计算滑动距离 */
    personalAnchorNodes() {
        let arr = [];
        let h = 0;
        try { h = device.height; } catch (e) {}
        if (!h) h = 2376;
        for (let kw of CONFIG.nav.personalTopAnchors) {
            let found = null;
            try {
                let els = textContains(kw).find();
                if (els && els.length) {
                    for (let el of els) {
                        let b = el.bounds();
                        if (b && b.height() > 0 && b.top() < h && b.bottom() > 0) { found = el; break; }
                    }
                }
            } catch (e) {}
            if (!found) {
                try {
                    let els = descContains(kw).find();
                    if (els && els.length) {
                        for (let el of els) {
                            let b = el.bounds();
                            if (b && b.height() > 0 && b.top() < h && b.bottom() > 0) { found = el; break; }
                        }
                    }
                } catch (e) {}
            }
            if (found) arr.push({ kw: kw, el: found, b: found.bounds() });
        }
        return arr;
    },

    /** 动态下滑：按当前可见顶部控件的 top 计算距离，避免固定距离滑过头 */
    dynamicDownSwipe() {
        let h = 0;
        try { h = device.height; } catch (e) {}
        if (!h) h = 2376;
        let nodes = this.personalAnchorNodes();
        let anchor = null;
        for (let n of nodes) {
            if (n.b && n.b.top() >= 0 && n.b.top() < h) {
                if (!anchor || n.b.top() < anchor.b.top()) anchor = n;
            }
        }
        let x = Math.round((CONFIG.nav.meSwipeFrom.x + CONFIG.nav.meSwipeTo.x) / 2);
        let fromY, toY;
        if (anchor) {
            let targetTop = Math.floor(h * 0.18);
            let dist = Math.max(250, Math.min(900, Math.round(anchor.b.top() - targetTop)));
            fromY = Math.min(h - 160, Math.max(160, Math.round(anchor.b.top()) - 120));
            toY = Math.min(h - 80, fromY + dist);
            this.log("动态下滑：控件「" + anchor.kw + "」top=" + Math.round(anchor.b.top()) + "，距离=" + dist + " (" + fromY + "->" + toY + ")");
        } else {
            fromY = Math.floor(h * 0.28);
            toY = Math.floor(h * 0.62);
            this.log("顶部控件不在可视区，按比例动态下滑 (" + fromY + "->" + toY + ")");
        }
        this.swipeDown(x, fromY, x, toY);
    },

    /** 动态上滑：按当前可见顶部控件下沿计算距离，避免固定距离跳过闲鱼币 */
    dynamicUpSwipe() {
        let h = 0;
        try { h = device.height; } catch (e) {}
        if (!h) h = 2376;
        let nodes = this.personalAnchorNodes();
        let bottom = 0;
        for (let n of nodes) {
            if (n.b && n.b.bottom() > bottom) bottom = n.b.bottom();
        }
        let x = Math.round((CONFIG.nav.meSwipeFrom.x + CONFIG.nav.meSwipeTo.x) / 2);
        let fromY, toY;
        if (bottom > 0) {
            let dist = Math.max(320, Math.min(820, Math.round((h - bottom) * 0.8)));
            fromY = Math.min(h - 120, Math.round(bottom) + 80);
            toY = Math.max(100, fromY - dist);
            this.log("动态上滑：锚点下沿=" + Math.round(bottom) + "，距离=" + dist + " (" + fromY + "->" + toY + ")");
        } else {
            fromY = Math.floor(h * 0.72);
            toY = Math.floor(h * 0.35);
            this.log("无可见锚点，按比例动态上滑 (" + fromY + "->" + toY + ")");
        }
        this.swipeUp(x, fromY, x, toY);
    },

    /** 用用户截图中的精确 bounds 匹配顶部锚点，避免 textContains 被屏外/隐藏节点干扰 */
    detectPersonalAnchorsBySignature() {
        let hits = [];
        try {
            let all = selector().find();
            if (!all || !all.length) return hits;
            for (let el of all) {
                let t = (el.text() || "").trim();
                if (!t) continue;
                for (let sig of CONFIG.nav.personalAnchorSignatures) {
                    if (t.indexOf(sig.text) < 0) continue;
                    let b = el.bounds();
                    if (!b || b.height() <= 0) continue;
                    let x1 = sig.bounds[0], y1 = sig.bounds[1];
                    if (Math.abs(b.left() - x1) > 45) continue;
                    if (Math.abs(b.top() - y1) > 90) continue;
                    hits.push(sig.text);
                    break;
                }
            }
        } catch (e) {}
        return hits;
    },

    /** 当前屏幕完整可见的个人页顶部锚点关键词 */
    visiblePersonalTopAnchors() {
        let hits = this.detectPersonalAnchorsBySignature();
        for (let kw of CONFIG.nav.personalTopAnchors) {
            if (hits.indexOf(kw) >= 0) continue;
            let visible = false;
            try {
                let els = textContains(kw).find();
                if (els && els.length) {
                    for (let el of els) {
                        if (this.isFullyVisible(el, 20)) { visible = true; break; }
                    }
                }
            } catch (e) {}
            if (!visible) {
                try {
                    let els = descContains(kw).find();
                    if (els && els.length) {
                        for (let el of els) {
                            if (this.isFullyVisible(el, 20)) { visible = true; break; }
                        }
                    }
                } catch (e) {}
            }
            if (visible) hits.push(kw);
        }
        return hits;
    },

    /**
     * 先按用户提供的三个入口控件签名检测；三者任一可见就停止滑动。
     * 只有三个入口都不可见时，才用四个顶部锚点辅助下滑回顶部。
     */
    ensurePersonalTopAnchors() {
        let total = CONFIG.nav.personalTopAnchors.length;
        let max = CONFIG.nav.maxDownScrolls;
        let coinHits = this.detectKnownCoinControls();
        if (coinHits.length) {
            this.log("滑动前检测：已命中已知入口控件 " + coinHits.map(h => h.key).join("、") + "，跳过下滑");
            return true;
        }
        for (let i = 0; i < max; i++) {
            let hits = this.visiblePersonalTopAnchors();
            if (hits.length >= total) {
                this.log("滑动前检测：四个顶部控件均已可见: " + hits.join("、"));
                return true;
            }
            this.log("滑动前检测：顶部控件可见 " + hits.length + "/" + total + "（" + (hits.join("、") || "无") + "），向下动态滑动一次");
            this.dynamicDownSwipe();
            this.scrollWait();
            this.handlePopups();
            coinHits = this.detectKnownCoinControls();
            if (coinHits.length) {
                this.log("滑动后检测：已命中已知入口控件 " + coinHits.map(h => h.key).join("、") + "，停止下滑");
                return true;
            }
            hits = this.visiblePersonalTopAnchors();
            if (hits.length >= total) {
                this.log("滑动后检测：四个顶部控件均已可见: " + hits.join("、"));
                return true;
            }
            this.log("滑动后检测：仍只有 " + hits.length + "/" + total + " 个顶部控件可见");
            if (hits.length === 0) {
                this.log("下滑后未找到任何顶部控件，停止下滑，改为上滑查找闲鱼币");
                return false;
            }
        }
        this.log("下滑已达上限 " + max + " 次，仍未命中入口控件，改为上滑查找闲鱼币");
        return false;
    },

    /** 是否确实处在个人页：必须看到个人页顶部/内容特征，不能只靠底部「我的」 */
    isOnPersonalPage() {
        if (this.visiblePersonalTopAnchors().length > 0) return true;
        let vt = this._visibleTextOnScreen();
        if (!vt) return false;
        return vt.indexOf("帮助与客服") >= 0
            || vt.indexOf("我发布的") >= 0
            || vt.indexOf("我的交易") >= 0
            || vt.indexOf("宝贝曝光数") >= 0
            || vt.indexOf("设置") >= 0;
    },

    /** 个人页上下文：严格特征命中，或页面加载中但仍在闲鱼且不是首页信息流 */
    isPersonalContext() {
        if (this.isOnPersonalPage()) return true;
        if (this.isHomeFeed()) return false;
        try { return !!this.findBottomMe() && this.isInXianyu(); } catch (e) { return false; }
    },

    /** 等待个人页：区分首页、加载中、真正个人页 */
    waitPersonalPageRobust(timeout) {
        timeout = timeout || 8000;
        let t0 = Date.now();
        let blankLog = 0;
        while (Date.now() - t0 < timeout) {
            if (this.shouldStop()) return "stop";
            if (this.isOnPersonalPage()) {
                this.log("个人页特征已出现: " + this.visiblePersonalTopAnchors().join("、"));
                return "personal";
            }
            let vt = this._visibleTextOnScreen();
            if (vt && vt.indexOf("同城") >= 0 && vt.indexOf("卖闲置") >= 0 && vt.indexOf("消息") >= 0) {
                return "homeFeed";
            }
            if (!vt && this.findBottomMe() && blankLog++ % 8 === 0) {
                this.log("页面文案为空但底部导航存在，按个人页加载中继续等待");
            }
            this.sleep(400, 300);
        }
        return "unknown";
    },

    /** 是否停在同一级首页信息流：有底部导航但没有个人页特征 */
    isHomeFeed() {
        let vt = this._visibleTextOnScreen();
        if (!vt) return false;
        if (this.isOnPersonalPage()) return false;
        return vt.indexOf("同城") >= 0 && vt.indexOf("卖闲置") >= 0 && vt.indexOf("消息") >= 0;
    },

    /** 当前页标记，仅用于日志 */
    pageTag() {
        if (this.isOnPersonalPage()) return "personal";
        if (this.isHomeFeed()) return "homeFeed";
        if (this.isCoinCenter(true)) return "coinCenter";
        return "unknown";
    },

    /** AutoJs 控件分析对话框：属性/值/关闭 同时出现 */
    isControlInspectorOpen() {
        let vt = this._visibleTextOnScreen();
        if (!vt) return false;
        return vt.indexOf("属性") >= 0 && vt.indexOf("值") >= 0 && vt.indexOf("关闭") >= 0;
    },

    /** 关闭 AutoJs 控件分析对话框，避免它拦截所有坐标点击 */
    closeControlInspector() {
        // 没打开对话框就是正常状态，必须返回 true；之前返回 false 导致直接放弃进入币中心。
        if (!this.isControlInspectorOpen()) return true;
        this.log("检测到 AutoJs 控件分析对话框，先关闭");
        back();
        this.sleep(600, 400);
        if (!this.isControlInspectorOpen()) return true;
        try {
            let els = text("关闭").find();
            if (els && els.length) {
                let b = els[0].bounds();
                if (b && b.width() > 0 && b.height() > 0) {
                    let x = Math.round(b.centerX()), y = Math.round(b.centerY());
                    this.log("穿透点击控件分析对话框「关闭」(" + x + "," + y + ")");
                    click(x, y);
                    this.sleep(600, 400);
                }
            }
        } catch (e) {}
        if (this.isControlInspectorOpen()) {
            this.log("控件分析对话框仍存在，停止导航避免误点");
            return false;
        }
        return true;
    },

    /* ---------------- 弹窗 / 完成态 ---------------- */

    /** 收集当前屏幕内真实可见的 text/desc，避免把屏外/隐藏节点当成页面特征 */
    _visibleTextOnScreen() {
        let s = "";
        let w = 0, h = 0;
        try { w = device.width; h = device.height; } catch (e) {}
        if (!w) w = 1080;
        if (!h) h = 2376;
        try {
            for (let el of selector().find()) {
                let t = (el.text() || "").trim();
                let d = (el.desc() || "").trim();
                if (!t && !d) continue;
                let b = el.bounds();
                if (!b || b.width() <= 0 || b.height() <= 0) continue;
                if (b.right() < 0 || b.left() > w || b.bottom() < 0 || b.top() > h) continue;
                if (t) s += " " + t;
                if (d) s += " " + d;
            }
        } catch (e) {}
        return s;
    },

    /** 一次性收集当前屏幕可见文本(text+desc)，用于快速判断弹窗，避免逐关键词空等超时 */
    _visibleText() {
        let s = "";
        try {
            for (let el of selector().find()) {
                let t = (el.text() || "").trim();
                let d = (el.desc() || "").trim();
                if (t) s += " " + t;
                if (d) s += " " + d;
            }
        } catch (e) {}
        return s;
    },

    _popupClickCount: {},
    _authClickCount: 0,

    /**
     * 等待系统截屏授权弹窗真正出现（不立即点击）。
     * 弹窗是调用 captureScreen 后由系统"异步"弹出的，必须等它出现再操作。
     * @returns {object|null} 弹窗对象（或标题命中标记），超时返回 null
     */
    waitAuthDialog(timeout) {
        timeout = timeout || 3000;
        let cfg = CONFIG.authDialog;
        // 用轮询次数计时（每轮 sleep 约 150-300ms），避免依赖 java 时间戳
        let rounds = Math.max(1, Math.ceil(timeout / 200));
        for (let i = 0; i < rounds; i++) {
            if (this.shouldStop()) return null;
            try {
                let dialog = id(cfg.resourceId).findOnce();
                if (dialog) return dialog;
            } catch (e) {}
            try {
                let title = id(cfg.titleId).findOnce();
                if (title) return { titleMatched: true };
            } catch (e) {}
            // 标题文本兜底
            try {
                let vt = this._visibleText();
                for (let kw of cfg.titleKeywords) {
                    if (vt.indexOf(kw) >= 0) return { titleMatched: kw };
                }
            } catch (e) {}
            this.sleep(150, 100);
        }
        return null;
    },

    /**
     * 点击授权弹窗上的"开始"按钮（只有确认弹窗已出现才调用）。
     * 日志在点击"成功之后"才输出，保证日志与实际操作顺序一致。
     * @returns {boolean} 是否成功点到了按钮
     */
    /**
     * 取授权弹窗「开始」按钮的实时坐标（不依赖写死坐标，兼容不同分辨率/弹窗布局）
     */
    authStartPoint() {
        let cfg = CONFIG.authDialog;
        try {
            let btn = id(cfg.startBtnId).findOnce();
            if (btn) {
                let b = btn.bounds();
                if (b && b.width() > 0 && b.height() > 0) {
                    return { x: Math.round(b.centerX()), y: Math.round(b.centerY()) };
                }
            }
        } catch (e) {}
        try {
            let el = textMatches("^(开始|立即开始|允许)$").clickable(true).findOnce(800);
            if (el) {
                let b = el.bounds();
                if (b && b.width() > 0) return { x: Math.round(b.centerX()), y: Math.round(b.centerY()) };
            }
        } catch (e) {}
        return cfg.startFallbackPoint || { x: 845, y: 1754 };
    },

    /**
     * 点击坐标（底层输入）。关键：AutoJs6 必须用 shizuku() 才是 ADB 级权限，
     * shell() 只是普通 app 权限(uid 10381)，input tap 会返回 255 点不动系统安全弹窗。
     */
    shellTap(x, y) {
        let tried = [];
        // 方案1：shizuku() —— AutoJs6 6.4+ 专用，ADB 级权限
        try {
            if (typeof shizuku === "function") {
                let r = shizuku("input tap " + x + " " + y);
                let code = (r && r.code !== undefined) ? r.code : -999;
                tried.push("shizuku->code=" + code);
                this.sleep(600, 400);
                if (!this.isAuthDialogVisible()) {
                    this.log("shizuku input tap 成功，授权弹窗已消失");
                    return true;
                }
            } else {
                tried.push("shizuku未定义");
            }
        } catch (e) {
            tried.push("shizuku ERR:" + e);
        }
        // 方案2：$shizuku() 兼容写法
        try {
            if (typeof $shizuku === "function") {
                let r = $shizuku("input tap " + x + " " + y);
                let code = (r && r.code !== undefined) ? r.code : -999;
                tried.push("$shizuku->code=" + code);
                this.sleep(600, 400);
                if (!this.isAuthDialogVisible()) {
                    this.log("$shizuku input tap 成功，授权弹窗已消失");
                    return true;
                }
            }
        } catch (e) {
            tried.push("$shizuku ERR:" + e);
        }
        // 方案3：shell 兜底（普通权限，多数情况无效）
        try {
            let r = shell("input tap " + x + " " + y, true);
            let code = (r && r.code !== undefined) ? r.code : -999;
            tried.push("shell->code=" + code);
            this.sleep(500, 300);
            if (!this.isAuthDialogVisible()) {
                this.log("shell input tap 成功，授权弹窗已消失");
                return true;
            }
        } catch (e) {
            tried.push("shell ERR:" + e);
        }
        this.log("点击尝试结果: " + tried.join(", "));
        return false;
    },

    /**
     * 点击授权弹窗「开始」按钮：shell 底层点击(Shizuku) + 无障碍点击 + 实时坐标，
     * 每次点击后校验弹窗是否消失，杜绝"假成功"。
     */
    clickAuthStart(waitBtnMs) {
        let cfg = CONFIG.authDialog;
        let p = this.authStartPoint();
        this.log("定位授权「开始」按钮坐标: (" + p.x + "," + p.y + ")");

        // 方案1（首选）：shell input tap（Shizuku 高权限），实时坐标
        if (this.shellTap(p.x, p.y)) return true;

        // 方案2：无障碍控件点击（部分机型可用，作为兜底）
        let clicked = false;
        try {
            let btn = id(cfg.startBtnId).findOnce();
            if (btn && btn.clickable()) { btn.click(); clicked = true; }
        } catch (e) {}
        if (!clicked) {
            for (let kw of cfg.startKeywords) {
                try {
                    let el = textMatches("^" + kw + "$").clickable(true).findOnce(500);
                    if (!el) el = text(kw).clickable(true).findOnce(500);
                    if (el) { el.click(); clicked = true; break; }
                } catch (e) {}
            }
        }
        if (clicked) {
            this.sleep(500, 300);
            if (!this.isAuthDialogVisible()) {
                this.log("已通过无障碍点击「开始」，授权弹窗已消失");
                return true;
            }
        }

        // 方案3：坐标点击（AutoJs 的 click(x,y) 走无障碍手势，部分机型可用）
        try {
            click(p.x, p.y);
            this.sleep(500, 300);
            if (!this.isAuthDialogVisible()) {
                this.log("已通过坐标手势点击「开始」，授权弹窗已消失");
                return true;
            }
        } catch (e) {}

        this.log("所有点击方式均未能关闭授权弹窗");
        return false;
    },

    /**
     * 完整处理一次截屏授权：等待弹窗出现 -> 点击开始 -> 等待弹窗消失 -> 验证截图能力。
     * @returns {string} "granted" 已授权 / "wait" 弹窗未出现 / "fail" 点击或验证失败
     */
    handleAuthDialog(quick) {
        // 状态守卫：若权限已被拒绝或已授权，绝不再碰授权弹窗，避免重复弹窗循环
        if (this._captureState === "denied" || this._captureState === "granted") return "skip";
        let cfg = CONFIG.authDialog;
        // 第一步：等待弹窗真正弹出（关键：不再立即点击）
        // quick 模式只立即检测一次，供高频调用的 handlePopups 使用，避免拖慢流程
        let dlg = quick ? this.waitAuthDialog(150) : this.waitAuthDialog(cfg.waitDialogMs || 3500);
        if (!dlg) {
            if (!quick) this.log("截屏授权弹窗尚未出现，暂不点击「开始」");
            return "wait";
        }
        this.log("检测到截屏授权弹窗，准备点击「开始」");

        // 第二步：弹窗已出现，点击"开始"（点击成功后才记日志）
        let clicked = this.clickAuthStart(cfg.waitButtonMs || 2500);
        if (!clicked) {
            this.log("授权弹窗已出现但未找到可点的「开始」按钮");
            return "fail";
        }

        // 第三步：等待弹窗消失（系统处理授权需要时间）
        try {
            if (dlg && dlg.exists && dlg.exists()) { try { dlg.waitForGone(cfg.waitGoneMs || 2500); } catch (e) {} }
        } catch (e) {}
        this.sleep(500, 300);
        return "clicked";
    },

    /**
     * 【v5 核心】在 UI 线程用 shizuku(input tap) 点击系统安全弹窗的"开始"。
     * 关键结论：shizuku 必须在 UI 线程调用。v4 在子线程调用触发
     * "Servant looper is unavailable after runtime recycling"，线程直接崩溃。
     * 用 ui.post + setTimeout 递归把点击动作全部调度到 UI 线程执行。
     * 状态机保证：只在 requesting 期间点，且弹窗消失后立即停，杜绝重复弹窗。
     */
    startUiClicker() {
        let p = CONFIG.authDialog.startFallbackPoint || { x: 845, y: 1754 };
        let self = this;
        let maxTap = 12;          // 最多点 12 次（约 9 秒），防止空转
        let tapCount = 0;
        self.log("UI线程点击器已装载，目标坐标(" + p.x + "," + p.y + ")，shizuku=" + (typeof shizuku === "function"));

        let tick = function () {
            ui.post(function () {
                // 状态守卫：授权完成/被拒/停止 => 立即停，不再点击
                if (self._captureState !== "requesting" || AppState.stopFlag || tapCount >= maxTap) {
                    self.log("UI线程点击器停止：state=" + self._captureState + " tapCount=" + tapCount);
                    return;
                }
                let r = null;
                try {
                    if (typeof shizuku === "function") {
                        r = shizuku("input tap " + p.x + " " + p.y);
                    } else if (typeof $shizuku === "function") {
                        r = $shizuku("input tap " + p.x + " " + p.y);
                    }
                } catch (e) {
                    self.log("UI线程 shizuku 点击异常: " + e);
                }
                tapCount++;
                self.log("UI线程 shizuku 点击「开始」(" + p.x + "," + p.y + ") 第" + tapCount + "次 code=" + (r ? r.code : "null"));
                setTimeout(tick, 750);
            });
        };
        // 弹窗在 requestScreenCapture 后约 0.5s 弹出，延迟 1s 开始第一次点击。
        // 关键：首次 setTimeout 也必须在 UI 线程登记，否则定时器挂在被阻塞的
        // 任务线程 looper 上永远不会触发。用 ui.post 把定时器链迁到 UI 线程。
        ui.post(function () {
            setTimeout(tick, 1000);
        });
    },

    /**
     * 【独立前置步骤】申请截图权限并自动点"开始"完成授权。
     * 关键教训：不能在子线程里调用 shell()/requestScreenCapture()——
     * 子线程的 shell 会触发 AutoJs6 运行时回收，导致主线程 requestScreenCapture
     * 抛 "Servant looper is unavailable after runtime recycling" 异常。
     * 因此这里全部在主线程顺序执行：申请 -> 等弹窗 -> 点开始 -> 验证。
     * @returns {boolean} 是否拿到截图权限
     */
    requestCapturePermission() {
        // 状态守卫：已授权直接返回；已申请过(无论成功失败)都不再重复申请，杜绝弹窗循环
        if (this._captureState === "granted") return true;
        if (this._captureState === "denied") {
            this.log("截图权限此前已被拒绝，本次不再重复申请（避免弹窗循环）");
            return false;
        }
        if (this._captureState === "requesting") {
            this.log("截图权限正在申请中，跳过重复申请");
            return false;
        }

        this.log("=== 前置步骤：申请屏幕捕获权限（仅申请一次）=== (v5 UI线程点击)");
        this._captureState = "requesting";

        // 【关键修复 v5】绝不在 threads.start() 子线程里调用 shizuku()。
        // 日志证据：v4 守候线程启动后无任何点击日志，且出现
        // "Servant looper is unavailable after runtime recycling" —— 这是 AutoJs6
        // 子线程调用 shizuku 破坏运行时的典型报错，守候线程第一次调用即崩溃，
        // 根本走不到点击分支。点击改由 UI 线程的 startUiClicker() 完成。
        this.startUiClicker();

        // 任务线程申请权限（阻塞等待 UI 线程点击器点"开始"）
        let granted = false;
        try {
            granted = images.requestScreenCapture(false);
        } catch (e) {
            try { granted = requestScreenCapture(false); } catch (e2) {
                this.log("requestScreenCapture 异常: " + e2);
            }
        }

        // 关键：只申请这一次。成功=granted，失败(含用户取消)=denied，后续绝不重复申请。
        if (granted) {
            this._captureState = "granted";
            this.log("截图权限已就绪");
            return true;
        }
        this._captureState = "denied";
        this.log("截图权限未获取（用户取消或授权失败）。本次运行不再重复弹窗，OCR相关检测将以空结果降级处理");
        return false;
    },

    /**
     * 授权弹窗是否在前台（shizuku ADB级 dumpsys 检测，不受无障碍/systemui安全窗口限制）。
     * 系统 MediaProjection 弹窗 activity 为 MediaProjectionPermissionActivity。
     * 不使用管道（shizuku 未必支持），改为逐行解析：只有"前台行"同时命中才算数，
     * 避免后台回退栈里的同名 activity 造成误判而在弹窗未出现时误触。
     */
    isAuthDialogByShizuku() {
        let run = function (cmd) {
            try {
                if (typeof shizuku === "function") return shizuku(cmd);
                if (typeof $shizuku === "function") return $shizuku(cmd);
            } catch (e) {}
            return null;
        };
        let hasTop = function (s) {
            if (!s) return false;
            for (let line of s.split("\n")) {
                if ((line.indexOf("topResumedActivity") >= 0 || line.indexOf("ResumedActivity") >= 0 || line.indexOf("mResumedActivity") >= 0)
                    && line.indexOf("MediaProjectionPermissionActivity") >= 0) return true;
            }
            return false;
        };
        let r = run("dumpsys activity activities");
        if (hasTop(r && r.result ? String(r.result) : "")) return true;
        let r2 = run("dumpsys window windows");
        let s2 = r2 && r2.result ? String(r2.result) : "";
        for (let line of s2.split("\n")) {
            if (line.indexOf("mCurrentFocus") >= 0 && line.indexOf("MediaProjectionPermissionActivity") >= 0) return true;
        }
        return false;
    },

    /** 授权弹窗当前是否可见（立即检测，不等待） */
    isAuthDialogVisible() {
        try { if (id(CONFIG.authDialog.resourceId).findOnce()) return true; } catch (e) {}
        try {
            let t = id(CONFIG.authDialog.titleId).findOnce();
            if (t) return true;
        } catch (e) {}
        return false;
    },

    handlePopups(maxRound) {
        maxRound = maxRound || 3;
        for (let i = 0; i < maxRound; i++) {
            if (this.shouldStop()) break;
            // 授权弹窗最高优先级：必须在"取消"之前处理，否则截图权限永远拿不到
            // 用 quick 模式快速检测，避免每次都等待3秒拖慢流程
            let authRes = this.handleAuthDialog(true);
            if (authRes === "clicked") continue;   // 已点"开始"，重新检测下一轮
            // 一次性快照匹配，避免每个关键词都空等 findByText/findByDesc 超时
            let allText = this._visibleText();
            if (!allText) { this._popupClickCount = {}; break; }
            let hit = null;
            for (let kw of CONFIG.confirmKeywords) { if (allText.indexOf(kw) >= 0) { hit = kw; break; } }
            if (!hit) for (let kw of CONFIG.closeKeywords) { if (allText.indexOf(kw) >= 0) { hit = kw; break; } }
            if (!hit) { this._popupClickCount = {}; break; }
            // 防死循环：同一弹窗关键词连续点击超过上限仍存在，说明点不掉，放弃
            this._popupClickCount[hit] = (this._popupClickCount[hit] || 0) + 1;
            if (this._popupClickCount[hit] > 4) {
                this.log("弹窗「" + hit + "」多次点击无效，放弃处理");
                this._popupClickCount[hit] = 0;
                break;
            }
            // 前台保护：只在闲鱼/systemui/选择框界面点弹窗文字，
            // 绝不在 AutoJs6 自己的界面点（GUI 上有"开始/停止"按钮，误点会中断脚本）
            let pkg = this.foregroundPackage();
            if (pkg) {
                let safe = pkg.indexOf(CONFIG.xianyuPackage) >= 0
                        || pkg.indexOf("systemui") >= 0
                        || pkg.indexOf("chooser") >= 0
                        || pkg.indexOf("resolver") >= 0;
                if (!safe) {
                    this.log("前台为 " + pkg + "，跳过弹窗点击「" + hit + "」");
                    break;
                }
            }
            this.log("处理弹窗: " + hit);
            // 捕获异常，避免单个弹窗点击异常中断整个任务线程
            try { this.click(hit, 1000); } catch (e) { this.log("点击弹窗异常: " + e); break; }
        }
    },

    isDone() {
        for (let kw of CONFIG.doneKeywords) {
            if (this.findByText(kw, 700) || this.findByDesc(kw, 700)) return true;
        }
        return false;
    },

    back(delay) {
        back();
        sleep(delay || CONFIG.backDelay);
    },

    /* ---------------- 前台包名判断（任务阶段/第三方返回阶段用，纯读取不拉起） ---------------- */

    /** 获取前台包名：兼容 device.getCurrentPackageName(属性或方法) 与 currentPackage()，只读不操作 */
    foregroundPackage() {
        try {
            let v = device.getCurrentPackageName;
            if (typeof v === "function") v = v.call(device);
            if (v) return String(v).toLowerCase();
        } catch (e) {}
        try {
            if (typeof currentPackage === "function") {
                let p = currentPackage();
                if (p) return String(p).toLowerCase();
            }
        } catch (e) {}
        return "";
    },

    /** 前台包名是否闲鱼主程序（严格等于包名；取不到包名时回退 activity 判断，避免脚本瘫痪） */
    isXianyuByPackage() {
        let pkg = this.foregroundPackage();
        if (!pkg) return this.isInXianyu();           // 包名 API 不可用时退回原 activity 判断
        if (pkg === CONFIG.xianyuPackage) return true;
        return pkg.indexOf(CONFIG.xianyuPackage) >= 0; // 兼容带 :分身 后缀
    },

    /* ---------------- 页面上下文判断 ---------------- */

    /** 当前前台是否闲鱼：同时匹配 idlefish 与 fleamarket（闲鱼真实 activity 前缀），并用包名兜底 */
    isInXianyu() {
        try {
            let act = (this.currentActivityName() || "").toLowerCase();
            if (act.indexOf(CONFIG.xianyuPackage) >= 0) return true;
            if (act.indexOf("com.taobao.fleamarket") >= 0) return true;
            if (act.indexOf("fleamarket") >= 0) return true;
        } catch (e) {}
        let pkg = this.foregroundPackage();
        if (pkg && pkg.indexOf(CONFIG.xianyuPackage) >= 0) return true;
        return false;
    },

    /** 当前是否在第三方App（非闲鱼、非桌面、非AutoJs窗口） */
    isThirdPartyApp() {
        try {
            let act = (this.currentActivityName() || "").toLowerCase();
            if (!act) return false;
            if (act.indexOf("autojs") >= 0) return false;
            if (act.indexOf("launcher") >= 0) return false;
            if (act.indexOf("systemui") >= 0) return false;
            if (act.indexOf(CONFIG.xianyuPackage) >= 0) return false;
            if (act.indexOf("fleamarket") >= 0) return false;
            return true;
        } catch (e) {}
        return false;
    },

    /**
     * 页面上下文判断：
     *  - taskList   任务列表（「去完成」或「领取奖励」命中）
     *  - coinCenter 闲鱼币中心
     *  - xianyu     闲鱼内其他页面
     *  - thirdParty 第三方App（闲鱼跳转过去的）
     *  - unknown    桌面/AutoJs窗口等不明界面
     */
    getPageContext() {
        if (this.isTaskList()) return "taskList";
        if (this.isCoinCenter()) return "coinCenter";
        if (this.isInXianyu()) return "xianyu";
        if (this.isThirdPartyApp()) return "thirdParty";
        return "unknown";
    },

    /** 是否出现「再按一次返回键返回手机淘宝」这类提示 */
    isDoubleBackPrompt() {
        let kws = CONFIG.doubleBackPromptKeywords;
        let vt = this._visibleText();
        if (vt) {
            for (let kw of kws) {
                if (vt.indexOf(kw) >= 0) return true;
            }
        }
        for (let kw of kws) {
            try {
                if (textContains(kw).exists()) return true;
                if (descContains(kw).exists()) return true;
            } catch (e) {}
        }
        return false;
    },

    /** 是否为已知「第一次返回只提示、再按一次才退出」的第三方 App */
    isDoubleBackExitApp(pkg) {
        pkg = pkg || this.foregroundPackage();
        if (!pkg || pkg.indexOf(CONFIG.xianyuPackage) >= 0) return false;
        for (let p of CONFIG.doubleBackExitPackages) {
            if (pkg.indexOf(p) >= 0) return true;
        }
        return false;
    },

    /**
     * 【v10 新增】仍在币中心域时，不按 back，直接从币中心入口重新进任务列表。
     * 币中心与任务列表同属 WebHybridActivity，此时按 back 会退到个人页；
     * 只有从入口重新进入才是安全路径。
     */
    reenterTaskListFromCoinCenter() {
        if (this.isTaskList()) return true;
        if (!this.isCoinCenter(true) && !this.isCoinCenter()) {
            this.log("不在币中心域，无法从入口重进任务列表");
            return false;
        }
        this.log("仍在币中心域，改从入口重新进入任务列表（不按 back）");
        for (let entry of CONFIG.coinCenter.entries) {
            if (this.shouldStop()) return false;
            if (!this.isXianyuByPackage()) continue;
            this.log("重新点击币中心入口: " + entry.name + " (" + entry.x + "," + entry.y + ")");
            if (!this.safeCoordClick(entry.x, entry.y, 1200)) continue;
            this.sleep(3000, 1000);
            this.handlePopups();
            if (this.waitTaskList(8000)) {
                this.log("已从币中心入口重新进入任务列表");
                return true;
            }
        }
        return false;
    },

    /**
     * 返回任务列表：
     *  - 默认逐级单击 back，每步检查「去完成/领取奖励」；
     *  - 只有识别到「再按一次返回键…」提示，或仍在已知需双击退出的第三方 App 时，
     *    才按提示再按一次退出；
     *  - 退出第三方 App 后若没直接回任务列表，再补一次 back。
     * 不再对所有任务固定双击，避免普通闲鱼页面被多按飞。
     */
    returnToTaskList() {
        if (this.isTaskList()) return true;

        // 页面刚跳回来时任务按钮可能晚出现，先短等再确认，避免误按 back 退回个人页。
        for (let w = 0; w < 3; w++) {
            this.sleep(350, 500);
            if (this.isTaskList()) {
                this.log("等待后确认已在任务列表，不执行 back");
                return true;
            }
        }

        for (let i = 0; i < 6; i++) {
            if (this.shouldStop()) return false;
            let beforePkg = this.foregroundPackage();
            this.log("返回任务列表：单击 back " + (i + 1) + "/6");
            back();
            this.sleep(600, 900);
            this.handlePopups();
            if (this.isTaskList()) { this.log("已返回任务列表(单击)"); return true; }

            // 【v10 核心】币中心域与任务列表同属 WebHybridActivity：
            // back 后仍在币中心域却没有任务按钮，说明已经退出任务列表，继续 back 就会退回个人页。
            // 这里立即停止 back，改从币中心入口重新进入，杜绝「进任务列表又退回个人页」。
            if (this.isCoinCenter(true)) {
                this.log("back 后仍在币中心域且无任务列表，停止继续 back（避免退回个人页）");
                return this.reenterTaskListFromCoinCenter();
            }
            // 【v10】万一已经退到个人页，立即停止 back，重新进币中心再进任务列表
            if (this.isOnPersonalPage()) {
                this.log("back 后已到个人页，停止继续 back，重新进币中心");
                if (this.gotoCoinCenterSimple() && this.isCoinCenter()) {
                    return this.reenterTaskListFromCoinCenter();
                }
                return false;
            }

            let afterPkg = this.foregroundPackage();
            let prompt = this.isDoubleBackPrompt();
            let sameKnownApp = !!(beforePkg && afterPkg && beforePkg === afterPkg && this.isDoubleBackExitApp(afterPkg));
            if (prompt || this.isDoubleBackExitApp(afterPkg) || sameKnownApp) {
                this.log("识别到双击退出场景" + (prompt ? "（返回提示）" : "（已知应用）") + "：再按一次 back 退出第三方App");
                back();
                this.sleep(700, 1100);
                this.handlePopups();
                if (this.isTaskList()) { this.log("已返回任务列表(按提示退出)"); return true; }

                this.log("已退出第三方App，再返回一次到任务列表");
                back();
                this.sleep(700, 1000);
                this.handlePopups();
                if (this.isTaskList()) { this.log("已返回任务列表(退出后补返回)"); return true; }
                continue;
            }
        }

        this.log("多次返回仍未到任务列表（当前: " + (this.foregroundPackage() || "未知") + "）");
        return false;
    },

    /* ---------------- 保活 / 悬浮窗 ---------------- */

    _keepAliveTick() {
        try {
            if (CONFIG.keepAlive.wakeup !== false) device.wakeUp();
        } catch (e) {}
    },

    _setupFloaty() {
        try {
            this._floaty = floaty.window(
                <frame gravity="center" bg="#80000000" padding="14">
                    <text id="text" text="运行中..." textColor="#ffffff" textSize="14"/>
                </frame>
            );
            // 固定悬浮窗位置，禁止拖动，避免遮挡闲鱼中间/右侧控件
            try { this._floaty.setAdjustEnabled(false); } catch (e) {}
            // floaty to top-right, avoid covering coin entry (131,1754) and earn-more (970,1462)
            try {
                this.sleep(400, 700);
                let fw = this._floaty.getWidth(), fh = this._floaty.getHeight();
                if (!fw || fw < 20) fw = 150;
                if (!fh || fh < 20) fh = 48;
                this._floaty.setPosition(Math.round(device.width - fw - 16), 100);
            } catch (e) {
                try { this._floaty.setPosition(Math.round(device.width - 166), 100); } catch (e2) {}
            }
        } catch (e) {
            this._floaty = null;
        }
    },

    setFloaty(text) {
        if (this._floaty) {
            try {
                ui.run(() => { this._floaty.text.setText(text); });
            } catch (e) {}
        }
    },

    closeFloaty() {
        if (this._floaty) {
            try { ui.run(() => { this._floaty.close(); }); } catch (e) {}
            this._floaty = null;
        }
    },

    /* ---------------- 模拟人工浏览 ---------------- */

    simulateBrowse(durationMs, maxRounds) {
        durationMs = durationMs || CONFIG.browse.taskDuration;
        maxRounds = maxRounds || CONFIG.browse.maxSwipeRounds;
        let start = Date.now();
        let w = device.width, h = device.height;
        let round = 0;
        while (Date.now() - start < durationMs && round < maxRounds && !this.shouldStop()) {
            round++;
            let fromY = this.randomBetween(Math.round(h * 0.35), Math.round(h * 0.62));
            let toY = fromY - this.randomBetween(Math.round(h * CONFIG.browse.swipeRatioMin), Math.round(h * CONFIG.browse.swipeRatioMax));
            let dur = this.randomBetween(CONFIG.browse.swipeDurationMin, CONFIG.browse.swipeDurationMax);
            try { swipe(540, fromY, 540, Math.max(60, toY), dur); } catch (e) {}
            this.sleep(CONFIG.browse.dwellMin, CONFIG.browse.dwellMax - CONFIG.browse.dwellMin);
            if (round % 2 === 0 && !this.shouldStop()) {
                try { swipe(540, Math.max(60, toY), 540, fromY, dur); } catch (e) {}
                this.sleep(CONFIG.browse.dwellMin, CONFIG.browse.dwellMax - CONFIG.browse.dwellMin);
            }
            this._keepAliveTick();
            this.setFloaty("任务浏览中 " + round + "/" + maxRounds);
        }
    },

    /* ---------------- 日志 ---------------- */

    log(msg) {
        console.log("[KolaCore] " + msg);
        let line = "[" + new Date().toLocaleTimeString() + "] " + msg;
        AppState.logLines.push(line);
        if (AppState.logLines.length > AppState.maxLogLines) AppState.logLines.shift();
        // 实时落盘：PC 端 watch_log.ps1 增量读取该文件，实时显示到 VS Code 终端
        this._appendLogFile(line);
        _refreshLog();
    },

    /**
     * 追加一行到运行日志文件（供 PC 端实时拉取）。
     * 主路径与备用路径依次尝试，任意一份写成功即可；
     * 全部失败时静默忽略，绝不影响主流程。
     */
    _appendLogFile(line) {
        try {
            let paths = [CONFIG.log.file, CONFIG.log.fileFallback];
            for (let p of paths) {
                try {
                    files.append(p, line + "\n");
                    return true;
                } catch (e) {}
            }
        } catch (e) {}
        return false;
    },

    shouldStop() {
        return AppState.stopFlag;
    },

    /* ---------------- 分身 / 主应用 ---------------- */

    detectClone() {
        if (!CONFIG.clone.enabled) return false;
        let pkg = CONFIG.xianyuPackage;
        try {
            if (app.isDualInstalled(pkg)) return true;
        } catch (e) {}
        // 无 root 环境，不使用 shell/pm 命令；仅靠官方 isDualInstalled 判断
        return false;
    },

    /**
     * 在 chooser 中动态定位并点击"闲鱼"主应用（非分身）。
     * 单一思路：按控件实时 bounds 取 center 点击，坐标随控件位置/分辨率自动变化，不写死。
     * 优先级：
     *   1) text("闲鱼") 精确匹配主应用标签（不会命中"闲鱼(分身)"），取其实时 center；
     *   2) resolver_item_icon 图标取第一个（主应用在左、分身在右），取其实时 center。
     * @returns {boolean} 是否成功点击
     */
    clickMainAppInChooser() {
        // 方案1：文本精确匹配主应用名，取实时 center
        try {
            let label = text(CONFIG.xianyuName).findOnce(1500);
            if (label) {
                let b = label.bounds();
                if (b && b.width() > 0) {
                    let x = Math.round(b.centerX()), y = Math.round(b.centerY());
                    click(x, y);
                    this.log("chooser 动态定位点击主应用「" + CONFIG.xianyuName + "」center(" + x + "," + y + ")");
                    return true;
                }
            }
        } catch (e) {}
        // 方案2：按图标 id 取第一个（主应用在左，分身在右），取实时 center
        try {
            let icons = id(CONFIG.mainAppSwitch.iconId).find();
            if (icons && icons.length > 0) {
                let b = icons[0].bounds();
                if (b && b.width() > 0) {
                    let x = Math.round(b.centerX()), y = Math.round(b.centerY());
                    click(x, y);
                    this.log("chooser 动态定位点击主应用图标 center(" + x + "," + y + ")");
                    return true;
                }
            }
        } catch (e) {}
        this.log("chooser 未定位到主应用控件，本次不点击");
        return false;
    },

    /**
     * 【v10 新增】显式按包名启动闲鱼主程序，兼容桌面「闲鱼 / 闲鱼(分身)」双图标。
     * 原实现只调用一次 app.launch(pkg)，在分身机型上可能被 chooser 拦截或静默失败，
     * 日志表现为「启动闲鱼App... → 闲鱼启动超时 → 无法打开闲鱼App」。
     * 本方法只负责启动与验证，不碰「记住我的选择」复选框。
     * @returns {boolean} 是否确认已进入闲鱼
     */
    launchMainApp() {
        let pkg = CONFIG.xianyuPackage;
        let launched = false;
        // 方案1：AutoJs6 显式包名启动（不经过应用名匹配，避免命中分身）
        try {
            if (typeof app.launchPackage === "function") {
                launched = !!app.launchPackage(pkg);
                this.log("app.launchPackage(" + pkg + ") => " + launched);
            }
        } catch (e) { this.log("app.launchPackage 异常: " + e); }
        // 方案2：app.launch 传包名（原方式，作为兜底）
        if (!launched) {
            try {
                app.launch(pkg);
                launched = true;
                this.log("app.launch(" + pkg + ") 已调用");
            } catch (e) { this.log("app.launch 异常: " + e); }
        }
        // 方案3：shizuku/shell monkey 兜底（前两种都失败时才用）
        if (!launched) {
            try {
                let cmd = "monkey -p " + pkg + " -c android.intent.category.LAUNCHER 1";
                let r = (typeof shizuku === "function") ? shizuku(cmd) : shell(cmd, true);
                launched = !!(r && (r.code === 0 || r.result));
                this.log("monkey 启动 => " + launched);
            } catch (e) { this.log("monkey 启动异常: " + e); }
        }
        this.sleep(1200, 800);
        // 若出现主程序/分身选择框，只按实时 center 点主应用，复选框绝不触碰
        let inChooser = false;
        try {
            let act = (this.currentActivityName() || "").toLowerCase();
            let vt = this._visibleText();
            inChooser = act.indexOf("chooser") >= 0 || act.indexOf("resolver") >= 0
                     || vt.indexOf("分身") >= 0 || vt.indexOf("记住我的选择") >= 0;
        } catch (e) {}
        if (inChooser) {
            this.log("启动后出现主程序/分身选择框，点击「" + CONFIG.xianyuName + "」主应用");
            this.clickMainAppInChooser();
            this.sleep(1200, 800);
        }
        let pkgNow = this.foregroundPackage();
        this.log("启动后前台包名: " + (pkgNow || "未知"));
        return this.isXianyuByPackage() || this.isInXianyu() || this.findBottomMe() != null;
    },

    switchToMainApp() {
        let clone = this.detectClone();
        this.log(clone ? "检测到闲鱼应用分身，优先切换主应用" : "未检测到闲鱼分身，使用主应用");

        // 先回到桌面清场，把 AutoJs6 执行窗口收到后台，避免全屏遮挡闲鱼
        try { home(); } catch (e) {}
        this.sleep(400, 700);
        this.log("已回到桌面，AutoJs6 窗口已最小化到后台");

        // 【v10】显式包名启动 + 多通道兜底 + 启动后验证
        if (!this.launchMainApp()) {
            this.log("首次启动未确认进入闲鱼，重试一次包名启动");
            this.sleep(1000, 500);
            this.launchMainApp();
        }
        this.sleep(800, 700);

        // 先处理系统/分身选择弹窗（绝不能让 handlePopups 先点掉弹窗的「取消」）
        // 判断是否在选择弹窗：activity 含 chooser/resolver，或屏幕出现「分身」「记住我的选择」
        let inChooser = false;
        try {
            let act = (this.currentActivityName() || "").toLowerCase();
            let vt = this._visibleText();
            inChooser = act.indexOf("chooser") >= 0
                    || act.indexOf("resolver") >= 0
                    || vt.indexOf("分身") >= 0
                    || vt.indexOf("记住我的选择") >= 0;
        } catch (e) {}

        if (inChooser) {
            // 只按控件实时 center 点击主应用；「记住我的选择」复选框绝不触碰
            // （一旦勾选，系统会持久化本次选择，下次不再弹选择框，就无法再选主应用/分身）
            this.clickMainAppInChooser();
            this.handlePopups();
        } else {
            this.handlePopups();
        }

        // 兜底：若仍在选择弹窗（首次定位失败），用控件动态定位重试一次
        try {
            let act = (this.currentActivityName() || "").toLowerCase();
            if (act.indexOf("chooser") >= 0 || act.indexOf("resolver") >= 0) {
                this.log("仍在选择弹窗，重试动态定位主应用");
                this.clickMainAppInChooser();
                this.sleep(1200, 1800);
                this.handlePopups();
            }
        } catch (e) {}

        this.log("已切换到闲鱼主应用");
        return true;
    },

    /* ---------------- 闲鱼币中心判断与进入 ---------------- */

    /**
     * 判断是否在闲鱼币中心（币中心与任务列表同属 WebHybridActivity）。
     *
     * 【长时间无响应的根因（实测）】
     *   原快路径只认 activity 含 "webview"，而实测币中心 activity 为
     *   com.taobao.fleamarket.coincenter.WebHybridActivity（含 "webhybrid" 不含 "webview"），
     *   于是每次判定都落到关键词兜底：findByText/findByDesc × 4 关键词 × 8 轮轮询。
     *   闲鱼/币中心是无障碍节点上千的重页面，单次节点树查询需数百毫秒，
     *   8 轮共 64 次查询实测耗时 44 秒（日志 03:15:20 -> 03:16:04），表现为"卡住无响应"。
     *
     * 【修复】
     *   1) 快路径补上 "webhybrid"，命中 activity 即毫秒级返回；
     *   2) 慢路径改为一次性可见文本快照（_visibleText 只遍历一次节点树），
     *      替代逐关键词的 findByText/findByDesc 反复查询；
     *   3) fastOnly=true 时只走快路径，供轮询使用，慢路径仅在最后兜底一次。
     */
    isCoinCenter(fastOnly) {
        // 快路径：activity 判断（与无障碍节点树无关，毫秒级）
        try {
            let act = (this.currentActivityName() || "").toLowerCase();
            // 币中心 = WebHybridActivity；任务列表同属该 activity，一并视为币中心域
            if (act.indexOf("webhybrid") >= 0 || act.indexOf("webview") >= 0) return true;
        } catch (e) {}
        if (fastOnly) return false;
        // 慢路径：一次可见文本快照，避免逐关键词反复遍历无障碍树
        let vt = this._visibleText();
        if (vt) {
            // 个人页特征优先排除：实测签到后回到个人页（有「我发布的」），
            // 若不排除就会把个人页误判成币中心，导致入口坐标点到个人页上。
            if (vt.indexOf("我发布的") >= 0 || vt.indexOf("我的交易") >= 0) return false;
            for (let kw of CONFIG.coinCenter.centerKeywords) {
                if (vt.indexOf(kw) >= 0) return true;
            }
        }
        return false;
    },

    /** 判断当前是否在闲鱼游戏页（游戏页也有「去完成」，需与任务列表区分） */
    isGamePage() {
        // 一次可见文本快照即可覆盖全部关键词，避免逐关键词 findByText/findByDesc 反复遍历
        let vt = this._visibleText();
        if (!vt) return false;
        for (let kw of CONFIG.gameKeywords) {
            if (vt.indexOf(kw) >= 0) return true;
        }
        return false;
    },

    /** 任务列表里任务完成后的领奖按钮也算「仍在任务列表」 */
    hasTaskListClaim() {
        let vt = this._visibleText();
        if (!vt) return false;
        for (let kw of CONFIG.taskListClaimKeywords) {
            if (vt.indexOf(kw) >= 0) return true;
        }
        return false;
    },

    /** 判断是否在真正的任务列表：不在游戏页，且命中「去完成」或「领取奖励」 */
    isTaskList() {
        if (this.isGamePage()) return false;
        try { if (this.detectGoDo().length > 0) return true; } catch (e) {}
        if (this.find("去完成", 600)) return true;
        if (this.hasTaskListClaim()) return true;
        return false;
    },

    /** 点击币中心入口后等待任务列表：每轮都记录检测依据，最长 timeout 毫秒 */
    waitTaskList(timeout) {
        timeout = timeout || 12000;
        let t0 = Date.now();
        let tick = 0;
        while (Date.now() - t0 < timeout) {
            if (this.shouldStop()) return false;
            let red = 0;
            try { red = this.detectGoDo().length; } catch (e) {}
            let textHit = this.hasTaskListClaim() || !!this.find("去完成", 250);
            if (red > 0 || textHit) {
                this.log("任务列表检测命中: 红色按钮=" + red + "，文案命中=" + textHit);
                return true;
            }
            if (tick++ % 4 === 0) {
                this.log("等待任务列表: 红色按钮=" + red + "，文案未命中，继续等待");
            }
            this.sleep(900, 500);
            this.handlePopups();
        }
        this.log("等待任务列表超时(" + timeout + "ms)");
        return false;
    },

    /**
     * 进入闲鱼币中心：首页 -> 我的 -> 上滑 -> 闲鱼币
     *
     * 【长时间无响应的根因（实测日志 03:14:54 -> 03:16:04）】
     *   1) 「我的」定位错误：findByText("我的") 内部优先 textContains 模糊匹配，
     *      在闲鱼首页命中的是页面上任意含「我的」的文案（我的发布/我的收藏等），
     *      点它毫无反应 → 没进个人页 → 上滑与找「闲鱼币」全部落空。
     *   2) 「闲鱼币」边界误判：未上滑时它只在屏幕底部露出 6px
     *      （bounds=[61,2370][199,2376]），原 isNodeVisible 只判断 height>0，
     *      判定为"可见"并点击屏幕边缘 → 点不动。
     *   3) 币中心判定太慢：isCoinCenter() 的关键词兜底在重页面上单次查询需数百毫秒，
     *      8 轮共 64 次查询实测空等 44 秒，表现为"长时间无任何响应"。
     *
     * 【修复】（所有坐标常量保持原值不变，控件位置与尺寸不受影响）
     *   a) 是否在闲鱼内改用 activity/包名判断，避免把系统选择框误判成闲鱼；
     *   b) 「我的」改为精确文本 + 限定屏幕底部区域，定位不到才用坐标兜底；
     *   c) 「闲鱼币」必须完整显示在屏内（高度≥20px 且不被边缘裁切）才按 center 点击；
     *   d) 币中心判定走 activity 快路径，轮询只跑快路径，慢路径仅最后兜底一次；
     *   e) 整体最多 2 轮（个人页->上滑->入口），单轮失败即重试，不再长时间空等。
     */
    gotoCoinCenter() {
        this.log("尝试进入闲鱼币中心");

        // 用户开着 AutoJs 控件分析对话框时，所有导航坐标都会被它拦截。
        if (!this.closeControlInspector()) return false;

        // 若已在币中心，直接返回
        if (this.isCoinCenter()) {
            this.log("已在闲鱼币中心");
            return true;
        }

        // 【强制回首页】闲鱼常驻后台，重新启动后仍停在上次页面（实测停在详情页）。
        //   此时点底部「我的」坐标会落到商品卡片上、跳进详情页，导致后续全部落空。
        //   判断依据用「底部导航控件是否存在」——实测 currentActivityName() 在 AutoJS
        //   上下文里取不到 activity（返回空），靠 activity 名判断会误判并 back 到后台。
        //   底部「我的」存在 = 已在首页；不存在则 back 逐级回退，最多 6 次。
        for (let i = 0; i < 6; i++) {
            if (this.shouldStop()) return false;
            if (this.findBottomMe()) break;          // 已在闲鱼首页，无需回退
            if (this.isCoinCenter(true)) break;      // 已在币中心/任务列表
            this.log("底部导航未出现，back 返回首页（第 " + (i + 1) + " 次）");
            back();
            this.sleep(500, 300);
        }
        this.handlePopups();

        // 【修复】用 activity/包名判断是否在闲鱼内，不再用文本判断
        //   原实现 findByText("我的")/("闲鱼") 会命中系统选择框里的「闲鱼」文本，
        //   把"还停在分身选择框"误判成"已在闲鱼内"，随后所有点击都落在选择框上 → 卡死无响应。
        // 「在闲鱼内」判断：activity 名 + 底部导航控件双保险。
        //   实测 AutoJS 里 currentActivityName() 有时取不到值，单靠它会误判为不在闲鱼，
        //   进而 app.launch + waitForHomeReady 超时（回归源头）。底部导航存在即在闲鱼首页。
        let inXianyu = this.isInXianyu() || this.findBottomMe() != null;
        if (!inXianyu) {
            this.log("未在闲鱼内，启动闲鱼");
            try { app.launch(CONFIG.xianyuPackage); } catch (e) {}
            if (!this.waitForVisible("我的", 5000)) {
                this.log("首页加载超时（未出现底部导航）");
                return false;
            }
            this.handlePopups();
        }

        // 最多 2 轮：个人页 -> 上滑 ->「闲鱼币」入口
        for (let round = 1; round <= 2; round++) {
            // 底部「我的」：能按控件命中就用实时 center；命中不了直接用已实测的坐标穿透点击。
            //   不再因为 findBottomMe() 失败就去 app.launch + 等 6 秒——
            //   那套「重新拉起闲鱼」正是回归源头（实测卡在 waitForHomeReady 超时）。
            let me = this.findBottomMe();
            if (me) {
                let mb = me.bounds();
                let mx = Math.round(mb.centerX()), my = Math.round(mb.centerY());
                this.log("点击底部「我的」center(" + mx + "," + my + ")");
                // 底部「我的」是 TextView（实测 clickable="false"，bounds=[920,2330][988,2376]），
                // UiObject.click() 对不可点击的 TextView 无效 —— 必须按控件实时 center 坐标点击。
                click(mx, my);
            } else {
                let p = CONFIG.nav.homeMePoint;
                this.log("未定位到底部「我的」控件，穿透点击坐标 (" + p.x + "," + p.y + ")");
                if (!this.safeCoordClick(p.x, p.y, 1500)) {
                    this.log("点击「我的」被拦截，中止进入币中心");
                    return false;
                }
            }
            // 硬校验：必须确认在闲鱼个人页上下文，绝不在首页信息流上滑动。
            let state = this.waitPersonalPageRobust(8000);
            if (state === "homeFeed" || (state === "unknown" && !this.findBottomMe())) {
                this.log("点击底部「我的」后页面=" + this.pageTag() + "，不是个人页；back 回首页重试一次");
                back();
                this.sleep(700, 400);
                let p = CONFIG.nav.homeMePoint;
                if (!this.safeCoordClick(p.x, p.y, 1200)) return false;
                state = this.waitPersonalPageRobust(6000);
            }
            this.handlePopups();
            if (state === "personal" || this.isOnPersonalPage()) {
                this.log("已进入个人页，页面上下文=" + this.pageTag());
            } else if (this.isPersonalContext()) {
                this.log("个人页文案暂未读到，但仍在闲鱼且底部导航存在；按加载中继续一次固定查找");
            } else {
                this.log("重试后页面=" + this.pageTag() + "，仍不是个人页；停止进入币中心，不做任何滑动");
                return false;
            }

            // 三个控件任一可见就停止滑动并点击；都不可见才按页面位置选择方向。
            let self = this;
            let foundEntry = false;
            let maxUp = CONFIG.nav.maxUpScrolls;   // 上滑硬上限 4
            let maxDown = 4;                       // 下滑硬上限 4，避免无限下滑
            let upCount = 0, downCount = 0;

            let tryEntry = function () {
                if (!self.isPersonalContext()) {
                    self.log("滑动前页面=" + self.pageTag() + "，不是个人页上下文，停止滑动");
                    return false;
                }
                let method = self.clickCoinEntryByControl();
                if (!method) {
                    let target = self.findCoinEntryByDump();
                    if (!target) return false;
                    self.log("dump 识别到入口 (" + target.x + "," + target.y + ")，穿透点击");
                    if (!self.safeCoordClick(target.x, target.y, 1000)) return false;
                    method = "dump坐标";
                    self.sleep(1000, 600);
                }
                foundEntry = true;
                self.log("入口点击方式: " + method);
                self.handlePopups();
                if (self.isCoinCenter(true) || self.isCoinCenter()) {
                    self.log("已进入闲鱼币中心");
                    return true;
                }
                return false;
            };

            if (tryEntry()) return true;

            for (let step = 1; step <= (maxUp + maxDown); step++) {
                if (self.shouldStop()) return false;
                if (!self.isPersonalContext()) {
                    self.log("滑动中页面=" + self.pageTag() + "，已离开个人页上下文，立即停止滑动");
                    return false;
                }
                if (tryEntry()) return true;

                let vt = self._visibleTextOnScreen();
                let topMarkers = vt.indexOf("帮助与客服") >= 0 || vt.indexOf("设置") >= 0;
                let anchors = self.visiblePersonalTopAnchors();
                let direction = "";
                if ((anchors.length > 0 || topMarkers) && upCount < maxUp) {
                    direction = "up";
                } else if (downCount < maxDown) {
                    direction = "down";
                } else if (upCount < maxUp) {
                    direction = "up";
                } else {
                    self.log("上滑/下滑次数均已用尽，停止继续滑动");
                    break;
                }

                if (direction === "up") {
                    upCount++;
                    self.log("滑动前检测：顶部特征可见，目标在下方，向上动态滑动 " + upCount + "/" + maxUp);
                    self.dynamicUpSwipe();
                } else {
                    downCount++;
                    self.log("滑动前检测：目标在上方，向下动态滑动 " + downCount + "/" + maxDown);
                    self.dynamicDownSwipe();
                }
                self.scrollWait();
                self.handlePopups();
                if (tryEntry()) return true;
                self.log("滑动后检测：页面=" + self.pageTag() + "，三控件仍未命中");
            }

            if (!foundEntry) {
                if (this.isPersonalContext()) {
                    let pts = [
                        CONFIG.nav.meCoinCardPoint,
                        CONFIG.nav.meCoinPoint,
                        CONFIG.nav.meCoinAltPoint
                    ];
                    for (let pt of pts) {
                        this.log("三控件未命中，按最新实测中心坐标兜底 (" + pt.x + "," + pt.y + ")");
                        if (!this.safeCoordClick(pt.x, pt.y, 900)) continue;
                        this.sleep(1000, 600);
                        this.handlePopups();
                        if (this.isCoinCenter(true) || this.isCoinCenter()) {
                            this.log("已进入闲鱼币中心（坐标兜底）");
                            return true;
                        }
                    }
                }
                this.log("个人页内滑动及坐标兜底均未进入闲鱼币中心，停止继续滑动");
                return false;
            }
            this.log("第 " + round + " 轮未进入币中心");
        }
        this.log("未检测到币中心特征，进入失败，不做后续坐标点击");
        return false;
    },

    /**
     * 借鉴“闲鱼4点js/旧版可用脚本”的简短导航：
     * 首页 -> 点“我的” -> 固定一次上滑 -> 点三个已知闲鱼币入口控件 -> 等币中心特征。
     * 这里不再做复杂的页面状态机，避免把已能点中的入口滑丢。
     */
    gotoCoinCenterSimple() {
        this.log("尝试进入闲鱼币中心(simple)");
        if (!this.closeControlInspector()) return false;
        if (this.isCoinCenter()) {
            this.log("已在闲鱼币中心");
            return true;
        }

        // 回到闲鱼首页：底部导航存在即可，最多 back 6 次
        for (let i = 0; i < 6; i++) {
            if (this.shouldStop()) return false;
            if (this.findBottomMe()) break;
            this.log("底部导航未出现，back 返回首页（第 " + (i + 1) + " 次）");
            back();
            this.sleep(500, 300);
        }

        // 点底部“我的”：控件命中取实时 center，否则固定坐标
        let me = this.findBottomMe();
        if (me) {
            let b = me.bounds();
            let x = Math.round(b.centerX()), y = Math.round(b.centerY());
            this.log("点击底部「我的」center(" + x + "," + y + ")");
            click(x, y);
        } else {
            let p = CONFIG.nav.homeMePoint;
            this.log("穿透点击底部「我的」坐标 (" + p.x + "," + p.y + ")");
            if (!this.safeCoordClick(p.x, p.y, 1200)) return false;
        }
        this.sleep(900, 400);
        this.handlePopups();

        let tryCoinPoints = function (self, label) {
            let method = self.clickCoinEntryByControl();
            if (method) {
                self.log(label + "：入口点击方式 " + method);
                return true;
            }
            let target = self.findCoinEntryByDump();
            if (target) {
                self.log(label + "：dump 识别入口 (" + target.x + "," + target.y + ")");
                if (self.safeCoordClick(target.x, target.y, 900)) return true;
            }
            let pts = [
                CONFIG.nav.meCoinPoint,
                CONFIG.nav.meCoinAltPoint,
                CONFIG.nav.meCoinCardPoint
            ];
            for (let pt of pts) {
                self.log(label + "：按实测入口坐标 (" + pt.x + "," + pt.y + ")");
                if (self.safeCoordClick(pt.x, pt.y, 900)) return true;
            }
            return false;
        };

        let waitCoinCenter = function (self, ms) {
            let t0 = Date.now();
            while (Date.now() - t0 < ms) {
                if (self.shouldStop()) return false;
                if (self.isCoinCenter()) {
                    self.log("已进入闲鱼币中心");
                    return true;
                }
                self.sleep(400, 300);
            }
            return false;
        };

        // 第一次：一次上滑后点入口
        let sf = CONFIG.nav.meSwipeFrom, st = CONFIG.nav.meSwipeTo;
        this.log("个人页上滑一次露出闲鱼币");
        this.swipeUp(sf.x, sf.y, st.x, st.y);
        this.sleep(800, 400);
        this.handlePopups();
        if (tryCoinPoints(this, "第一次入口尝试") && waitCoinCenter(this, 6000)) return true;

        // 第二次：再上滑一次，按同样入口点一遍，然后明确失败
        this.log("第一次未进入，再上滑一次重试入口");
        this.swipeUp(sf.x, sf.y, st.x, st.y);
        this.sleep(800, 400);
        this.handlePopups();
        if (tryCoinPoints(this, "第二次入口尝试") && waitCoinCenter(this, 6000)) return true;

        this.log("simple 导航仍未检测到币中心特征，停止，不做后续坐标点击");
        return false;
    },

    /** 等待指定文本控件出现并可见，返回是否成功（轮询，短周期） */
    waitForVisible(keyword, timeout) {
        timeout = timeout || 4000;
        let t0 = Date.now();
        while (Date.now() - t0 < timeout) {
            if (this.shouldStop()) return false;
            let el = this.findByText(keyword, 400);
            if (el && this.isNodeVisible(el)) return true;
            this.sleep(250, 150);
        }
        return false;
    },

    /** 等待个人页加载完成：出现「我发布的」「我的交易」等个人页特征即认为就绪 */
    waitForPersonalPage(timeout) {
        timeout = timeout || 4000;
        let keys = ["我发布的", "我的交易", "宝贝曝光数", "闲鱼币"];
        let t0 = Date.now();
        while (Date.now() - t0 < timeout) {
            if (this.shouldStop()) return false;
            for (let k of keys) {
                let el = this.findByText(k, 250);
                if (el && this.isNodeVisible(el)) {
                    this.log("个人页已加载（特征：" + k + "）");
                    return true;
                }
            }
            this.sleep(250, 150);
        }
        this.log("个人页加载等待超时，继续尝试");
        return false;
    },

    /**
     * 判断控件是否真正可见。
     * minW/minH：最小宽高(px)，用于排除「仅在屏幕边缘露出几像素」的元素。
     *   实测未上滑时「闲鱼币」bounds=[61,2370][199,2376]，仅 6px 在屏内；
     *   原实现只判断 width/height>0，会把它当成可见并点击屏幕边缘 → 无响应。
     */
    isNodeVisible(node, minW, minH) {
        try {
            let b = node.bounds();
            if (!b) return false;
            let w = b.width(), h = b.height();
            if (w <= 0 || h <= 0) return false;
            if (minW && w < minW) return false;
            if (minH && h < minH) return false;
            return true;
        } catch (e) { return false; }
    },

    /** 判断控件是否完整显示在屏幕内（未被边缘裁切），用于判断能否点击 */
    isFullyVisible(node, minH) {
        try {
            let b = node.bounds();
            if (!b) return false;
            let h = b.height();
            if (h <= 0 || (minH && h < minH)) return false;
            let dh = 0;
            try { dh = device.height; } catch (e) {}
            if (dh && (b.top() < 0 || b.bottom() > dh)) return false;
            return true;
        } catch (e) { return false; }
    },

    /** 按用户提供的控件签名匹配一个控件（文案/类名/clickable/左侧位置/尺寸） */
    matchCoinSignature(el, sig) {
        try {
            if (sig.text) {
                let t = (el.text() || "").trim();
                if (!t || t.indexOf(sig.text) < 0) return false;
            }
            if (sig.cls) {
                let cls = String(el.className() || "");
                if (cls.indexOf(sig.cls) < 0) return false;
            }
            if (sig.clickable !== undefined && !!el.clickable() !== !!sig.clickable) return false;

            let b = el.bounds();
            if (!b || b.width() <= 0 || b.height() <= 0) return false;
            let screenH = 0;
            try { screenH = device.height; } catch (e) {}
            if (!screenH) screenH = 2376;
            if (b.bottom() < 0 || b.top() > screenH) return false;

            let x1 = sig.bounds[0], y1 = sig.bounds[1], x2 = sig.bounds[2], y2 = sig.bounds[3];
            let sigW = x2 - x1, sigH = y2 - y1;
            if (Math.abs(b.left() - x1) > 80) return false;
            if (sig.key === "coinCard") {
                if (b.width() < sigW * 0.7 || b.height() < sigH * 0.5) return false;
            } else {
                if (Math.abs(b.width() - sigW) > 80 || b.height() < 20) return false;
            }
            return true;
        } catch (e) {
            return false;
        }
    },

    /**
     * 滚动检测核心：用用户提供的三个控件签名同时识别入口。
     * 命中任意一个即认为已进入可点击入口区域；优先返回可点击父卡片。
     */
    detectKnownCoinControls() {
        let hits = [];
        try {
            let all = selector().find();
            if (!all || !all.length) return hits;
            for (let el of all) {
                for (let sig of CONFIG.nav.coinControlSignatures) {
                    if (!this.matchCoinSignature(el, sig)) continue;
                    let b = el.bounds();
                    hits.push({
                        key: sig.key,
                        sig: sig,
                        el: el,
                        x: Math.round(b.centerX()),
                        y: Math.round(b.centerY()),
                        clickable: !!el.clickable()
                    });
                }
            }
        } catch (e) {}
        let order = { coinCard: 0, promoText: 1, coinText: 2 };
        hits.sort((a, b) => (order[a.key] - order[b.key]));
        this.log("三控件检测: " + (hits.length ? hits.map(h => h.key + "(" + h.x + "," + h.y + ")").join("、") : "无命中"));
        return hits;
    },

    /** 用 uiautomator dump 按三份控件签名找真实坐标 */
    findCoinEntryByDump() {
        let path = "/sdcard/Download/xianyu_coin_ui.xml";
        try {
            shell("uiautomator dump " + path, true);
            let s = files.read(path);
            let nodes = s.match(/<node[^>]*>/g) || [];
            let screenH = 0;
            try { screenH = device.height; } catch (e) {}
            if (!screenH) screenH = 2376;
            let hits = [];
            for (let node of nodes) {
                let tm = node.match(/text="([^"]*)"/);
                let cm = node.match(/class="([^"]*)"/);
                let km = node.match(/clickable="(true|false)"/);
                let bm = node.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
                if (!bm) continue;
                let t = tm ? tm[1] : "";
                let cls = cm ? cm[1] : "";
                let clickable = !!(km && km[1] === "true");
                let x1 = parseInt(bm[1]), y1 = parseInt(bm[2]), x2 = parseInt(bm[3]), y2 = parseInt(bm[4]);
                if (y2 < 0 || y1 > screenH) continue;
                for (let sig of CONFIG.nav.coinControlSignatures) {
                    if (sig.text && t.indexOf(sig.text) < 0) continue;
                    if (sig.cls && cls.indexOf(sig.cls) < 0) continue;
                    if (sig.clickable !== undefined && clickable !== !!sig.clickable) continue;
                    let w = x2 - x1, h = y2 - y1;
                    let sw = sig.bounds[2] - sig.bounds[0], sh = sig.bounds[3] - sig.bounds[1];
                    if (Math.abs(x1 - sig.bounds[0]) > 80) continue;
                    if (sig.key === "coinCard") {
                        if (w < sw * 0.7 || h < sh * 0.5) continue;
                    } else {
                        if (Math.abs(w - sw) > 80 || h < 20) continue;
                    }
                    hits.push({ x: Math.round((x1 + x2) / 2), y: Math.round((y1 + y2) / 2), key: sig.key });
                }
            }
            let order = { coinCard: 0, promoText: 1, coinText: 2 };
            hits.sort((a, b) => order[a.key] - order[b.key]);
            if (hits.length) return hits[0];
        } catch (e) {}
        return null;
    },

    /** 用 AutoJS 控件树 + 三份控件签名定位入口 */
    findCoinEntryElement() {
        let hits = this.detectKnownCoinControls();
        if (!hits.length) return null;
        let h = hits[0];
        return {
            el: h.el,
            kw: h.key,
            key: h.key,
            x: h.x,
            y: h.y,
            clickable: h.clickable
        };
    },

    /** 综合定位入口：AutoJS 控件优先，dump 兜底 */
    findCoinEntryTarget() {
        let hit = this.findCoinEntryElement();
        if (hit) return { x: hit.x, y: hit.y, src: "控件:" + hit.kw };
        let p = this.findCoinEntryByDump();
        if (p) return { x: p.x, y: p.y, src: "dump" };
        return null;
    },

    /**
     * 点击闲鱼币入口：
     * 1) 控件自身 clickable -> click
     * 2) 自身不可点 -> 逐级找父控件（最多3级）clickable -> click
     * 3) 仍不行 -> 取控件中心坐标穿透点击
     */
    clickCoinEntryByControl() {
        let hit = this.findCoinEntryElement();
        if (!hit) return null;
        let el = hit.el;
        this.log("识别到入口「" + hit.kw + "」(" + hit.x + "," + hit.y + ") clickable=" + el.clickable());

        try {
            if (el.clickable()) {
                el.click();
                this.sleep(700, 400);
                if (this.isCoinCenter(true) || this.isCoinCenter()) return "自身click";
            }
        } catch (e) {}

        try {
            let p = el.parent();
            for (let level = 1; p && level <= 3; level++) {
                if (p.clickable()) {
                    let pb = p.bounds();
                    let px = pb ? Math.round(pb.centerX()) : -1;
                    let py = pb ? Math.round(pb.centerY()) : -1;
                    this.log("第 " + level + " 级父控件可点击 (" + px + "," + py + ")，点击父控件");
                    p.click();
                    this.sleep(700, 400);
                    if (this.isCoinCenter(true) || this.isCoinCenter()) return "父控件click";
                    if (px >= 0 && py >= 0) {
                        this.log("父控件 click 未进入，穿透点击父控件中心 (" + px + "," + py + ")");
                        if (this.safeCoordClick(px, py, 700)) {
                            this.sleep(700, 400);
                            if (this.isCoinCenter(true) || this.isCoinCenter()) return "父控件坐标";
                        }
                    }
                }
                p = p.parent();
            }
        } catch (e) {}

        this.log("控件及父控件均未生效，穿透点击 (" + hit.x + "," + hit.y + ")");
        if (!this.safeCoordClick(hit.x, hit.y, 900)) return null;
        this.sleep(700, 400);
        if (this.isCoinCenter(true) || this.isCoinCenter()) return "坐标穿透";
        return "坐标穿透已点";
    },

    /**
     * 找"精确文本 + 完整可见"的控件。
     * 【为什么不能用 findByText】findByText 内部优先 textContains 模糊匹配，
     *   「闲鱼币」会命中屏幕上其它不可见的同名节点（标题栏/仅露出几像素的入口），
     *   导致随后的可见性校验失败 → 误走兜底坐标 → 点不到 → 看起来没反应。
     *   这里改为精确文本匹配后逐个校验完整可见（高度≥minH 且未被屏幕边缘裁切），
     *   取第一个真正可点的控件。
     */
    findVisibleText(keyword, timeout, minH) {
        timeout = timeout || 1500;
        let t0 = Date.now();
        while (Date.now() - t0 < timeout) {
            let els = null;
            try { els = text(keyword).find(); } catch (e) {}
            if (els && els.length) {
                for (let el of els) {
                    if (this.isFullyVisible(el, minH || 20)) return el;
                }
            }
            this.sleep(250, 150);
        }
        return null;
    },

    /**
     * 定位底部导航栏的「我的」：必须是精确文本且位于屏幕底部导航区。
     * 【问题】原实现用 findByText("我的")，而 findByText 内部优先 textContains 模糊匹配，
     *   在闲鱼首页会命中页面上任意含「我的」的文案（如「我的发布」「我的收藏」），
     *   点那个控件毫无反应 → 后续上滑与找「闲鱼币」全部落空 → "进入主程序后长时间无响应"。
     * 【修复】精确文本匹配 + 限定屏幕底部区域；命中不了才用坐标兜底（坐标不变）。
     */
    findBottomMe() {
        let h = 0;
        try { h = device.height; } catch (e) {}
        if (!h) h = 2376;
        let minY = Math.floor(h * 0.85);
        try {
            let els = text("我的").find();
            for (let el of els) {
                let b = el.bounds();
                if (b && b.height() > 0 && b.centerY() >= minY) return el;
            }
        } catch (e) {}
        return null;
    },

    /**
     * 等待闲鱼首页就绪：activity 切到闲鱼主界面，或底部「我的」控件出现。
     * 用 activity 快判优先，避免在重页面上反复做文本查询。
     */
    waitForHomeReady(timeout) {
        timeout = timeout || 6000;
        let t0 = Date.now();
        while (Date.now() - t0 < timeout) {
            if (this.shouldStop()) return false;
            try {
                let act = (this.currentActivityName() || "").toLowerCase();
                if (act.indexOf("fleamarket") >= 0 || act.indexOf("idlefish") >= 0) return true;
            } catch (e) {}
            if (this.findBottomMe()) return true;
            this.sleep(300, 200);
        }
        return false;
    },
};

/* ============================================================
 * 【XianyuCoinTask】任务层
 * ============================================================ */
const XianyuCoinTask = {

    openApp() {
        KolaCore.log("切换到闲鱼主应用");
        KolaCore.switchToMainApp();
        KolaCore._keepAliveTick();
        KolaCore.handlePopups();
        KolaCore.sleep(1500, 2500);
        KolaCore.handlePopups();
    },

    /** 进入任务列表：先到闲鱼币中心，再点「前进获得闲鱼币 / 赚更多」 */
    enterTaskList() {
        KolaCore.log("尝试进入任务列表");
        KolaCore.sleep(900, 1300);

        // 已在任务列表（排除闲鱼游戏页：游戏页也有「去完成」）
        if (KolaCore.isTaskList()) {
            KolaCore.log("已在任务列表界面");
            return true;
        }

        // 误入闲鱼游戏页：先返回币中心，再走正确入口
        if (KolaCore.isGamePage()) {
            KolaCore.log("检测到在闲鱼游戏页，返回币中心");
            KolaCore.back();
            KolaCore.sleep(900, 1300);
            KolaCore.handlePopups();
        }

        // 进入闲鱼币中心
        if (!KolaCore.isCoinCenter()) {
            if (!KolaCore.gotoCoinCenterSimple()) {
                KolaCore.log("进入闲鱼币中心失败");
                return false;
            }
        } else {
            KolaCore.log("已在闲鱼币中心");
        }

        // 币中心首页签到领取（进入任务列表前）
        this.doSign();

        // 签到可能把页面跳走（实测签到后回到个人页），此时入口坐标就落在错误页面上。
        // 点入口前先检测是否还在币中心，不在就重新进入一次（不反复循环）。
        if (!KolaCore.isCoinCenter()) {
            KolaCore.log("签到后已离开币中心，重新进入后再找入口");
            if (!KolaCore.gotoCoinCenterSimple()) {
                KolaCore.log("签到后重新进入币中心失败");
                return false;
            }
        }

        // 点击币中心入口
        for (let entry of CONFIG.coinCenter.entries) {
            if (KolaCore.shouldStop()) break;
            // 点入口前必须确认在闲鱼，否则跳过（避免坐标落到别的App）
            if (!KolaCore.isXianyuByPackage()) {
                KolaCore.log("点入口前包名非闲鱼(" + (KolaCore.foregroundPackage() || "未知") + ")，跳过入口: " + entry.name);
                continue;
            }
            KolaCore.log("点击币中心入口: " + entry.name + " (" + entry.x + "," + entry.y + ")");
            if (!KolaCore.safeCoordClick(entry.x, entry.y, 1500)) continue;
            // 点完入口先等 12 秒加载 WebView，再用红色按钮/文案持续检测任务列表。
            // 命中「去完成 / 领取奖励」才算成功；检测失败不 back，避免把任务列表按回币中心。
            KolaCore.sleep(12000, 0);
            KolaCore.handlePopups();
            if (KolaCore.waitTaskList(12000)) {
                KolaCore.log("已进入任务列表");
                return true;
            }

            // 关键保护：币中心和任务列表同属 WebHybridActivity，isCoinCenter() 会把任务列表也算进去。
            // 只要还在币中心域，就说明入口没加载出任务列表；此时 back 会退到个人页，禁止 back。
            if (KolaCore.isCoinCenter()) {
                KolaCore.log("入口后仍在币中心域，不执行 back，避免退回个人页；尝试下一个入口");
                continue;
            }

            // 只有真正离开币中心域（跳到第三方/商品详情等）才用返回策略拉回任务列表。
            KolaCore.log("入口后已离开币中心域，尝试返回策略回到任务列表");
            if (KolaCore.returnToTaskList()) {
                KolaCore.log("已进入任务列表");
                return true;
            }
            // 仍回不去：试下一个入口（赚更多 / 前进获得闲鱼币）
        }

        KolaCore.log("未找到任务列表入口");
        return false;
    },

    /** 每日签到领取闲鱼币（币中心首页） */
    doSign() {
        KolaCore.log("开始每日签到领取闲鱼币");
        let hit = KolaCore.clickFirstMatch(CONFIG.signKeywords, 2500);
        if (hit) {
            KolaCore.log("点击签到: " + hit);
            KolaCore.sleep(900, 1300);
            KolaCore.handlePopups();
            // 签到后可能推出领取奖励
            KolaCore.claimReward(1200);
            KolaCore.sleep(700, 1000);
            KolaCore.handlePopups();
        } else if (KolaCore.isDone()) {
            KolaCore.log("今日已签到/已领取，跳过");
        } else {
            KolaCore.log("未找到签到按钮（可能已签到或入口不同）");
        }
    },

    /** 每日领取闲鱼币 */
    dailyClaim() {
        // 已经在任务列表时不再扫描全局「领取」：那里的领取奖励属于任务行，
        // 由 doCoinTasks() 统一领取；这里误点可能跳去个人页/币中心。
        if (KolaCore.isTaskList()) {
            KolaCore.log("已在任务列表，跳过全局每日领取，任务奖励交给循环处理");
            return;
        }
        KolaCore.log("开始每日领取闲鱼币");
        let hit = KolaCore.claimReward(2500);
        if (hit) {
            KolaCore.log("点击领取: " + hit);
            KolaCore.sleep(800, 1200);
            KolaCore.handlePopups();
        } else if (KolaCore.isDone()) {
            KolaCore.log("今日闲鱼币已领取，跳过");
        } else {
            KolaCore.log("未找到领取按钮（可能已领或入口不同）");
        }
    },

    /** 执行单个浏览任务：点去完成 -> 等跳转 -> 浏览 -> 返回一次 -> 领奖 */
    runBrowseTask(btn) {
        // 任务执行阶段包名校验：前台不是闲鱼就不点「去完成」，
        // 防止坐标点击落到别的App里。只跳过，不拉起、不启动，避免循环。
        if (!KolaCore.isXianyuByPackage()) {
            KolaCore.log("任务执行前包名非闲鱼(" + (KolaCore.foregroundPackage() || "未知") + ")，跳过本次点击");
            return;
        }
        try { btn.click(); } catch (e) {
            let b = btn.bounds();
            KolaCore.clickPoint(b.centerX(), b.centerY(), 800);
        }
        // 点完「去完成」统一等待约 15 秒：不管是站内浏览倒计时还是跳转第三方App，
        // 这个时长都够任务完成/倒计时结束，不需要区分页面类型。
        KolaCore.log("已点击去完成，等待任务完成（约15秒）");
        KolaCore.setFloaty("任务进行中，等待约15秒");
        KolaCore.sleep(15000, 0);
        KolaCore.handlePopups();

        // 循环内逐级返回：只有识别到双击退出提示/已知应用才多按一次，不退回长链路
        KolaCore.setFloaty("返回任务列表");
        let backOk = KolaCore.returnToTaskList();
        if (!backOk) {
            // 【v10 新增】返回失败时再尝试一次恢复；恢复不了就不领奖，避免退到个人页后乱点
            KolaCore.log("返回任务列表失败，再尝试恢复一次");
            backOk = this.ensureTaskList();
        }
        KolaCore.sleep(500, 800);
        KolaCore.handlePopups();

        // 返回后领奖前再校验一次包名：不是闲鱼就不点领奖，避免误点别的App
        if (!KolaCore.isXianyuByPackage()) {
            KolaCore.log("返回后包名非闲鱼(" + (KolaCore.foregroundPackage() || "未知") + ")，跳过领奖点击");
            return;
        }
        // 返回后可能回到任务列表，自动领取奖励（控件坐标穿透点击）
        KolaCore.claimReward(1200);
        KolaCore.handlePopups();
    },

    /**
     * 确保当前在任务列表；不在则【在循环内】恢复。
     *
     * 思路（按用户要求）：任务循环中一旦跳到别的页面，优先用 back() 逐级返回任务列表，
     * 不轻易退回「重新进币中心→重新点入口」那条长链路——那条链路的入口坐标依赖
     * 页面状态，反复重进反而更容易跳飞。只有多次返回确实无效时才走一次完整链路。
     */
    ensureTaskList() {
        if (KolaCore.isTaskList()) return true;
        // 【v10 新增】已经退到个人页时，逐级 back 无法回到任务列表，
        // 必须重新进币中心并走入口；只做一次，不进入循环。
        if (KolaCore.isOnPersonalPage()) {
            KolaCore.log("已退到个人页，重新进币中心再进任务列表");
            if (KolaCore.gotoCoinCenterSimple() && KolaCore.isCoinCenter()) {
                return this.enterTaskList();
            }
            return false;
        }
        KolaCore.log("不在任务列表，在循环内逐级返回恢复");
        // 其余情况仍优先逐级返回；币中心域的保护由 returnToTaskList 内部处理。
        return KolaCore.returnToTaskList();
    },

    /** 完成闲鱼币任务：遍历任务列表，跳过购买/消费类，浏览类正常做 */
    doCoinTasks() {
        KolaCore.log("开始完成闲鱼币任务");
        AppState.done = 0;
        AppState.skipped = 0;
        AppState.total = 0;

        let handled = {};       // 已处理任务 key: desc@y
        let noNewCount = 0;
        let scrollCount = 0;

        for (let round = 0; round < CONFIG.taskMaxRound; round++) {
            if (KolaCore.shouldStop()) break;

            // 确保在任务列表（异常卡在别的页面时自动恢复）
            if (!this.ensureTaskList()) {
                KolaCore.log("无法回到任务列表，结束任务");
                break;
            }

            // 刷新文本节点缓存（滚动后界面变化）
            KolaCore.collectTextNodes();

            // 领奖（完成后「去完成」可能已变成「领取奖励」）
            KolaCore.claimReward(1000);
            KolaCore.handlePopups();

            // 当前屏幕所有「去完成」
            let btns = KolaCore.findAllGoDo();
            let newCount = 0;

            for (let btn of btns) {
                if (KolaCore.shouldStop()) break;
                let b = btn.bounds();
                let desc = KolaCore.getTaskRowDesc(btn);
                let key = desc || ("btn@" + b.centerX() + "@" + b.centerY());
                if (handled[key]) continue;
                handled[key] = true;
                newCount++;
                AppState.total++;

                if (KolaCore.isSkipTask(desc)) {
                    KolaCore.log("跳过购买/消费类: " + (desc || "(无描述)"));
                    AppState.skipped++;
                    continue;
                }

                KolaCore.log("执行浏览任务: " + (desc || "(无描述)"));
                this.runBrowseTask(btn);
                AppState.done++;
                KolaCore.log("进度: 完成 " + AppState.done + " / 跳过 " + AppState.skipped);
                _refreshProgress();
                if (KolaCore.shouldStop()) break;
            }

            if (newCount > 0) {
                noNewCount = 0;
                continue;
            }

            // 当前屏幕无新任务，向上滚动
            if (scrollCount >= CONFIG.maxScroll) {
                KolaCore.log("已达最大滚动次数，结束");
                break;
            }
            KolaCore.log("当前屏幕无新任务，向下滚动加载新任务");
            KolaCore.scrollTaskListDown();
            scrollCount++;
            noNewCount++;

            if (noNewCount >= 4) {
                KolaCore.log("连续无新任务，任务列表已到底，结束");
                break;
            }
        }

        KolaCore.log("闲鱼币任务执行完毕（完成 " + AppState.done + "，跳过 " + AppState.skipped + "）");
    },

    /** 整体流程 */
    run() {
        // 【前置步骤0】屏幕捕获授权：必须在所有任务之前单独完成
        KolaCore.requestCapturePermission();
        if (KolaCore.shouldStop()) return;

        this.openApp();
        if (KolaCore.shouldStop()) return;
        if (!this.enterTaskList()) {
            KolaCore.log("导航失败，脚本正常结束（不是任务被系统关闭）；请查看上方页面上下文与三控件检测日志");
            return;
        }
        this.dailyClaim();
        if (KolaCore.shouldStop()) return;
        this.doCoinTasks();
        KolaCore.log("全部完成 ✅");
    },
};

/* ============================================================
 * 【Main】调度入口：GUI + 子线程
 * ============================================================ */
const Main = {

    buildUI() {
        ui.layout(
            <vertical id="root" bg="#14141c" padding="20">
                <text id="title" text="闲鱼币自动化" textSize="26sp" textColor="#FF7A00" gravity="center" marginTop="6" marginBottom="2"/>
                <text id="subtitle" text="AutoJs6 · 自动完成任务" textSize="12sp" textColor="#7a7a8c" gravity="center" marginBottom="14"/>

                <!-- 状态卡片 -->
                <vertical bg="#22222e" padding="16" marginBottom="12">
                    <horizontal>
                        <text text="状态" textSize="13sp" textColor="#8a8a9c" w="60"/>
                        <text id="state" text="待机" textSize="13sp" textColor="#4CAF50"/>
                    </horizontal>
                    <text id="progressText" text="进度: 0 / 0" textSize="13sp" textColor="#d8d8e0" marginTop="8"/>
                    <progressbar id="progress" w="*" h="8" marginTop="8" max="100" progress="0" bg="#3a3a48"/>
                </vertical>

                <!-- 日志 -->
                <text text="运行日志" textSize="13sp" textColor="#8a8a9c" marginBottom="6"/>
                <scroll id="logScroll" w="*" h="220" bg="#1c1c26" radius="8">
                    <text id="logText" text="" textSize="12sp" textColor="#cfcfdb"/>
                </scroll>

                <!-- 按钮 -->
                <horizontal marginTop="14">
                    <button id="startBtn" text="开始" w="*" bg="#FF7A00" textColor="#ffffff" textSize="16sp" radius="8"/>
                    <button id="stopBtn" text="停止" w="*" bg="#3a3a48" textColor="#ff6b6b" textSize="16sp" radius="8" marginLeft="12" enabled="false"/>
                </horizontal>

                <!-- 配置卡片 -->
                <vertical bg="#22222e" padding="16" marginTop="14">
                    <checkbox id="cloneChk" text="检测分身 · 优先主应用" checked="true" textColor="#d8d8e0" textSize="14sp"/>
                    <horizontal marginTop="12">
                        <text text="浏览时长(秒)" textSize="12sp" textColor="#8a8a9c" w="100"/>
                        <input id="durInput" text="15" w="*" bg="#3a3a48" textColor="#ffffff" textSize="14sp"/>
                    </horizontal>
                </vertical>

                <text id="hint" text="提示：开始前请确认已开启无障碍。币中心入口按坐标点，浏览类任务自动完成。"
                      textSize="11sp" textColor="#5a5a6c" marginTop="14"/>
            </vertical>
        );

        ui.startBtn.on("click", () => this.start());
        ui.stopBtn.on("click", () => this.stop());
    },

    setState(text, color) {
        ui.run(() => {
            ui.state.attr("text", text);
            if (color) ui.state.attr("textColor", color);
        });
    },

    _refreshProgress() {
        ui.run(() => {
            let total = AppState.total || 0;
            ui.progressText.attr("text", "进度: " + AppState.done + " / " + total + "（跳过 " + AppState.skipped + "）");
            let p = total > 0 ? Math.min(100, Math.round((AppState.done / total) * 100)) : 0;
            ui.progress.attr("progress", p);
        });
    },
};

function _refreshLog() {
    try {
        ui.run(() => {
            ui.logText.attr("text", AppState.logLines.join("\n"));
        });
    } catch (e) {}
}
function _refreshProgress() {
    Main._refreshProgress();
}

Main.buildUI();

/* ---------------- 开始 / 停止 ---------------- */
Main.start = function () {
    if (AppState.running) return;

    // 读取配置（保留原有读取方式，不用默认值覆盖用户设置；chooser 改为控件动态定位，无需坐标输入）
    CONFIG.clone.enabled = ui.cloneChk.attr("checked");
    let durSec = parseInt(ui.durInput.attr("text"));
    if (durSec > 0) {
        CONFIG.browse.taskDuration = durSec * 1000;
    }

    AppState.running = true;
    AppState.stopFlag = false;
    AppState.done = 0;
    AppState.skipped = 0;
    AppState.total = 0;
    AppState.logLines = [];

    ui.run(() => {
        ui.startBtn.attr("enabled", false);
        ui.stopBtn.attr("enabled", true);
    });

    Main.setState("运行中", "#4CAF50");
    KolaCore.log("=== 闲鱼币自动化启动 (v10 显式包名启动+任务列表防回退版) ===");

    // shell 能力探测（诊断用，不影响流程）
    try {
        let r = shell("id", false);
        KolaCore.log("SHELL_PROBE: code=" + (r && r.code) + " result=" + (r && String(r.result).substring(0, 60)));
    } catch (e) { KolaCore.log("SHELL_PROBE_ERR: " + e); }
    // shizuku 通道探测（真正能点系统安全弹窗的通道）
    try {
        let shType = typeof shizuku;
        let shAlive = (typeof shizuku === "object" && shizuku.isAlive) ? shizuku.isAlive() : "?";
        KolaCore.log("SHIZUKU_PROBE: typeof=" + shType + " alive=" + shAlive + " $shizuku=" + typeof $shizuku);
        if (typeof shizuku === "function") {
            let r = shizuku("id");
            KolaCore.log("SHIZUKU_PROBE: id code=" + (r && r.code) + " result=" + (r && String(r.result).substring(0, 60)));
        }
    } catch (e) { KolaCore.log("SHIZUKU_PROBE_ERR: " + e); }

    KolaCore._setupFloaty();

    // 任务逻辑放入子线程，避免阻塞 UI
    threads.start(() => {
        try {
            XianyuCoinTask.run();
        } catch (e) {
            KolaCore.log("任务异常: " + e);
        } finally {
            KolaCore.closeFloaty();
            KolaCore.log("=== 闲鱼币自动化结束 ===");
            AppState.running = false;
            ui.run(() => {
                ui.startBtn.attr("enabled", true);
                ui.stopBtn.attr("enabled", false);
            });
            Main.setState("已完成", "#FF7A00");
        }
    });


};

Main.stop = function () {
    if (!AppState.running) return;
    AppState.stopFlag = true;
    KolaCore.log("收到停止指令，正在退出...");
    Main.setState("停止中", "#ff6b6b");
    try { threads.interrupt(); } catch (e) {}
};

console.log("[闲鱼币自动化] 脚本已加载，界面就绪（v2：等待手动点击开始，无自动启动）");
