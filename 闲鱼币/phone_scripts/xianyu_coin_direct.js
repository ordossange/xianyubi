// 闲鱼币自动化 - 直进版（逐行校验修正）
// 路径：启动闲鱼(含分身选择框) -> 底部「我的」 -> 「闲鱼币」控件/卡片按实时 bounds 穿透点击
//       -> 确认进闲鱼币页并等加载 -> 「赚更多」/「前进获得闲鱼币」 -> 任务列表 -> 完成任务
// 个人页只在闲鱼币卡片区域内做小范围多次滑动；找不到入口控件就停，绝不盲点写死坐标。

let { width, height } = device;

let floatWindow = null;
let floatRect = null;   // 悬浮窗实际占位，用于排除自身节点、避免遮挡业务区域
let isRunning = true;
let lastClickTime = 0;
let logFile = "/sdcard/Download/xianyu_run.log";
let xianyuPkg = "com.taobao.idlefish";

// 真机 1080x2376 实测，按比例换算
let DEV_W = 1080, DEV_H = 2376;
function px(x) { return Math.round(x * width / DEV_W); }
function py(y) { return Math.round(y * height / DEV_H); }

let ME_POINT = { x: 954, y: 2353 };
// 闲鱼币卡片区域（可点击 FrameLayout 实测 bounds [27,1555][500,2055]）
let COIN_CARD = { x1: 27, y1: 1555, x2: 500, y2: 2055 };
// 真机实证：点「再走35步完成1圈」center(539,1365) 后展开任务列表，出现「去完成」
// 步数会变（再走35步/再走20步…），重进后入口文案常常不再是原来那一句
let ENTRY_KEYWORDS = ["再走35步完成1圈", "步完成", "完成1圈", "赚更多", "前进获得闲鱼币"];
let ENTRY_FALLBACK_POINTS = [{ x: 539, y: 1365 }];
let SWIPE_STEP = Math.max(35, Math.round(70 * height / DEV_H));
let MAX_COIN_SWIPES = 16;

// ===== 日志 =====
function log(msg) {
    let now = new Date();
    let t = [now.getHours(), now.getMinutes(), now.getSeconds()].map(v => String(v).padStart(2, "0")).join(":");
    let line = "[" + t + "] " + msg;
    console.log(line);
    try { files.append(logFile, line + "\n"); } catch (e) {}
    if (floatWindow && floatWindow.logContent) {
        ui.run(() => {
            try {
                let s = floatWindow.logContent.getText();
                let lines = (s && s.trim() ? s.split("\n") : []);
                lines.push(line);
                if (lines.length > 30) lines = lines.slice(-30);
                floatWindow.logContent.setText(lines.join("\n"));
            } catch (e) {}
        });
    }
}

function initFloatWindow() {
    try {
        floatWindow = floaty.rawWindow(
            <frame gravity="top" bg="#88000000">
                <vertical padding="6" bg="#55000000" w="260">
                    <horizontal bg="#333333" padding="5">
                        <text id="title" text="运行日志" textColor="#FFFFFF" textSize="14" layout_weight="1"/>
                        <button id="closeBtn" text="×" textColor="#FF4444" textSize="18" w="32" h="32"/>
                    </horizontal>
                    <scroll id="scrollView" w="250" h="150" bg="#22000000">
                        <text id="logContent" text="启动中..." textColor="#FFFFFF" textSize="11" padding="5"/>
                    </scroll>
                </vertical>
            </frame>
        );
        // 固定小窗口放右上角：避开左侧闲鱼币卡片列(x=27..500)、底部「我的」(y≈2353)、
        // 币中心入口(970,1462)(540,1342)以及 chooser 图标(170,1711)
        let fw = 260, fh = 200;
        let fx = Math.max(0, Math.round(width - fw - 12)), fy = 100;
        try { floatWindow.setSize(fw, fh); } catch (e) {}
        try { floatWindow.setPosition(fx, fy); } catch (e) {}
        // 位置用自己设定的值：日志证明 rawWindow.getX()/getY() 返回 0，不可采信
        try {
            let gw = floatWindow.getWidth(), gh = floatWindow.getHeight();
            if (gw > 0 && gw <= width) fw = gw;
            if (gh > 0 && gh <= height) fh = gh;
        } catch (e) {}
        floatRect = { x1: fx, y1: fy, x2: fx + fw, y2: fy + fh };
        log("悬浮窗占位 x=" + fx + ".." + (fx + fw) + " y=" + fy + ".." + (fy + fh));
        floatWindow.closeBtn.on("click", () => {
            ui.run(() => { isRunning = false; floatWindow.close(); exit(); });
        });
    } catch (e) { toast("悬浮窗创建失败，脚本继续运行"); }
}

// ===== 前台状态（校验修正：activity 多写法 + shizuku/shell 兜底 + 短缓存）=====
let _actCache = "", _actCacheTs = 0, _actProbeDone = false;
let _snapCache = "", _snapTs = 0;
let _gameCache = false, _gameTs = 0;

function currentPkgSafe() {
    try { return String(currentPackage() || ""); } catch (e) { return ""; }
}

function isXianyuForeground() {
    return currentPkgSafe().indexOf(xianyuPkg) >= 0;
}

function currentActivitySafe() {
    let now = Date.now();
    if (_actCacheTs && now - _actCacheTs < 3000) return _actCache;
    let act = "";
    try {
        let v = device.getCurrentActivity;
        if (typeof v === "function") act = String(v.call(device) || "");
        else if (typeof v === "string") act = v;
    } catch (e) {}
    // shell/shizuku 探测很慢且日志显示一直返回空：只尝试一次，失败后永久禁用，
    // 页面判定改由文案 marks 承担，避免每次状态核对耗时几十秒
    if (!act && !_actProbeDone) {
        _actProbeDone = true;
        try {
            let cmd = "dumpsys activity activities | grep -E 'topResumedActivity|mResumedActivity' | head -2";
            let r = (typeof shizuku === "function") ? shizuku(cmd) : shell(cmd, true);
            let s = r && r.result ? String(r.result) : "";
            let m = s.match(/([A-Za-z0-9_.]+\/[A-Za-z0-9_.$]+)/);
            if (m) act = m[1];
        } catch (e) {}
    }
    _actCache = act;
    _actCacheTs = now;
    return act;
}

/**
 * bounds() 返回的 Rect：left/top/right/bottom 是字段，不是方法。
 * 把 left/top/right/bottom 当方法调用会抛异常，导致控件查找永远返回空。这里做兼容读取。
 */
function rectVal(b, key) {
    try {
        let v = b[key];
        if (typeof v === 'number') return v;
        if (typeof v === 'function') return v.call(b);
    } catch (e) {}
    return 0;
}

