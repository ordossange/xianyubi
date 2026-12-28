/**
 * 闲鱼币自动领取 - 全局配置中心
 *
 * 设计原则（参考 AutoScriptBase / Unify-Sign）：
 *   1. 所有可调参数集中在此文件，业务代码不写死坐标/文案/超时；
 *   2. 坐标一律按“参考分辨率”填写，由 DeviceAdapter 按比例换算到真机；
 *   3. 设备差异通过 devices/profiles.js 的“机型预设”覆盖，不改动业务代码；
 *   4. 支持本地覆盖：运行 unit/设备信息采集.js 生成的 profile 会写入
 *      storages，由 core/MainExecutor 在启动时合并，无需改源码。
 *
 * 参考分辨率：1080 x 2400（真机 ADB 实测：Redmi M2007J17C，wm size=1080x2400，density=440）。
 * 所有坐标均经 ADB uiautomator dump / input tap 验证，详见 devices/profiles.js 的 1080x2400 预设。
 */
function createConfig(runtime, global) {
    var config = {

        /* ============ 应用识别 ============ */
        app: {
            packageName: "com.taobao.idlefish",
            // 闲鱼真实进程/Activity 前缀（分身、极速版会带后缀）
            activityKeywords: ["com.taobao.idlefish", "com.taobao.fleamarket", "fleamarket"],
            name: "闲鱼",
            // 分身检测：检测到分身时优先切主应用
            clone: { enabled: true, cloneUserIds: [10, 999] },
        },

        /* ============ 设备适配 ============ */
        device: {
            // 坐标参考分辨率（填写 config 中所有坐标时以此为准）
            refWidth: 1080,
            refHeight: 2400,
            // 低于此 SDK 视为不兼容（AutoJs6 要求 Android 7.0 = API 24）
            minSdk: 24,
            // 坐标缩放策略：
            //   "auto"   按比例缩放（默认，适配绝大多数机型）
            //   "profile" 优先使用机型预设中的绝对坐标，找不到再按比例
            //   "fixed"  不缩放，原样使用（仅当你的设备就是参考分辨率）
            scaleMode: "auto",
            // 缩放后坐标钳制到屏幕内的边距（px）
            clampMargin: 4,
            // 横屏时是否强制提示（脚本按竖屏设计）
            requirePortrait: true,
        },

        /* ============ 主应用/分身选择弹窗 ============ */
        chooser: {
            iconId: "com.android.intentresolver:id/resolver_item_icon",
            iconKeywords: ["闲鱼"],
            // 禁止触碰「记住我的选择」，否则下次不再弹选择框，脚本无法选主应用
            forbiddenKeyword: "记住我的选择",
            waitMs: 3000,
        },

        /* ============ 导航坐标（参考分辨率，DeviceAdapter 自动换算） ============ */
        nav: {
            // ADB 实测 content-desc="我的，未选中状态" bounds [860,2132][1058,2179] -> center
            homeMePoint: { x: 959, y: 2155 },
            meSwipeFrom: { x: 540, y: 1750 },   // 个人页上滑起点
            meSwipeTo: { x: 540, y: 900 },      // 个人页上滑终点
            // 个人页「闲鱼币」入口：ADB 实测 personal_my_community_coin_root
            // bounds [22,1885][407,2132] -> center (214,2008)，第一个候选即已验证可用
            meCoinCandidates: [
                { x: 214, y: 2008 },
                { x: 108, y: 1933 },  // 标题「闲鱼币」[50,1907][167,1959] 中心
                { x: 150, y: 1981 },  // 副标题「0.01元兑IP好物」中心
            ],
            meCoinKeywords: ["闲鱼币", "0.01元兑IP好物", "领闲鱼币"],
            // 控件优先：已验证 resource-id 可直接点击，避免坐标偏移
            meCoinRootId: "com.taobao.idlefish:id/personal_my_community_coin_root",
            meTabDesc: "我的，未选中状态",
            // 个人页顶部锚点：检测到它们说明在顶部，需向上滑找「闲鱼币」
            personalTopAnchors: ["我的收藏", "历史浏览", "我的关注", "红包卡券"],
            maxUpScrolls: 4,            // 上滑找闲鱼币的最大次数
            maxDownScrolls: 6,          // 下滑回顶部的最大次数
            scrollWaitMin: 350,         // 控件定位失败后滑动等待区间（缩短空等，条件轮询为主）
            scrollWaitMax: 650,
        },

        /* ============ 闲鱼币中心（WebView，控件读不到时按坐标） ============ */
        coinCenter: {
            centerKeywords: ["3898", "7327", "公告", "攻略", "7天圈数挑战", "闲鱼币", "WebHybridActivity"],
            // ADB 实测：「赚更多」图标中心 (970,1372) 点开即为任务列表（21 个「去完成」）。
            // 注意：旧值 (975,1380) 会落到右侧相邻的「闲鱼币抵扣」，导致入口不可用。
            // 「前进获得闲鱼币」大按钮 (540,1342) 是走路游戏，不是任务列表入口。
            entries: [
                { name: "赚更多", x: 970, y: 1372 },
                { name: "前进获得闲鱼币", x: 540, y: 1342 },
            ],
            // 任务列表「去完成」按钮 ADB 实测 bounds [863,1267][970,1317] 等，控件可读
            goDoText: "去完成",
            waitMs: 4000,
        },

        /* ============ 任务分类关键词 ============ */
        keywords: {
            goDo: ["去完成"],
            claim: ["领取奖励", "点击领取", "立即领取", "收下", "领取"],
            sign: ["签到", "每日签到", "立即签到", "签到领", "领取签到"],
            // 购买/消费类 → 跳过
            skip: ["购买", "去购买", "去消费", "去付款", "去支付", "去下单", "去花钱", "去充值", "去兑换",
                   "立即购买", "立即支付", "立即下单", "马上付款", "需要付款", "付费购买", "花钱购买"],
            // 【新增】游戏类任务跳过（日志实测：小游戏/玩1关/三国/消了还想消 被误当浏览任务）
            gameTask: ["小游戏", "玩1关", "玩游戏", "消了还想消", "三国", "冰河", "赵云", "阿斗",
                       "夜市消不停", "完成升级火炉", "玩关卡", "游戏礼包", "我的游戏币", "赚游戏币"],
            // 浏览/逛/看类 → 正常做（非跳过类默认也按浏览做）
            browse: ["浏览", "逛", "转", "看", "滑动", "逛一逛", "转一转", "看视频", "去浏览", "去逛", "去转", "去玩"],
            done: ["已领取", "已完成", "已签到", "已领", "快去", "暂无", "没有更多"],
            game: ["闲鱼游戏", "我的游戏币", "赚游戏币"],
            doubleBackPrompt: ["再按一次返回键", "再按一次", "返回手机淘宝", "退出手机淘宝", "退出淘宝"],
            // 淘宝系 App 返回退出判断包
            taobaoPackages: ["com.taobao.taobao", "com.taobao.tao", "com.taobao.litetao"],
        },

        /* ============ 弹窗处理 ============ */
        popup: {
            // 只放无歧义的弹窗按钮文案；「确认/确定」会误命中「确认收货」等正文
            confirm: ["知道了", "我知道了", "同意并继续"],
            close: ["关闭", "稍后", "暂不", "跳过", "以后再说"],
            // 绝不点「取消」：会关掉主应用选择框、截图授权框，或误触停止按钮
            forbidden: ["取消", "停止", "退出登录", "确认收货", "购买", "支付", "付款", "下单"],
            maxRound: 3,
            maxSameKeyword: 4,
            // 【新增】OCR 弹窗关闭识别（不同弹窗样式 / 动态坐标）
            ocr: {
                enabled: true,
                minConfidence: 0.6,        // OCR 置信度阈值，低于此值不点击
                maxRetryPerLevel: 2,       // 每级最多重试次数
                retryBackoffMs: 300,       // 重试退避基数
                // 关闭按钮关键词（含符号），按优先级排序
                closeKeywords: ["关闭", "×", "X", "跳过", "知道了", "稍后"],
                // 多区域适配不同弹窗样式：右上角叉号 / 底部按钮栏 / 中部弹窗按钮
                regions: {
                    topRight: { x: 850, y: 0, w: 230, h: 420, weight: 3 },
                    bottomBar: { x: 0, y: 1900, w: 1080, h: 500, weight: 2 },
                    center: { x: 200, y: 700, w: 680, h: 1000, weight: 1 },
                },
                // 几何防误判：按钮最大宽高（参考分辨率）与占比上限
                maxBtnWidth: 420,
                maxBtnHeight: 160,
                // 点击后画面变化检测（无明显变化视为无效点击）
                verifyAfterClick: true,
            },
        },

        /* ============ 截图权限 / 图像识别 ============ */
        capture: {
            auth: {
                titleKeywords: ["要开始使用AutoJs6录制或投放", "录制或投放", "屏幕录制", "开始录制", "投屏"],
                startKeywords: ["开始", "允许", "立即开始"],
                resourceId: "com.android.systemui:id/screen_share_permission_dialog",
                titleId: "com.android.systemui:id/screen_share_dialog_title",
                startBtnId: "android:id/button1",
                // 「开始」按钮兜底坐标（参考分辨率 1080x2400），按实际分辨率缩放
                startFallbackPoint: { x: 845, y: 1772 },
                waitDialogMs: 3500,
                waitGoneMs: 2500,
                guardTimeoutMs: 10000,
            },
            // 红色「去完成」按钮检测（WebView 读不到文字时的兜底）
            // 【阻塞修复】图像识别是全屏逐像素扫描，单次可达数秒。默认关闭，
            // 仅在控件连续多次读不到时才按需启用，并加节流缓存防止高频重扫。
            godo: {
                enabled: false,          // 默认关闭；控件优先，避免全屏扫描阻塞队列
                cooldownMs: 3000,        // 两次图像识别最小间隔，避免短时间内反复扫描
                xRatioMin: 0.60,         // 只扫描屏幕右侧 40%
                rMin: 195, gMax: 130, bMax: 130, minDiff: 40,
                groupGapY: 14, minPixelsPerRow: 3,
                fakeBtnHalfWidth: 70,
            },
            // 【新增】广告页关闭按钮识别：常规返回失败时 OCR 识别右上角关闭按钮，
            // 取文字中心坐标点击（不同安卓设备坐标不同，动态识别，不写死）
            adClose: {
                enabled: true,
                keywords: ["关闭", "×", "X", "跳过", "skip", "close"],
                // 右上角搜索区域（参考分辨率 1080x2400），只在此区域内识别
                region: { x: 850, y: 0, w: 230, h: 400 },
                maxAttempts: 2,
            },
            // 【新增】第三方 APP 未登录卡启动页：识别「不同意」等拒绝按钮并退出
            // 仅在前台非闲鱼时生效，绝不误点「同意/允许/授权」
            thirdPartyExit: {
                enabled: true,
                keywords: ["不同意", "暂不同意", "不同意并退出", "拒绝", "不登录",
                           "暂不登录", "跳过登录", "不用了", "以后再说"],
                forbidden: ["同意并继续", "同意并授权", "允许", "立即登录", "授权登录", "取消"],
                minConfidence: 0.6,
                maxAttempts: 2,
                // 多区域适配不同启动页弹窗：底部按钮栏 / 中部弹窗 / 右上角
                regions: {
                    bottomBar: { x: 0, y: 1700, w: 1080, h: 700, weight: 3 },
                    center: { x: 100, y: 600, w: 880, h: 1200, weight: 2 },
                    topRight: { x: 800, y: 0, w: 280, h: 450, weight: 1 },
                },
            },
        },

        /* ============ 浏览任务模拟 ============ */
        browse: {
            // 【修复】以进入目标页/倒计时悬浮窗出现为计时基准，确保实际滑动约15秒
            durationMs: 15000,        // 目标滑动时长（ms），实测需约15秒
            durationJitterMs: 1000,   // 随机加时 0~1000ms
            usePageEntryAsStart: true,// 计时起点=点击后页面跳转完成/倒计时出现，而非 sleep 后
            maxStartupWaitMs: 5000,   // 等待页面跳转/倒计时出现的最大时间
            countdownKeywords: ["倒计时", "剩余", "浏览满", "观看满", "还需浏览"], // 明确的倒计时悬浮窗特征词（避免"秒"误命中）
            maxSwipeRounds: 40,
            swipeRatioMin: 0.22,
            swipeRatioMax: 0.65,
            swipeDurationMin: 300,
            swipeDurationMax: 650,
            dwellMin: 450,
            dwellMax: 1200,
            // 【新增】滑动安全区（参考真实屏幕比例），避免触发系统下拉通知栏/导航手势
            safeTopRatio: 0.22,      // 顶部 22% 禁滑：绝不从 y=60 等顶部边缘起手
            safeBottomRatio: 0.88,   // 底部 12% 禁滑
            minSwipeRatio: 0.12,     // 最小有效滑动距离
            // 商品详情页特征词（命中则禁止滑动）
            productKeywords: ["加入购物车", "立即购买", "宝贝详情", "商品详情", "选规格",
                              "店铺", "评价", "加入闲鱼", "库存", "发货"],
        },

        /* ============ 任务调度 ============ */
        schedule: {
            taskMaxRound: 80,       // 最大任务轮数（防死循环）
            maxScroll: 40,          // 任务列表最大滚动次数
            noNewThreshold: 4,      // 连续 N 轮无新任务则结束
            scrollY: 1800,          // 列表滚动触发点（参考分辨率）；任务按钮实测 y=1267~2054
            scrollAmount: 520,      // 每次滚动像素（参考分辨率）
            findTimeout: 800,          // 控件轮询超时：短超时+条件判断，取代固定长等
            actionDelayMin: 350,
            actionDelayMax: 800,
            backDelay: 550,
            // 每日只跑一次（按日期记录）
            oncePerDay: true,
            // 运行前随机延迟（秒），降低规律性
            randomDelayMinSec: 0,
            randomDelayMaxSec: 0,      // 默认不延迟；需要防规律可自行调大
            // 任务间最大连续失败次数
            maxConsecutiveFail: 5,
            // 【阻塞修复】单任务超时(ms)：超时后强制放弃该任务并继续队列，防止单个任务卡死全局
            taskTimeoutMs: 60000,
            // 【阻塞修复】返回任务列表的最大尝试次数（原 6 次 × 多次全屏扫描过慢）
            recoverMaxAttempts: 4,
            // 【阻塞修复】控件连续 N 次读不到「去完成」才允许图像兜底
            widgetMissBeforeOcr: 3,
            // 【新增】页面状态导航修正：未完成任务时不提前结束脚本
            maxNavCorrections: 6,       // 连续导航修正上限（防死循环）
            navWaitMs: 600,             // 每次修正后的稳定等待
        },

        /* ============ 页面状态导航（新增） ============ */
        navigation: {
            // 帖子详情页特征词（命中且无「去完成」时判定为详情页）
            postDetailKeywords: ["发评论", "写评论", "评论", "点赞", "收藏", "关注作者",
                                 "举报", "分享", "帖子详情", "用户主页", "去逛逛"],
            // 任务列表特征词
            taskListKeywords: ["去完成", "领取奖励", "点击领取", "立即领取"],
            // 详情页返回方式：优先返回键，失败再走通用退出链
            detailBackAttempts: 2,
        },

        /* ============ 日志 ============ */
        log: {
            level: "info",          // debug < info < warn < error
            toConsole: true,
            toFile: true,
            file: "/sdcard/Download/xianyu_coin_run.log",
            fileFallback: "/sdcard/xianyu_coin_run.log",
            maxLines: 300,          // 内存保留行数（GUI 展示）
            maxFileKB: 512,         // 超过则轮转
        },

        /* ============ 识别链（新增：增量能力，不影响现有控件优先路径） ============ */
        recognition: {
            // 识别顺序：控件优先保证零开销；其余按需启用
            chain: ["widget", "yolo", "ocr", "color"],
            mode: "auto",
            yolo: {
                enabled: false,   // 需支持 YOLO 的 AutoJS 版本 + 模型
                modelDir: "/sdcard/脚本/闲鱼币自动领取/models",
            },
            ocr: {
                engine: "mlkit",
                engines: ["mlkit", "paddle"],  // 多引擎顺序回退
                // 广告关闭按钮区域（右上角），供 OCR 动态识别中心坐标
                regions: {
                    adClose: { x: 850, y: 0, w: 230, h: 400 },
                },
            },
            color: {
                samples: {},                   // 目标名 -> {r,g,b,tolerance}
                regions: {},                   // 目标名 -> {x,y,w,h}
            },
            fallbackPoints: {},                // 目标名 -> {x,y} 人工保底（识别全失败时用）
        },

        /* ============ 运行时数据（新增） ============ */
        runtime: {
            exportFile: "/sdcard/Download/xianyu_coin_runtime.json",
            fields: ["lastRunDate", "doneTotal", "skippedTotal", "failTotal", "lastReason"],
        },

        /* ============ 保活 / 悬浮窗 ============ */
        keepAlive: { wakeup: true },
        floaty: { enabled: true, xMargin: 16, y: 100 },
    };

    return config;
}

module.exports = createConfig;
