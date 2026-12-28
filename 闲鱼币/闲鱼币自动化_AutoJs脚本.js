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

    // 主应用切换（分身优先主应用；desc/text 定位不到时穿透点击坐标）
    mainAppSwitch: {
        iconKeywords: ["闲鱼"],
        iconClick: { x: 170, y: 1711 },   // 系统选择弹窗中「闲鱼」主应用图标（避开分身）
    },

    // 导航坐标（真机实测：1080x2376）
    nav: {
        homeMePoint: { x: 954, y: 2353 },       // 闲鱼首页底部「我的」（实测正确坐标）
        meSwipeFrom: { x: 540, y: 1750 },       // 个人页上滑起点
        meSwipeTo: { x: 540, y: 900 },          // 个人页上滑终点
        meCoinPoint: { x: 130, y: 1754 },       // 个人页「闲鱼币」入口
        meCoinKeywords: ["闲鱼币"],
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
    signKeywords: ["签到", "每日签到", "立即签到", "签到领", "领取签到", "领取奖励"], // 签到
    skipKeywords: ["购买", "消费", "下单", "付款", "支付", "花钱", "充值", "兑换", "立即购买", "去购买", "去消费", "去付款", "去支付", "去下单", "去花钱", "去充值", "去兑换"], // 跳过：购买/消费类
    browseKeywords: ["浏览", "逛", "转", "看", "滑动", "逛一逛", "转一转", "看视频", "去浏览", "去逛", "去转", "去玩"], // 浏览类（正常做）

    // 完成态
    doneKeywords: ["已领取", "已完成", "已签到", "已领", "快去", "暂无", "没有更多"],

    // 弹窗
    confirmKeywords: ["确认", "确定", "知道了", "好的", "同意"],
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

    /* ---------------- 基础工具 ---------------- */

    sleep(ms, jitter) {
        let t = ms || 800;
        if (jitter) t += Math.floor(Math.random() * jitter);
        sleep(t);
    },

    randomBetween(a, b) {
        return Math.floor(a + Math.random() * (b - a));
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
        let el = useDesc ? this.findByDesc(keyword, timeout) : this.findByText(keyword, timeout);
        if (!el) el = useDesc ? this.findByText(keyword, timeout) : this.findByDesc(keyword, timeout);
        if (!el) return false;
        el.click();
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

    /* ---------------- 任务节点辅助 ---------------- */

    /** 红色像素检测「去完成」按钮（任务列表是 Flutter/WebView，uiautomator 读不到文字，改用 AutoJs 官方 images 图像识别） */
    detectGoDo() {
        let img;
        try { img = images.captureScreen(); } catch (e) {
            this.log("截图失败，尝试处理屏幕捕获授权: " + e);
            // 截图权限弹窗可能此时才弹出，等待并处理授权后重试一次
            let res = this.handleAuthDialog();
            if (res === "clicked") this.sleep(700, 400);
            try { img = images.captureScreen(); } catch (e2) { this.log("截图仍失败: " + e2); return []; }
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

    /** 上滑（通用） */
    swipeUp(fromX, fromY, toX, toY) {
        try { swipe(fromX, fromY, toX, toY, 400); } catch (e) {}
        this.sleep(600, 900);
    },

    /* ---------------- 弹窗 / 完成态 ---------------- */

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
    clickAuthStart(waitBtnMs) {
        let cfg = CONFIG.authDialog;
        let p = cfg.startFallbackPoint || { x: 845, y: 1754 };

        // 方案1（首选）：用 shell "input tap" 底层输入点击。
        // 系统安全弹窗(MediaProjectionPermissionActivity)禁止无障碍点击，
        // 但 shell input tap 走系统输入，能点动（Shizuku/adb 授权时可用）。
        try {
            let r = shell("input tap " + p.x + " " + p.y, false);
            this.log("shell input tap 点击「开始」(" + p.x + "," + p.y + ") result=" + (r && r.code !== undefined ? r.code : r));
            this.sleep(700, 400);
            // 验证：弹窗消失则成功
            if (!this.isAuthDialogVisible()) {
                this.log("已点击「开始」，授权弹窗已消失");
                return true;
            }
        } catch (e) {
            this.log("shell input tap 不可用: " + e);
        }

        // 方案2：无障碍控件点击（多数系统安全框会拒绝，作为兜底）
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
        this.sleep(500, 300);
        if (clicked && !this.isAuthDialogVisible()) {
            this.log("已通过无障碍点击「开始」，授权弹窗已消失");
            return true;
        }
        return false;
    },

    /**
     * 完整处理一次截屏授权：等待弹窗出现 -> 点击开始 -> 等待弹窗消失 -> 验证截图能力。
     * @returns {string} "granted" 已授权 / "wait" 弹窗未出现 / "fail" 点击或验证失败
     */
    handleAuthDialog(quick) {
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
     * 【独立前置步骤】申请截图权限并自动点"开始"完成授权。
     * 用官方推荐模式：先起守候子线程等 systemui 的"开始/立即开始"按钮，
     * 再在主线程调用 requestScreenCapture() 触发授权框；按钮一出现立即点击。
     * 这是唯一可靠的自动授权方式（无障碍点击普通方式点不动系统安全弹窗）。
     * @returns {boolean} 是否拿到截图权限
     */
    requestCapturePermission() {
        // 0) 已有权限直接返回
        try {
            let img = images.captureScreen();
            if (img) { try { img.recycle(); } catch (e) {} this.log("截图权限已就绪（无需重新授权）"); return true; }
        } catch (e) {}

        this.log("=== 前置步骤：申请屏幕捕获权限 ===");
        let cfg = CONFIG.authDialog;
        let state = { clicked: false, done: false };

        // 1) 守候子线程：持续查找 systemui 授权框的"开始"按钮，出现就立即点击。
        //    必须比 requestScreenCapture 先启动，才能抓住一闪而过的授权框。
        let guard = threads.start(function () {
            let deadline = Date.now() + 10000; // 最多守候10秒
            let p = CONFIG.authDialog.startFallbackPoint || { x: 845, y: 1754 };
            while (Date.now() < deadline && !state.done) {
                // 检测授权框出现（检测不受安全限制）
                let visible = false;
                try {
                    if (packageName("com.android.systemui").text("开始").findOnce()
                        || id(CONFIG.authDialog.resourceId).findOnce()) visible = true;
                } catch (e) {}
                if (visible) {
                    // 用 shell input tap 底层点击（无障碍点不动系统安全框）
                    try {
                        shell("input tap " + p.x + " " + p.y, false);
                        state.clicked = true;
                        KolaCore.log("守候线程用 shell 点击了授权框「开始」(" + p.x + "," + p.y + ")");
                    } catch (e) {
                        KolaCore.log("守候线程 shell 点击失败: " + e);
                    }
                    state.done = true;
                    break;
                }
                sleep(150);
            }
            state.done = true;
        });

        // 2) 主线程触发授权框（正确 API：requestScreenCapture，不是 captureScreen）
        let granted = false;
        try {
            granted = images.requestScreenCapture(false);
        } catch (e) {
            try { granted = requestScreenCapture(false); } catch (e2) {
                this.log("requestScreenCapture 调用异常: " + e2);
            }
        }
        // 等待守候线程点击完成（最多等 6 秒），不再固定 1.2 秒就打断
        for (let i = 0; i < 30; i++) {
            if (state.clicked) break;
            this.sleep(200, 0);
        }
        try { guard.interrupt(); } catch (e) {}

        // 3) 验证权限
        try {
            let img = images.captureScreen();
            if (img) {
                try { img.recycle(); } catch (e) {}
                this.log("截图权限已就绪");
                return true;
            }
        } catch (e) {}

        // 4) 首次失败：弹窗可能还挂着，用无障碍再补点一次（文本+坐标）
        if (state.clicked || this.isAuthDialogVisible()) {
            this.log("授权框仍在，补点「开始」");
            let res = this.handleAuthDialog();
            if (res === "clicked") this.sleep(800, 400);
        }
        try {
            let img = images.captureScreen();
            if (img) { try { img.recycle(); } catch (e) {} this.log("截图权限已就绪"); return true; }
        } catch (e) {}

        this.log("警告：截图权限未自动获取。请在 AutoJs6 设置里开启「投影媒体权限/屏幕捕获」（Shizuku 或 root 可免手动点），然后重跑");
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
            let act = (device.getCurrentActivity() || "").toLowerCase();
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
            let act = (device.getCurrentActivity() || "").toLowerCase();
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
     *  - taskList   任务列表（红色「去完成」命中）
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

    /**
     * 多级返回任务列表：先判断当前页面上下文，再选返回策略
     *  - 第三方App：逐级返回（单击递增 -> 双击 -> 补充单击）
     *  - 闲鱼内非任务列表：返回 1~2 次，失败交给上层重新导航
     *  - 不明界面（用户操作/坐标偏移跳到别处）：返回 false，由上层重新打开闲鱼
     */
    returnToTaskList() {
        // 已在任务列表（排除游戏页）
        if (this.isTaskList()) return true;

        let ctx = this.getPageContext();
        this.log("当前页面上下文: " + ctx);

        // 1) 第三方App：逐级返回（各App返回次数不一致）
        if (ctx === "thirdParty") {
            // 单击返回，最多 3 次，每次判断是否已回到任务列表
            for (let i = 0; i < 3; i++) {
                this.log("第三方App返回: 单击返回 " + (i + 1) + " 次");
                back();
                this.sleep(600, 900);
                this.handlePopups();
                if (this.isTaskList()) { this.log("已返回任务列表(单击)"); return true; }
                // 包名判断：已回到闲鱼但还没到任务列表 -> 停止继续 back，
                // 否则会把闲鱼退到后台，后续坐标点击就点到别的App。交给上层重新导航。
                if (this.isXianyuByPackage()) {
                    this.log("第三方返回: 包名已回到闲鱼(" + this.foregroundPackage() + ")但未到任务列表，停止返回，交上层重新进入");
                    return false;
                }
            }
            // 单击无效，快速双击返回两次
            this.log("第三方App返回: 快速双击返回两次");
            back();
            this.sleep(180, 260);
            back();
            this.sleep(700, 1100);
            this.handlePopups();
            if (this.isTaskList()) { this.log("已返回任务列表(双击)"); return true; }
            if (this.isXianyuByPackage()) {
                this.log("第三方返回(双击): 包名已回闲鱼但未到任务列表，停止返回");
                return false;
            }
            // 等页面稳定后，再单击返回 1~2 次
            this.sleep(800, 1200);
            for (let i = 0; i < 2; i++) {
                this.log("第三方App返回: 补充单击返回 " + (i + 1) + " 次");
                back();
                this.sleep(600, 900);
                this.handlePopups();
                if (this.isTaskList()) { this.log("已返回任务列表(补充单击)"); return true; }
                if (this.isXianyuByPackage()) {
                    this.log("第三方返回(补充): 包名已回闲鱼但未到任务列表，停止返回");
                    return false;
                }
            }
            this.log("第三方App多级返回仍未回到任务列表（当前包名: " + (this.foregroundPackage() || "未知") + "）");
            return false;
        }

        // 2) 闲鱼内（币中心/游戏页/其他）：返回 1~2 次，失败交给上层重新导航
        if (ctx === "xianyu" || ctx === "coinCenter") {
            for (let i = 0; i < 2; i++) {
                this.log("闲鱼内返回: 单击返回 " + (i + 1) + " 次");
                back();
                this.sleep(700, 1000);
                this.handlePopups();
                if (this.isTaskList()) { this.log("已返回任务列表"); return true; }
            }
            this.log("闲鱼内返回失败，交给上层重新进入任务列表");
            return false;
        }

        // 3) 不明界面（桌面/AutoJs窗口/用户误操作跳到别处）：重新打开闲鱼
        this.log("当前为不明界面，交由上层重新打开闲鱼进入任务列表");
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
        try { files.append("/sdcard/Download/xianyu_run.log", line + "\n"); } catch (e) {}
        _refreshLog();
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

    switchToMainApp() {
        let clone = this.detectClone();
        this.log(clone ? "检测到闲鱼应用分身，优先切换主应用" : "未检测到闲鱼分身，使用主应用");

        // 先回到桌面清场，把 AutoJs6 执行窗口收到后台，避免全屏遮挡闲鱼
        try { home(); } catch (e) {}
        this.sleep(400, 700);
        this.log("已回到桌面，AutoJs6 窗口已最小化到后台");

        // 从桌面拉起闲鱼主应用到前台
        try { app.launch(CONFIG.xianyuPackage); } catch (e) {}
        this.sleep(1500, 2500);

        // 先处理系统/分身选择弹窗（绝不能让 handlePopups 先点掉弹窗的「取消」）
        // 判断是否在选择弹窗：activity 含 chooser，或屏幕出现「分身」
        let inChooser = false;
        try {
            let act = (device.getCurrentActivity() || "").toLowerCase();
            let vt = this._visibleText();
            inChooser = act.indexOf("chooser") >= 0 || vt.indexOf("分身") >= 0;
        } catch (e) {}

        if (inChooser) {
            // 选择弹窗里「闲鱼」文本节点不可点击，直接用实测坐标点主应用图标中心
            let pos = CONFIG.mainAppSwitch.iconClick;
            this.log("选择弹窗穿透点击闲鱼主应用图标 (" + pos.x + "," + pos.y + ")");
            this.clickPoint(pos.x, pos.y, 1200);
            this.handlePopups();
        } else {
            this.handlePopups();
        }

        // 兜底：若仍在选择弹窗（文本定位失败），按坐标点主应用
        try {
            let act = (device.getCurrentActivity() || "").toLowerCase();
            if (act.indexOf("chooser") >= 0) {
                let pos = CONFIG.mainAppSwitch.iconClick;
                this.log("仍在选择弹窗，穿透点击主应用图标 (" + pos.x + "," + pos.y + ")");
                this.clickPoint(pos.x, pos.y, 1000);
                this.sleep(1200, 1800);
                this.handlePopups();
            }
        } catch (e) {}

        this.log("已切换到闲鱼主应用");
        return true;
    },

    /* ---------------- 闲鱼币中心判断与进入 ---------------- */

    /** check coin center (WebHybridActivity, multi-detect) */
    isCoinCenter() {
        // device.getCurrentActivity (standard API, no root needed)
        try {
            let act = device.getCurrentActivity();
            if (act && act.toLowerCase().indexOf("webview") >= 0) return true;
        } catch (e) {}
        // keyword fallback
        for (let kw of CONFIG.coinCenter.centerKeywords) {
            if (this.findByText(kw, 300) || this.findByDesc(kw, 300)) return true;
        }
        return false;
    },

    /** 判断当前是否在闲鱼游戏页（游戏页也有「去完成」，需与任务列表区分） */
    isGamePage() {
        for (let kw of CONFIG.gameKeywords) {
            if (this.findByText(kw, 500) || this.findByDesc(kw, 500)) return true;
        }
        return false;
    },

    /** 判断是否在真正的任务列表：红色检测到「去完成」且不在游戏页 */
    isTaskList() {
        if (this.isGamePage()) return false;
        try { if (this.detectGoDo().length > 0) return true; } catch (e) {}
        return !!this.find("去完成", 600);
    },

    /** 进入闲鱼币中心：首页 -> 我的 -> 上滑 -> 闲鱼币 */
    gotoCoinCenter() {
        this.log("尝试进入闲鱼币中心");

        // 若已在币中心，直接返回
        if (this.isCoinCenter()) {
            this.log("已在闲鱼币中心");
            return true;
        }

        // 回到闲鱼首页（若当前不在前）
        let inXianyu = this.findByText("我的", 1200) || this.findByText("闲鱼", 1200);
        if (!inXianyu) {
            this.log("未在闲鱼内，启动闲鱼");
            try { app.launch(CONFIG.xianyuPackage); } catch (e) {}
            this.sleep(2500, 3500);
            this.handlePopups();
        }

        // 点底部「我的」
        let me = this.findByText("我的", 3000);
        if (me) {
            me.click();
            this.log("点击底部「我的」");
        } else {
            let p = CONFIG.nav.homeMePoint;
            this.log("穿透点击底部「我的」坐标 (" + p.x + "," + p.y + ")");
            if (!this.safeCoordClick(p.x, p.y, 1500)) {
                this.log("点击「我的」被拦截，中止进入币中心");
                return false;
            }
        }
        this.sleep(900, 1300);
        this.handlePopups();

        // 上滑露出「闲鱼币」
        let sf = CONFIG.nav.meSwipeFrom, st = CONFIG.nav.meSwipeTo;
        this.log("个人页上滑露出闲鱼币");
        this.swipeUp(sf.x, sf.y, st.x, st.y);
        this.sleep(800, 1200);

        // 点「闲鱼币」
        let coin = this.findByText("闲鱼币", 3000);
        if (coin) {
            coin.click();
            this.log("点击「闲鱼币」");
        } else {
            let p = CONFIG.nav.meCoinPoint;
            this.log("穿透点击「闲鱼币」坐标 (" + p.x + "," + p.y + ")");
            if (!this.safeCoordClick(p.x, p.y, 1200)) {
                this.log("点击「闲鱼币」被拦截，中止进入币中心");
                return false;
            }
        }
        this.sleep(1200, 1800);
        this.handlePopups();

        // 币中心是 WebView，等待加载；检测不到则明确返回 false，
        // 绝不带着"以为在币中心"的错误状态去点入口坐标（那会误点别的App）
        for (let i = 0; i < 12; i++) {
            if (this.isCoinCenter()) {
                this.log("已进入闲鱼币中心");
                return true;
            }
            this.sleep(400, 600);
        }
        this.log("未检测到币中心特征，进入失败，不做后续坐标点击");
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
            if (!KolaCore.gotoCoinCenter()) {
                KolaCore.log("进入闲鱼币中心失败");
                return false;
            }
        } else {
            KolaCore.log("已在闲鱼币中心");
        }

        // 币中心首页签到领取（进入任务列表前）
        this.doSign();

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
            KolaCore.handlePopups();
            KolaCore.sleep(1000, 1500);
            // 任务列表是 WebView，轮询等待「去完成」出现
            let entered = false;
            for (let i = 0; i < 10; i++) {
                if (KolaCore.shouldStop()) break;
                if (KolaCore.isTaskList()) { entered = true; break; }
                KolaCore.sleep(400, 600);
                KolaCore.handlePopups();
            }
            if (entered) {
                KolaCore.log("已进入任务列表");
                return true;
            }
            // 没进任务列表：根据页面上下文决定是返回币中心还是重开闲鱼
            let ctx = KolaCore.getPageContext();
            KolaCore.log("入口未进任务列表，当前上下文: " + ctx);
            if (ctx === "thirdParty") {
                // 跳到了第三方App，逐级返回
                KolaCore.log("入口跳到第三方App，尝试逐级返回");
                KolaCore.returnToTaskList();
                if (KolaCore.isTaskList()) {
                    KolaCore.log("已进入任务列表");
                    return true;
                }
                // 没回到任务列表，确认是否回到币中心；没有就重开闲鱼
                if (!KolaCore.isCoinCenter()) {
                    KolaCore.log("未回到币中心，重新打开闲鱼");
                    KolaCore.switchToMainApp();
                    KolaCore.sleep(1500, 2500);
                    KolaCore.handlePopups();
                    if (!KolaCore.gotoCoinCenter()) {
                        KolaCore.log("重新进入币中心失败");
                        return false;
                    }
                }
            } else if (ctx === "unknown") {
                // 跳到不明界面，重开闲鱼重试
                KolaCore.log("入口跳到不明界面，重新打开闲鱼");
                KolaCore.switchToMainApp();
                KolaCore.sleep(1500, 2500);
                KolaCore.handlePopups();
                if (!KolaCore.gotoCoinCenter()) {
                    KolaCore.log("重新进入币中心失败");
                    return false;
                }
            } else {
                // 仍在闲鱼/币中心，返回后试下一个入口
                KolaCore.back();
                KolaCore.sleep(800, 1200);
                KolaCore.handlePopups();
            }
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
            KolaCore.clickFirstMatch(CONFIG.claimKeywords, 1200);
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
        KolaCore.log("开始每日领取闲鱼币");
        let hit = KolaCore.clickFirstMatch(CONFIG.claimKeywords, 2500);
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
        KolaCore.log("已点击去完成，等待跳转");
        KolaCore.sleep(1000, 1800);
        KolaCore.handlePopups();
        KolaCore.sleep(500, 800);

        KolaCore.setFloaty("任务浏览中，请保持本界面");
        let dur = CONFIG.browse.taskDuration + KolaCore.randomBetween(0, CONFIG.browse.durationJitter);
        KolaCore.simulateBrowse(dur);

        KolaCore.setFloaty("返回任务列表");
        KolaCore.returnToTaskList();
        KolaCore.sleep(500, 800);
        KolaCore.handlePopups();

        // 返回后领奖前再校验一次包名：不是闲鱼就不点领奖，避免误点别的App
        if (!KolaCore.isXianyuByPackage()) {
            KolaCore.log("返回后包名非闲鱼(" + (KolaCore.foregroundPackage() || "未知") + ")，跳过领奖点击");
            return;
        }
        // 返回后可能回到任务列表，领奖
        KolaCore.clickFirstMatch(CONFIG.claimKeywords, 1200);
        KolaCore.handlePopups();
    },

    /** 确保当前在任务列表；不在则多级返回，失败则重新进入 */
    ensureTaskList() {
        if (KolaCore.isTaskList()) return true;
        KolaCore.log("不在任务列表，尝试返回恢复");
        if (KolaCore.returnToTaskList()) return true;
        KolaCore.log("多级返回失败，重新进入闲鱼任务列表");
        KolaCore.switchToMainApp();
        KolaCore.sleep(1500, 2500);
        KolaCore.handlePopups();
        if (!KolaCore.gotoCoinCenter()) {
            KolaCore.log("重新进入币中心失败");
            return false;
        }
        return this.enterTaskList();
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

            // 领奖（返回后可能回到任务列表）
            KolaCore.clickFirstMatch(CONFIG.claimKeywords, 1000);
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
        if (!this.enterTaskList()) return;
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
                        <text text="穿透 X" textSize="12sp" textColor="#8a8a9c" w="72"/>
                        <input id="xInput" text="111" w="*" bg="#3a3a48" textColor="#ffffff" textSize="14sp"/>
                    </horizontal>
                    <horizontal marginTop="8">
                        <text text="穿透 Y" textSize="12sp" textColor="#8a8a9c" w="72"/>
                        <input id="yInput" text="1740" w="*" bg="#3a3a48" textColor="#ffffff" textSize="14sp"/>
                    </horizontal>
                    <horizontal marginTop="8">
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

    // 读取配置
    CONFIG.clone.enabled = ui.cloneChk.attr("checked");
    CONFIG.mainAppSwitch.iconClick.x = parseInt(ui.xInput.attr("text")) || 111;
    CONFIG.mainAppSwitch.iconClick.y = parseInt(ui.yInput.attr("text")) || 1740;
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
    KolaCore.log("=== 闲鱼币自动化启动 ===");

    // shell 能力探测（诊断用，不影响流程）
    try {
        let r = shell("id", false);
        KolaCore.log("SHELL_PROBE: code=" + (r && r.code) + " result=" + (r && String(r.result).substring(0, 60)));
    } catch (e) { KolaCore.log("SHELL_PROBE_ERR: " + e); }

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

console.log("[闲鱼币自动化] 脚本已加载，界面就绪。");

/* ---------------- 自动启动（无人值守验证用） ---------------- */
// 若设备上存在标志文件 /sdcard/xianyu_autostart.flag，则自动开始运行；
// 不存在则照常显示 GUI，等待手动点击「开始」。
try {
    if (typeof files !== "undefined" && files.exists("/sdcard/xianyu_autostart.flag")) {
        KolaCore.log("检测到自动启动标志文件，800ms 后自动开始运行");
        setTimeout(function () {
            try { Main.start(); } catch (e) { KolaCore.log("自动启动失败: " + e); }
        }, 800);
    }
} catch (e) {}