/** 控件是否落在悬浮窗矩形内（悬浮窗自己的日志文字必须排除） */
function inFloatRect(b) {
    if (!floatRect || !b) return false;
    try {
        let l = rectVal(b, 'left'), r = rectVal(b, 'right');
        let t = rectVal(b, 'top'), bt = rectVal(b, 'bottom');
        return !(r < floatRect.x1 || l > floatRect.x2 || bt < floatRect.y1 || t > floatRect.y2);
    } catch (e) { return false; }
}

/** 一次遍历拿到全屏可见文案；400ms 缓存，避免一次状态核对重复遍历几十次 */
function visibleTextSnapshot() {
    let now = Date.now();
    if (_snapTs && now - _snapTs < 400) return _snapCache;
    let s = "";
    try {
        for (let el of selector().find()) {
            let b = null;
            try { b = el.bounds(); } catch (e) {}
            if (inFloatRect(b)) continue;   // 排除悬浮窗自身节点
            let t = "", d = "";
            try { t = String(el.text() || "").trim(); } catch (e) {}
            try { d = String(el.desc() || "").trim(); } catch (e) {}
            if (t) s += " " + t;
            if (d) s += " " + d;
        }
    } catch (e) {}
    _snapCache = s;
    _snapTs = now;
    return s;
}

function invalidateSnapshot() { _snapTs = 0; _gameTs = 0; }

/** 定向查询：只查关键词节点，并排除悬浮窗自身文字，不做全量遍历 */
function hasText(keyword) {
    let els = [];
    try { els = textContains(keyword).find(); } catch (e) {}
    try {
        let byDesc = descContains(keyword).find();
        for (let el of byDesc) els.push(el);
    } catch (e) {}
    for (let el of els) {
        try {
            let b = el.bounds();
            if (!b || inFloatRect(b)) continue;
            return true;
        } catch (e) {}
    }
    return false;
}

function findVisibleText(keyword) {
    let arr = [];
    try {
        let els = textContains(keyword).find();
        for (let el of els) {
            try {
                let b = el.bounds();
                if (!b || b.width() <= 0 || b.height() <= 0) continue;
                let l = rectVal(b, 'left'), r = rectVal(b, 'right');
                let t = rectVal(b, 'top'), bt = rectVal(b, 'bottom');
                if (r < 0 || l > width || bt < 0 || t > height) continue;
                if (inFloatRect(b)) continue;   // 排除悬浮窗自身节点
                arr.push(el);
            } catch (e) {}
        }
    } catch (e) {}
    return arr;
}

// ===== 页面判断（校验修正：去掉泛词、排除个人页、activity 快判）=====
function isPersonalPage() {
    return hasText("我的收藏") || hasText("历史浏览") || hasText("我的关注")
        || hasText("红包卡券") || hasText("我发布的") || hasText("我的交易");
}

function isCoinPage() {
    let act = currentActivitySafe().toLowerCase();
    // 币中心与任务列表同属 WebHybridActivity，activity 是最可靠快判
    if (act.indexOf("webhybrid") >= 0 || act.indexOf("coincenter") >= 0) return true;
    if (isPersonalPage()) return false;
    // 真机 dump 实证文本（注意「7 天圈数挑战」带空格）：
    // "7 天圈数挑战：第 6 天..."、"公告"、"攻略"、"闲鱼币兑曝光"、"加曝光 赚闲鱼币"
    let marks = ["7 天圈数挑战", "7天圈数挑战", "闲鱼币兑曝光", "加曝光 赚闲鱼币",
                 "再走35步完成1圈", "玩1关", "可得100币", "赚更多", "前进获得闲鱼币"];
    for (let k of marks) if (hasText(k)) return true;
    return false;
}

/**
 * 闲鱼游戏页判定（只加这一处页面区分，其余流程不动）。
 * 用户实证控件：左上角标题 TextView text="闲鱼游戏" bounds=[118,151][317,212]；
 * 个人页右上角入口是 [824,150][1008,213]，靠 x 区分。
 * 游戏页专属文案作为兜底，防止 WebView 标题读不到。
 */
function isGamePage() {
    // 短缓存：waitTaskList 每 500ms 调一次，WebView 上一次定向查询要几秒，
    // 不缓存会把 8 秒等待拖成几分钟（14:21 那次就卡了 4 分 15 秒）
    let now = Date.now();
    if (_gameTs && now - _gameTs < 1200) return _gameCache;
    let hit = false;
    // 只用你指定的左上角标题控件判定；币任务页也有「连续签到奖励 /
    // 兑换商店 / 点击签到」，这些词会把币任务界面误判成游戏页，必须去掉
    try {
        let els = text("闲鱼游戏").find();
        for (let el of els) {
            let b = el.bounds();
            if (!b || inFloatRect(b)) continue;
            let l = rectVal(b, 'left'), rr = rectVal(b, 'right');
            let t = rectVal(b, 'top'), bt = rectVal(b, 'bottom');
            if (t < height * 0.14 && rr < width * 0.5 && l >= 0 && bt - t > 20) { hit = true; break; }
        }
    } catch (e) {}
    if (!hit) hit = hasText("我的游戏币") || hasText("做任务赚游戏币");
    _gameCache = hit;
    _gameTs = now;
    return hit;
}

/**
 * 进错闲鱼游戏页时按页面状态返回：每按一次 back 都重新判定，
 * 回到币任务界面或退到个人页就停，不写死返回次数。
 */
function backToCoinTaskPage() {
    for (let i = 1; i <= 3; i++) {
        if (isTaskList()) {
            log("已回到闲鱼币任务界面（按返回 " + (i - 1) + " 次）");
            return true;
        }
        if (isPersonalPage()) {
            log("已退到个人页，停止返回，避免越退越远");
            return false;
        }
        log("当前是闲鱼游戏页/非币任务界面，按页面状态返回第 " + i + " 次");
        back();
        sleep(1500);
        invalidateSnapshot();
    }
    return isTaskList();
}

function isTaskList() {
    if (isGamePage()) return false;   // 游戏页也有「去完成」，不能当币任务界面
    if (hasText("去完成")) return true;
    return hasText("领取奖励") && (hasText("任务") || hasText("已完成"));
}

function waitCoinPage(ms) {
    let t0 = Date.now();
    while (Date.now() - t0 < ms && isRunning) {
        if (isCoinPage()) return true;
        sleep(500);
    }
    return isCoinPage();
}

function waitTaskList(ms) {
    let t0 = Date.now();
    let n = 0;
    // 单次控件查询在 WebView 加载时可能要几十秒，只靠 Date.now() 判断
    // 会把 8 秒等待拖成几分钟，所以同时限制判定次数
    while (Date.now() - t0 < ms && isRunning && n < 12) {
        if (isTaskList()) return true;
        n++;
        sleep(500);
    }
    return isTaskList();
}

/** 每次点击后打印真实页面状态，保证日志与实际操作一一对应 */
function logPageState(where) {
    log("状态核对[" + where + "]: coin=" + isCoinPage()
        + " personal=" + isPersonalPage()
        + " task=" + isTaskList()
        + " pkg=" + currentPkgSafe()
        + " act=" + currentActivitySafe());
}

// ===== 点击 =====
function tap(x, y, delay) {
    let now = Date.now();
    if (now - lastClickTime < 600) sleep(600);
    click(Math.round(x), Math.round(y));
    lastClickTime = Date.now();
    invalidateSnapshot();
    log("点击坐标 (" + Math.round(x) + "," + Math.round(y) + ")");
    sleep(delay || 1200);
}

function tapElement(el, label) {
    if (!el) return false;
    try {
        if (el.clickable()) {
            el.click();
            log("点击控件: " + label);
            sleep(1200);
            return true;
        }
    } catch (e) {}
    try {
        let b = el.bounds();
        if (b && b.width() > 0 && b.height() > 0) {
            tap(b.centerX(), b.centerY(), 1200);
            log("穿透点击控件: " + label);
            return true;
        }
    } catch (e) {}
    return false;
}

// ===== 闲鱼币入口：必须「闲鱼币」+「0.01元兑IP好物」两个控件同时存在 =====

/**
 * 收集一类入口控件。硬约束：
 *  - 左侧卡片列（left <= 半屏宽）
 *  - 排除底部导航区（top > 0.88*height），日志里 [61,2329][199,2376] 就是底部导航文字
 *  - 排除帖子长文本、屏幕外、悬浮窗自身节点
 */
function collectEntryControls(keywords) {
    let out = [];
    for (let kw of keywords) {
        let els = findVisibleText(kw);
        try {
            let byDesc = descContains(kw).find();
            for (let el of byDesc) els.push(el);
        } catch (e) {}
        for (let el of els) {
            try {
                let t = String(el.text() || "").trim();
                let d = String(el.desc() || "").trim();
                let label = t || d;
                let b = el.bounds();
                if (!b || b.width() <= 0 || b.height() < 15) continue;
                let l = rectVal(b, 'left'), r = rectVal(b, 'right');
                let tp = rectVal(b, 'top'), bt = rectVal(b, 'bottom');
                if (r < 0 || l > width || bt < 0 || tp > height) continue;
                if (l > width * 0.5) continue;
                if (tp > height * 0.88) continue;
                if (inFloatRect(b)) continue;
                if (label.length > 16) continue;
                out.push({
                    el: el, label: label, l: l, r: r, tp: tp, bt: bt,
                    cx: (l + r) / 2, cy: (tp + bt) / 2
                });
            } catch (e) {}
        }
    }
    let seen = {}, uniq = [];
    for (let c of out) {
        let key = Math.round(c.l) + "," + Math.round(c.tp) + "," + Math.round(c.r) + "," + Math.round(c.bt);
        if (seen[key]) continue;
        seen[key] = true;
        uniq.push(c);
    }
    return uniq;
}

/** 两个入口控件同时存在、且在同一卡片区域，才算找对 */
function findCoinEntryPair(quiet) {
    let coins = collectEntryControls(["闲鱼币"]);
    let promos = collectEntryControls(["0.01元兑IP好物", "0.01元", "IP好物"]);
    if (coins.length === 0 || promos.length === 0) {
        if (!quiet) log("控件配对: 闲鱼币=" + coins.length + " 0.01元/IP好物=" + promos.length + "（需同时存在）");
        return null;
    }
    let best = null;
    for (let c of coins) {
        for (let p of promos) {
            let dist = Math.abs(c.cy - p.cy);
            if (dist > height * 0.25) continue;
            if (!best || dist < best.dist) best = { coin: c, promo: p, dist: dist };
        }
    }
    if (!best) {
        if (!quiet) log("控件配对: 两类都有但不在同一卡片区域，继续滑动");
        return null;
    }
    if (!quiet) {
        log("两个控件同时存在，说明找对了: 闲鱼币[" + best.coin.l + "," + best.coin.tp + "][" + best.coin.r + "," + best.coin.bt + "]"
            + " / " + best.promo.label + "[" + best.promo.l + "," + best.promo.tp + "][" + best.promo.r + "," + best.promo.bt + "]");
    }
    return best;
}

/** 找入口的可点击父卡片（第三个可点的控件） */
function findClickableParentCard(entry) {
    try {
        let p = entry.parent();
        for (let i = 0; i < 4 && p; i++) {
            let b = p.bounds();
            if (b.width() >= width * 0.3 && b.height() >= height * 0.12) {
                try { if (p.clickable()) return p; } catch (e) {}
            }
            p = p.parent();
        }
    } catch (e) {}
    return null;
}

function coinCardRegion() {
    // 找到两个控件时，用它们的外接矩形作为滑动区域
    let pair = findCoinEntryPair(true);
    if (pair) {
        try {
            let card = findClickableParentCard(pair.coin.el);
            if (card) {
                let b = card.bounds();
                if (b && b.height() > SWIPE_STEP * 2) {
                    return {
                        x1: rectVal(b, 'left'), y1: rectVal(b, 'top'),
                        x2: rectVal(b, 'right'), y2: rectVal(b, 'bottom'), src: "实时卡片"
                    };
                }
            }
        } catch (e) {}
        let x1 = Math.min(pair.coin.l, pair.promo.l) - 8;
        let y1 = Math.min(pair.coin.tp, pair.promo.tp) - 8;
        let x2 = Math.max(pair.coin.r, pair.promo.r) + 8;
        let y2 = Math.max(pair.coin.bt, pair.promo.bt) + 8;
        if (y2 - y1 > SWIPE_STEP * 2) {
            return { x1: x1, y1: y1, x2: x2, y2: y2, src: "双控件区域" };
        }
    }
    return {
        x1: px(COIN_CARD.x1), y1: py(COIN_CARD.y1),
        x2: px(COIN_CARD.x2), y2: py(COIN_CARD.y2), src: "实测区域"
    };
}

/** 起点/轨迹都在闲鱼币卡片区域内，小范围多次慢滑 */
function swipeInCoinCard(up) {
    let c = coinCardRegion();
    let x = Math.max(c.x1 + 8, Math.min(c.x2 - 8, px(130)));
    let midY = Math.round((c.y1 + c.y2) / 2);
    let fromY = up ? Math.min(c.y2 - 8, midY + Math.round(SWIPE_STEP / 2))
                   : Math.max(c.y1 + 8, midY - Math.round(SWIPE_STEP / 2));
    let toY = up ? Math.max(c.y1 + 8, fromY - SWIPE_STEP)
                 : Math.min(c.y2 - 8, fromY + SWIPE_STEP);
    log("在闲鱼币" + c.src + "内小范围慢滑 (" + x + "," + fromY + ")->(" + x + "," + toY + ")");
    swipe(x, fromY, x, toY, 500);
    sleep(900);
    invalidateSnapshot();
}

/** 按控件 center 穿透点击 */
function tapControlCenter(c, label) {
    log("穿透点击 " + label + " center(" + Math.round(c.cx) + "," + Math.round(c.cy) + ")");
    tap(c.cx, c.cy, 1500);
}

// ===== 启动闲鱼：chooser 处理，绝不碰「记住我的选择」=====
function isChooser() {
    let pkg = currentPkgSafe();
    if (pkg.indexOf("intentresolver") >= 0 || pkg.indexOf("chooser") >= 0) return true;
    return hasText("分身") || hasText("记住我的选择");
}

function clickMainAppInChooser() {
    try {
        let els = text("闲鱼").find();
        for (let el of els) {
            let b = el.bounds();
            if (b && b.width() > 0 && b.height() > 0) {
                tap(b.centerX(), b.centerY(), 1500);
                log("chooser 点击主应用「闲鱼」center(" + Math.round(b.centerX()) + "," + Math.round(b.centerY()) + ")");
                return true;
            }
        }
    } catch (e) {}
    try {
        let icons = id("com.android.intentresolver:id/resolver_item_icon").find();
        if (icons && icons.length) {
            let b = icons[0].bounds();
            if (b && b.width() > 0) {
                tap(b.centerX(), b.centerY(), 1500);
                log("chooser 点击第一个主应用图标 center(" + Math.round(b.centerX()) + "," + Math.round(b.centerY()) + ")");
                return true;
            }
        }
    } catch (e) {}
    log("chooser 未定位到主应用控件");
    return false;
}

function openXianyuMain() {
    for (let i = 1; i <= 3; i++) {
        try { app.launch(xianyuPkg); } catch (e) {}
        sleep(2500);
        if (isChooser()) {
            log("检测到主程序/分身选择框，点击主应用");
            clickMainAppInChooser();
            sleep(2500);
        }
        log("启动尝试 " + i + " 前台: " + currentPkgSafe());
        if (isXianyuForeground()) return true;
        try { if (typeof app.launchPackage === "function") app.launchPackage(xianyuPkg); } catch (e) {}
        sleep(2000);
        if (isChooser()) { clickMainAppInChooser(); sleep(2000); }
        if (isXianyuForeground()) return true;
    }
    log("三次启动均未进入闲鱼");
    return false;
}

/**
 * 只确认「闲鱼在前台且底部导航可用」，不跳转首页、不按 back。
 * 用户路径：启动后直接点底部「我的」，不需要先回首页。
 * 仅当连底部「我的」都找不到（在帖子/详情二级页）时才 back 一次回到底部导航。
 */
function ensureTabBar() {
    for (let i = 0; i < 3; i++) {
        if (!isXianyuForeground()) {
            log("已离开闲鱼，重新拉起主应用");
            if (!openXianyuMain()) return false;
        }
        if (findBottomMe() != null) {
            log("底部「我的」可用，继续（不跳首页）");
            return true;
        }
        log("底部导航未出现，back 一次（仅用于退出二级页）");
        back();
        sleep(800);
    }
    return isXianyuForeground();
}

function findBottomMe() {
    try {
        let els = text("我的").find();
        for (let el of els) {
            let b = el.bounds();
            if (b && b.height() > 0 && b.centerY() >= height * 0.85) return el;
        }
    } catch (e) {}
    return null;
}

/**
 * 个人页上下文：锚点文案读不到时，用「闲鱼币入口文字」或「已在闲鱼且不是首页信息流」兜底。
 * 避免因为读不到某几个字就误判、进而按返回退回首页。
 */
function isPersonalContext() {
    if (isPersonalPage()) return true;
    if (hasText("闲鱼币") || hasText("0.01元")) return true;
    // 首页信息流特征明确时才认为不是个人页
    let isFeed = hasText("同城") && hasText("卖闲置");
    return !isFeed && isXianyuForeground();
}

// ===== 第1步：进入个人页（不跳首页、不按返回重试）=====
function gotoPersonalPage() {
    log("=== 第1步：进入个人页面 ===");
    for (let attempt = 1; attempt <= 2; attempt++) {
        let me = findBottomMe();
        if (me) {
            tapElement(me, "底部「我的」");
        } else {
            log("未定位底部「我的」控件，按实测坐标点");
            tap(px(ME_POINT.x), py(ME_POINT.y), 1800);
        }
        for (let w = 0; w < 8; w++) {
            sleep(500);
            if (isPersonalContext()) {
                log("已在个人页面");
                logPageState("第1步完成");
                return true;
            }
        }
        // 不按 back：只再点一次底部「我的」，绝不返回首页
        log("第 " + attempt + " 次未确认个人页，只重点底部「我的」，不按返回");
    }
    log("个人页特征未读到，但仍在闲鱼内，继续尝试找闲鱼币控件");
    return true;
}

// ===== 第2步：个人页慢慢滑动找「两个控件」，配对成功后按 center 穿透点击 =====
function gotoCoinPage() {
    log("=== 第2步：慢滑找「闲鱼币 + 0.01元兑IP好物」两个控件 ===");
    if (isCoinPage()) { log("已在闲鱼币页面"); return true; }
    logPageState("第2步开始");
    log("定向探测: 闲鱼币=" + hasText("闲鱼币") + " 0.01元=" + hasText("0.01元")
        + " IP好物=" + hasText("IP好物") + " 我的收藏=" + hasText("我的收藏"));

    let swipeCount = 0;
    while (isRunning && swipeCount < MAX_COIN_SWIPES) {
        let pair = findCoinEntryPair(false);
        if (pair) {
            // 三个可点 center：闲鱼币控件、0.01元/IP好物控件、两者父卡片
            let targets = [
                { c: pair.coin, name: "闲鱼币控件" },
                { c: pair.promo, name: "0.01元/IP好物控件" }
            ];
            try {
                let card = findClickableParentCard(pair.coin.el);
                if (card) {
                    let b = card.bounds();
                    if (b && b.width() > 0) {
                        targets.push({ c: { cx: b.centerX(), cy: b.centerY() }, name: "父卡片控件" });
                    }
                }
            } catch (e) {}

            for (let t of targets) {
                if (!isRunning) return false;
                tapControlCenter(t.c, t.name);
                if (waitCoinPage(6000)) {
                    log("已进入闲鱼币页面（" + t.name + " center 穿透点击）");
                    logPageState("第2步完成");
                    return true;
                }
                logPageState("点击" + t.name + "后");
                if (!isPersonalContext() && !isCoinPage()) {
                    log("点击后已不在个人页且不是币中心，停止，不按返回");
                    return false;
                }
            }
            log("三个 center 都点过仍未进入币中心，继续慢滑找下一组控件");
        }

        if (!isPersonalContext()) {
            log("已不在个人页上下文，停止滑动");
            logPageState("第2步停止");
            return false;
        }
        // 真机实证：个人页初始「闲鱼币」被截断在 y=2370(仅6px)，
        // 需累计约 650px 位移才露出完整的「闲鱼币」+「0.01元兑IP好物」两个控件。
        // 因此全部同向小滑（16×70=1120px），绝不反向抵消；每轮都重新配对。
        swipeCount++;
        log("小范围慢滑找两个控件 " + swipeCount + "/" + MAX_COIN_SWIPES + "（同向累计，向页面下方）");
        swipeInCoinCard(true);
        if (isCoinPage()) {
            log("滑动后检测到已在闲鱼币页面");
            return true;
        }
    }

    // 始终没有两个控件同时出现：停止，绝不用写死坐标乱点
    log("始终未同时找到两个入口控件，停止；不点任何写死坐标");
    logPageState("第2步失败");
    return false;
}

// ===== 第3步：进闲鱼币页后等加载，点「赚更多 / 前进获得闲鱼币」=====
function enterTaskList() {
    log("=== 第3步：点击入口进入任务列表 ===");
    if (isTaskList()) { log("已在任务列表"); return true; }
    if (!isCoinPage()) { log("当前不是闲鱼币页面，停止，不点任何入口坐标"); return false; }
    if (!isXianyuForeground()) { log("前台不是闲鱼，停止"); return false; }

    // 等页面加载：重进时任务列表常常已经直接展开，不一定再有入口 banner
    let seen = false;
    for (let i = 0; i < 25; i++) {
        if (isTaskList()) { log("任务列表已直接展开，无需再点入口"); return true; }
        for (let kw of ENTRY_KEYWORDS) {
            if (hasText(kw)) { seen = true; break; }
        }
        if (seen) break;
        sleep(1000);
    }
    if (!seen) {
        // 点过一次后入口文案可能不再出现；页面已有任务状态控件就按任务界面处理
        if (!isGamePage() && (hasText("去完成") || hasText("领取奖励") || hasText("已完成"))) {
            log("入口文案未出现，但页面已有任务状态控件，按已在任务列表处理");
            return true;
        }
        log("币中心未加载出入口文字，停止；绝不盲点坐标");
        logPageState("第3步入口未出现");
        return false;
    }

    let clickedAny = false;
    for (let kw of ENTRY_KEYWORDS) {
        let els = findVisibleText(kw);
        if (!els.length) continue;
        for (let el of els) {
            if (!isRunning) return false;
            clickedAny = true;
            tapElement(el, kw);
            if (waitTaskList(8000)) {
                log("已进入任务列表（点击「" + kw + "」）");
                logPageState("第3步完成");
                return true;
            }
            logPageState("点击入口后");
            if (isGamePage()) {
                log("点入口后是闲鱼游戏页，按页面状态返回");
                backToCoinTaskPage();
            }
        }
    }

    // 只有入口文字确实出现过、但控件树读不到节点时，才用实测入口坐标
    if (clickedAny === false && seen) {
        log("入口文字已出现但无控件节点，用实测入口坐标兜底");
        for (let p of ENTRY_FALLBACK_POINTS) {
            tap(px(p.x), py(p.y), 3000);
            if (waitTaskList(6000)) {
                log("已进入任务列表（入口坐标兜底）");
                return true;
            }
        }
    }
    log("未进入任务列表，停止；不按返回键，避免退回个人页");
    return false;
}

// ===== 第4步：完成任务 =====
// 注意：不能放「支付」，否则「去支付宝领积分」会被误判成消费任务跳过
let CONSUME_KEYWORDS = ["消费", "下单", "付款", "拍下", "购买", "实付", "充值",
    "买到或卖出", "卖出", "发布一件", "发布", "优推抵扣", "限时下单"];
// 游戏类任务：点进「第1关」等小游戏，要看广告、常规返回退不回任务列表，一律不点
let GAME_TASK_KEYWORDS = ["消了还想消", "还想消", "点点消不停", "点点消",
    "夜市消不停", "消不停", "玩1关并订阅", "玩一关并订阅", "玩1关", "玩一关",
    "闲鱼游戏", "游戏15s", "游戏1关", "玩游戏", "赵云", "阿斗", "游戏"];

/** 取「去完成」按钮所在任务行的文字/desc，用来判断是不是要跳过的任务 */
function taskRowText(btn) {
    let s = "";
    // 按钮自身或整条任务的 content-desc 里常常直接写了任务标题
    try {
        let bd = String(btn.desc() || "").trim();
        if (bd && bd.length <= 120 && bd !== "去完成") s = bd;
    } catch (e) {}
    try {
        let p = btn.parent();
        for (let i = 0; i < 2 && p; i++) {
            let kids = [];
            try { kids = p.children(); } catch (e) {}
            let part = "";
            try {
                let pd = String(p.desc() || "").trim();
                if (pd && pd.length < 120) part += " " + pd;
            } catch (e) {}
            for (let k of kids) {
                try {
                    let t = String(k.text() || "").trim();
                    let d = "";
                    try { d = String(k.desc() || "").trim(); } catch (e) {}
                    let v = t || d;
                    if (v && v.length < 60) part += " " + v;
                } catch (e) {}
            }
            if (part.trim() && part.trim() !== "去完成") {
                let txt = (s + " " + part).trim();
                // 文本过长说明拿到的是整个任务列表容器，定位不到单个任务，宁可不跳过
                if (txt.length <= 140) s = txt;
                break;
            }
            p = p.parent();
        }
    } catch (e) {}
    return s;
}

function isConsumeTask(btn) {
    let s = taskRowText(btn);
    if (!s) return false;
    for (let k of CONSUME_KEYWORDS) if (s.indexOf(k) >= 0) return true;
    return false;
}

/** 两个游戏任务（点进第1关后退不回来）直接跳过；读不到文本时第一屏前两个也跳过 */
function shouldSkipGameTask(btn, idx, screen) {
    let txt = taskRowText(btn);
    if (txt) {
        for (let k of GAME_TASK_KEYWORDS) if (txt.indexOf(k) >= 0) return txt;
    }
    // WebView 完全读不到 text/desc 时，按你说的「从第 3 个去完成开始点」
    if (!txt && screen === 1 && idx < 2) return "第一屏前两个（读不到文本，按位置跳过）";
    return "";
}

function claimRewards() {
    let n = 0;
    for (let i = 0; i < 12 && isRunning; i++) {
        let els = findVisibleText("领取奖励");
        if (!els.length) break;
        tapElement(els[0], "领取奖励");
        n++;
        sleep(1500);
        invalidateSnapshot();
    }
    if (n) log("本屏领取奖励 " + n + " 个");
    return n;
}

// ===== 按任务描述精确定位同一行的「去完成」按钮 =====
let _rowsCache = null, _rowsTs = 0;

let TASK_LEAD = ["去", "浏览", "玩", "发布", "买到", "看看", "逛", "领", "搜索", "签到", "看", "完成", "邀"];

function hasChinese(s) {
    for (let i = 0; i < s.length; i++) {
        let c = s.charCodeAt(i);
        if (c >= 0x4e00 && c <= 0x9fa5) return true;
    }
    return false;
}

/** 过滤 WebView 里的图片 alt、页面标签等杂散文本（日志里的 swiperimage2 / 闲鱼币抵扣） */
function looksLikeTaskTitle(s) {
    if (!s || s.length < 6 || s.length > 30) return false;
    if (!hasChinese(s)) return false;
    if (s.indexOf("去完成") >= 0) return false;
    let low = s.toLowerCase();
    if (low.indexOf("swiper") >= 0 || low.indexOf("image") >= 0 || low.indexOf("http") >= 0) return false;
    if (s.indexOf("¥") >= 0 || s.indexOf("元") >= 0 || s.indexOf("+") >= 0) return false;
    return true;
}

function titleLeadScore(s) {
    for (let p of TASK_LEAD) if (s.indexOf(p) === 0) return 40;
    return 0;
}

/**
 * 方向：任务描述 → 它右侧同一行的「去完成」。
 * 描述必须是中文任务标题；按钮必须在描述右侧且同一行（|dy| <= 60）；
 * 一个按钮只归属一个描述；配不上描述的按钮一律不点。
 */
function collectTaskRows() {
    let now = Date.now();
    if (_rowsCache && _rowsTs && now - _rowsTs < 400) return _rowsCache;
    let btns = [], titles = [];
    try {
        for (let el of selector().find()) {
            let b = null;
            try { b = el.bounds(); } catch (e) {}
            if (!b || inFloatRect(b)) continue;
            let l = rectVal(b, 'left'), r = rectVal(b, 'right');
            let tp = rectVal(b, 'top'), bt = rectVal(b, 'bottom');
            if (r < 0 || l > width || bt < 0 || tp > height) continue;
            if (r - l < 20 || bt - tp < 12) continue;
            let txt = "", dsc = "";
            try { txt = String(el.text() || "").trim(); } catch (e) {}
            if (!txt) { try { dsc = String(el.desc() || "").trim(); } catch (e) {} }
            let label = txt || dsc;
            if (!label) continue;
            let n = { label: label, l: l, r: r, t: tp, b: bt, cx: (l + r) / 2, cy: (tp + bt) / 2,
                      key: Math.round(l) + "," + Math.round(tp) };
            if (label.indexOf("去完成") >= 0 && r - l > 40) btns.push(n);
            else if (looksLikeTaskTitle(label) && l < width * 0.62 && r < width * 0.7) titles.push(n);
        }
    } catch (e) {}
    // 更像任务标题的先配对，避免同行的副标题/奖励文案抢走按钮
    titles.sort((a, b) => {
        let sa = titleLeadScore(a.label) + a.label.length * 0.5;
        let sb = titleLeadScore(b.label) + b.label.length * 0.5;
        if (sb !== sa) return sb - sa;
        return a.cy - b.cy;
    });
    let used = {}, rows = [];
    for (let ti of titles) {
        let best = null, bestScore = 1e9;
        for (let btn of btns) {
            if (used[btn.key]) continue;
            let dy = Math.abs(ti.cy - btn.cy);
            if (dy > 80) continue;                 // 严格同一行（容差小，避免跨行错配）
            if (btn.l < ti.r - 30) continue;       // 必须在描述右侧
            let score = dy + (btn.l - ti.r) * 0.05 - ti.label.length * 1.5 - titleLeadScore(ti.label);
            if (score < bestScore) { bestScore = score; best = btn; }
        }
        if (best) {
            used[best.key] = 1;
            rows.push({ title: ti.label, btn: best, cx: best.cx, cy: best.cy });
        }
    }
    // 没配到描述的「去完成」一律不点
    for (let btn of btns) {
        if (!used[btn.key]) rows.push({ title: "", btn: btn, cx: btn.cx, cy: btn.cy });
    }
    rows.sort((a, b) => a.cy - b.cy);
    _rowsCache = rows;
    _rowsTs = now;
    return rows;
}

/** 只做浏览类任务：游戏类、消费/交易类、读不到描述的一律跳过 */
function taskSkipReason(title) {
    if (!title) return "读不到任务描述";
    for (let k of GAME_TASK_KEYWORDS) if (title.indexOf(k) >= 0) return "游戏任务";
    for (let k of CONSUME_KEYWORDS) if (title.indexOf(k) >= 0) return "消费/交易任务";
    return "";
}

/** 横屏小游戏落地页特征（武侠大明星这类：开始游戏 / 适龄提示 / 用户协议） */
function isMiniGamePage() {
    return hasText("开始游戏") || hasText("适龄提示") || hasText("用户协议和隐私");
}

/**
 * 异常回不到任务界面时：动态取右上角关闭叉控件的 bounds，按 center 穿透点。
 * 控件常不可点、且单次返回退不出去，所以快速连点 3 次，每次都判是否回任务列表。
 * 控件树读不到（游戏多为 canvas 渲染）时按截图右上角比例兜底。
 */
function closeGamePageByX() {
    let cand = [];
    try {
        for (let el of selector().find()) {
            let b = null;
            try { b = el.bounds(); } catch (e) {}
            if (!b) continue;
            let l = rectVal(b, 'left'), r = rectVal(b, 'right');
            let t = rectVal(b, 'top'), bt = rectVal(b, 'bottom');
            if (r - l < 18 || bt - t < 18) continue;
            if (l < width * 0.78 || t > height * 0.20) continue;   // 右上角区域
            let d = "";
            try { d = String(el.desc() || "").trim(); } catch (e) {}
            let score = 0;
            if (d.indexOf("关闭") >= 0 || d.toLowerCase().indexOf("close") >= 0) score += 100;
            if (r - l <= 120 && bt - t <= 120) score += 20;         // 小图标优先
            score += Math.round((l + (height - bt)) / 100);          // 越靠右上角越优先
            cand.push({ cx: (l + r) / 2, cy: (t + bt) / 2, score: score, d: d, from: "控件" });
        }
    } catch (e) {}
    cand.sort((a, b) => b.score - a.score);
    let c = cand.length ? cand[0] : null;
    if (!c) {
        c = { cx: width * 0.955, cy: height * 0.075, d: "", from: "截图比例" };
        log("游戏页控件树未读到关闭叉，按截图右上角比例兜底");
    }
    log("游戏页关闭叉[" + c.from + "] center(" + Math.round(c.cx) + "," + Math.round(c.cy) + ") desc=" + (c.d || "无"));
    for (let i = 1; i <= 3; i++) {
        tap(c.cx, c.cy, 400);   // 穿透点击，快速连点；单次返回确实退不出去
        _rowsTs = 0;
        if (inTaskPageBroad()) { log("连点关闭叉 " + i + " 次已回到任务列表"); return true; }
    }
    return false;
}

/**
 * 浏览类任务：穿透点「去完成」→ 目标页向下滑动浏览 → 等 15 秒 → 返回任务列表。
 * 空白页（未找到相关内容/加载失败）说明账号或数据有问题，直接返回，不等 15 秒。
 * 返回优先穿透点左上角返回三角（实测 center 74,192），再按返回键补充。
 */
function runBrowseTask(row) {
    log("执行浏览任务「" + row.title + "」去完成 center(" + Math.round(row.cx) + "," + Math.round(row.cy) + ")");
    tap(row.cx, row.cy, 2000);
    _rowsTs = 0;

    // 确认已跳离任务列表：没跳走说明这一下没点中，别在任务列表里空滑 + 白等 15 秒
    let left = false;
    for (let i = 0; i < 6; i++) {
        if (!inTaskPageBroad()) { left = true; break; }
        sleep(500);
    }
    if (!left) {
        log("点击后仍在任务列表，可能没点中，交给本轮刷新重进重试");
        return false;
    }

    let blank = hasText("未找到相关内容") || hasText("请稍后重试")
        || hasText("加载失败") || hasText("网络异常") || hasText("暂无内容");
    if (blank) {
        log("目标页空白/加载失败，直接返回任务列表");
    } else {
        for (let s = 0; s < 3; s++) {
            swipe(Math.round(width / 2), Math.round(height * 0.72),
                  Math.round(width / 2), Math.round(height * 0.34), 800);
            sleep(1200);
            _rowsTs = 0;
            if (hasText("未找到相关内容") || hasText("请稍后重试")) { blank = true; break; }
        }
        if (blank) log("滑动后发现空白页，直接返回任务列表");
        else { log("浏览页已向下滑动，等待 15 秒计时"); sleep(15000); }
    }

    for (let i = 1; i <= 5; i++) {
        if (inTaskPageBroad()) { log("已回到任务列表"); return true; }
        // 误进横屏小游戏：单次返回退不出去，连点右上角关闭叉
        if (isMiniGamePage()) {
            log("检测到横屏小游戏页，连点右上角关闭叉");
            if (closeGamePageByX()) return true;
        }
        // 返回三角是闲鱼内页面的控件，跳到淘宝时别在别的 APP 上乱点
        if (isXianyuForeground()) {
            tap(px(74), py(192), 800);
            _rowsTs = 0;
            if (inTaskPageBroad()) { log("点返回三角已回到任务列表"); return true; }
        }
        back();
        sleep(1200);
        _rowsTs = 0;
    }
    if (isMiniGamePage() && closeGamePageByX()) return true;
    return inTaskPageBroad();
}

/** 本屏签名用任务标题集合，配合小步滑动判断是否已到底 */
function taskScreenSig() {
    let rows = collectTaskRows();
    let s = rows.length + "/" + findVisibleText("已完成").length + "/" + findVisibleText("领取奖励").length;
    for (let r of rows) s += "|" + r.title;
    return s;
}

/** 任务列表宽松判据：有任务状态控件且不是游戏页就算在任务界面 */
function inTaskPageBroad() {
    if (isGamePage()) return false;
    return hasText("去完成") || hasText("已完成") || hasText("领取奖励");
}

/** 个人页判据：双入口控件是个人页专属，比「我的收藏」等文案可靠 */
function onPersonalPage() {
    if (isPersonalPage()) return true;
    return hasText("闲鱼币") && (hasText("0.01元") || hasText("IP好物"));
}

/** A 层：任务执行后只在当前页面栈内返回，绝不退个人页、绝不重拉起 app */
function backWithinTaskPages() {
    for (let i = 1; i <= 3; i++) {
        if (inTaskPageBroad()) return true;
        if (onPersonalPage()) { log("已退到个人页，停止按返回，交给本轮刷新重进"); return false; }
        if (!isXianyuForeground()) return false;
        log("任务后页内返回第 " + i + " 次");
        back();
        sleep(1500);
        invalidateSnapshot();
    }
    return inTaskPageBroad();
}

/** 按页面状态回到个人页面（B 层刷新重进第一步），不重拉起 app */
function backToPersonalPage() {
    for (let i = 1; i <= 4; i++) {
        if (onPersonalPage()) { log("已返回个人页面"); return true; }
        if (!isXianyuForeground()) return false;
        log("刷新重进：按页面状态返回第 " + i + " 次");
        back();
        sleep(1200);
        invalidateSnapshot();
    }
    // 按返回没到个人页：直接点底部「我的」，不重拉起整个 app
    let me = findBottomMe();
    if (me) {
        tapElement(me, "底部「我的」");
        sleep(1500);
        invalidateSnapshot();
    }
    return onPersonalPage();
}

/** B 层：一轮扫描结束后才做一次受控刷新重进，每一步都校验前提 */
function reenterTaskList() {
    log("=== 刷新重进：返回个人页 → 重新进闲鱼币 → 重新进任务列表 ===");
    if (!backToPersonalPage()) {
        log("按返回/点「我的」都没到个人页，只重拉起一次闲鱼");
        if (!openXianyuMain()) return false;
        if (!gotoPersonalPage()) return false;
        sleep(2000);
        if (!onPersonalPage()) {
            log("重拉起后仍不是个人页，放弃本次重进（不在错误页面上盲滑）");
            return false;
        }
    }
    sleep(3200);   // 等 activity 缓存过期，避免个人页被旧 WebHybrid 缓存误判为币中心
    if (!onPersonalPage()) { log("个人页状态已丢失，放弃本次重进"); return false; }
    if (!gotoCoinPage()) { log("重新进闲鱼币失败"); return false; }
    if (!enterTaskList()) { log("重新进任务列表失败"); return false; }
    log("刷新重进成功，从任务列表顶部重新扫描");
    return true;
}

/** A 层：保证当前在任务界面；回不去只报告失败，由调用方统一做 B 层刷新，不在这里重进 */
function ensureTaskPage() {
    if (isGamePage()) {
        log("检测到闲鱼游戏页，不是闲鱼币任务界面，按页面状态返回");
        backToCoinTaskPage();
    }
    if (inTaskPageBroad()) return true;
    return backWithinTaskPages();
}

/** 一点一点向上滑动：领奖 → 按描述跳过游戏/消费任务 → 只点浏览类任务 → 继续小滑 */
function scanAllTaskScreens() {
    let clicked = 0, claimed = 0, skipped = 0, doneSeen = 0, pendingSeen = 0, needRefresh = false;
    let emptyStreak = 0, prevSig = "";
    let handled = {};                                   // 跨小屏保留，避免同一任务被重复点
    let step = Math.max(180, Math.round(height * 0.11)); // 一点一点滑，不跳过任务
    for (let screen = 1; screen <= 40 && isRunning; screen++) {
        if (!ensureTaskPage()) {
            needRefresh = true;
            log("第 " + screen + " 屏页内返回失败，本轮停止扫描，交给主循环做一次刷新重进");
            break;
        }
        claimed += claimRewards();
        let rows = collectTaskRows();
        let dones = findVisibleText("已完成");
        let rewards = findVisibleText("领取奖励");
        doneSeen += dones.length;
        pendingSeen += rows.length;
        // 整屏都读不到描述说明控件树没加载好，不能当作「只剩跳过任务」而提前结束
        if (rows.length > 0 && rows.every(r => !r.title)) {
            needRefresh = true;
            log("本屏任务行都读不到描述，控件树可能没加载好，交给刷新重进重试");
            break;
        }
        log("扫描第 " + screen + " 屏: 任务行=" + rows.length + " 已完成=" + dones.length + " 可领奖=" + rewards.length);
        for (let guard = 0; guard < 20 && isRunning; guard++) {
            rows = collectTaskRows();
            let target = null, targetKey = "";
            for (let row of rows) {
                let key = row.title || ("pos@" + Math.round(row.cy));
                if (handled[key]) continue;
                let reason = taskSkipReason(row.title);
                if (reason) {
                    handled[key] = 1;
                    skipped++;
                    log("跳过" + reason + "(不点): " + row.title);
                    continue;      // 不做的任务继续往下找，不点
                }
                target = row;
                targetKey = key;
                break;
            }
            if (!target) break;
            handled[targetKey] = 1;
            if (!runBrowseTask(target)) {
                needRefresh = true;
                log("浏览任务后没回到任务列表，本轮停止扫描，交给主循环做一次刷新重进");
                break;
            }
            clicked++;
            claimed += claimRewards();
            _rowsTs = 0;
        }
        if (needRefresh) break;
        // 遇到全是不做的任务也继续一点一点向上滑动
        let sx = Math.round(width / 2), sy = Math.round(height * 0.72);
        swipe(sx, sy, sx, sy - step, 500);
        sleep(900);
        _rowsTs = 0;
        let sig = taskScreenSig();
        if (sig === prevSig) emptyStreak++; else emptyStreak = 0;
        prevSig = sig;
        if (emptyStreak >= 3) { log("已滑到任务列表底部，本轮扫描结束"); break; }
    }
    return {
        clicked: clicked, claimed: claimed, skipped: skipped, doneSeen: doneSeen,
        pending: pendingSeen, needRefresh: needRefresh,
        noWork: !needRefresh && clicked === 0 && claimed === 0
    };
}

function returnToTaskList() {
    // 进错游戏页就按页面状态逐级返回，不再固定按 4 次
    if (isGamePage()) return backToCoinTaskPage();
    for (let i = 1; i <= 4; i++) {
        if (isTaskList()) return true;
        if (isPersonalPage()) {
            log("已退到个人页，停止返回，避免越退越远");
            return false;
        }
        if (!isXianyuForeground()) return false;
        log("返回任务列表：按页面状态返回第 " + i + " 次");
        back();
        sleep(1500);
        invalidateSnapshot();
        if (isGamePage()) return backToCoinTaskPage();
    }
    return isTaskList();
}

function doTasks() {
    log("=== 第4步：循环执行任务，直到全部完成（重进失败不会自动结束）===");
    let totalClicked = 0, totalClaimed = 0, totalSkipped = 0;
    let idleRounds = 0, consumeRounds = 0, failStreak = 0;
    // 没有轮数上限：只有连续两轮确认「无任务可做且页面上确实有已完成标记」才结束
    for (let round = 1; isRunning; round++) {
        log("=== 第 " + round + " 轮：从任务列表逐屏向上扫描 ===");
        if (!ensureTaskPage()) {
            log("轮首不在任务界面，先做一次受控刷新重进（B 层）");
            if (!reenterTaskList()) {
                failStreak++;
                log("刷新重进失败（连续 " + failStreak + " 次），等待后重试，不结束脚本");
                sleep(failStreak >= 5 ? 20000 : 3000);
                continue;
            }
        }
        failStreak = 0;
        let r = scanAllTaskScreens();
        totalClicked += r.clicked;
        totalClaimed += r.claimed;
        totalSkipped += r.skipped;
        log("第 " + round + " 轮: 执行=" + r.clicked + " 领奖=" + r.claimed
            + " 跳过(游戏/消费)=" + r.skipped + " 已完成控件计数=" + r.doneSeen
            + " 需刷新=" + r.needRefresh
            + " | 累计执行=" + totalClicked + " 累计领奖=" + totalClaimed);
        if (r.noWork && r.pending === 0 && r.doneSeen > 0) {
            idleRounds++;
            log("本轮没有未完成任务、没有可领奖励，且页面有已完成标记");
            if (idleRounds >= 2) { log("连续两轮复查无新增任务，判定全部任务已完成，结束"); break; }
        } else if (r.noWork && r.pending > 0 && r.skipped > 0) {
            consumeRounds++;
            log("本轮剩余 " + r.pending + " 个「去完成」均为需跳过任务（游戏/消费，跳过 " + r.skipped + " 个）");
            if (consumeRounds >= 3) { log("连续三轮确认只剩需跳过任务（游戏/消费），结束"); break; }
            idleRounds = 0;
        } else {
            idleRounds = 0;
            consumeRounds = 0;
            if (r.noWork) log("本轮仍有未完成任务或没读到已完成标记，继续重进复查，不结束脚本");
        }
        // 一轮扫完：回任务列表 → 返回个人页 → 重新进任务列表，从头刷新复查完成状态
        if (isRunning && !reenterTaskList()) {
            log("刷新重进失败，等待后继续重试，不结束脚本");
            sleep(5000);
        }
    }
    claimRewards();
    log("=== 任务执行结束：累计执行 " + totalClicked + " 个任务，领奖 " + totalClaimed
        + " 次，跳过任务(游戏/消费) " + totalSkipped + " 个 ===");
}

// ===== 主流程 =====
function main() {
    initFloatWindow();
    log("=== 闲鱼币自动化启动（直进版·双控件配对版）===");
    if (!auto.service) {
        log("无障碍未开启");
        dialogs.alert("请开启 AutoJs6 无障碍服务");
        return;
    }
    try {
        if (!openXianyuMain()) { log("无法进入闲鱼，停止脚本"); return; }
        log("启动后前台: " + currentPkgSafe());

        // 不跳首页：只确认底部「我的」可点，随后直接进个人页
        if (!ensureTabBar()) { log("无法确认闲鱼底部导航，停止脚本"); return; }
        if (!gotoPersonalPage()) return;
        if (!gotoCoinPage()) return;
        if (!enterTaskList()) return;
        doTasks();
    } catch (e) {
        log("脚本异常: " + e);
    }
    sleep(3000);
    try { if (floatWindow) ui.run(() => floatWindow.close()); } catch (e) {}
}

main();
