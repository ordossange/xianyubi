// 闲鱼自动化签到和任务脚本 - 优化整合版
// 基于 xianyu_coin_v2.js，整合 闲鱼.js / 闲鱼2.js / 闲鱼4.js 的思路与结构
// 适用于AutoJS6
// 测试设备：一加Ace5

// 导入必要的模块
let { width, height } = device;

// ===== 全局变量 =====
let floatWindow = null;
let isRunning = true;
let failedTasks = []; // 记录失败的任务索引
let currentTaskIndex = 0; // 当前执行的任务索引
let isInXianyu = true; // 是否在闲鱼应用内
let lastClickTime = 0; // 上次点击时间，防止点击过快
let hasClaimedInitialRewards = false; // 是否已经领取过初始奖励
let XIANYU_PKG = "com.taobao.idlefish"; // 闲鱼包名
let LOG_FILE = "/sdcard/Download/xianyu_run.log"; // 电脑端实时同步日志文件

// ===== 主函数 =====
function main() {
    // 初始化悬浮窗
    initFloatWindow();
    
    // 步骤1: 检查无障碍模式
    log("=== 闲鱼自动化脚本启动 ===");
    log("=== 检查无障碍模式 ===");
    
    if (!auto.service) {
        log("无障碍服务未开启，请手动开启");
        dialogs.alert("请开启无障碍服务", "请在设置中开启AutoJS6的无障碍服务");
        exit();
    } else {
        log("无障碍服务已开启");
    }

    try {
        // 步骤2: 打开闲鱼
        log("=== 打开闲鱼App ===");
        let opened = openXianyu();
        if (!opened) {
            log("打开闲鱼失败，退出脚本");
            showErrorAndExit("无法打开闲鱼App");
            return;
        }

        // 步骤3: 等待加载并判断是否在首页
        log("=== 检查是否在首页 ===");
        
        // 尝试返回首页
        if (!returnToHomePage()) {
            log("无法返回首页，尝试重新启动闲鱼");
            launchApp("闲鱼");
            sleep(5000);
            
            // 再次检查是否在首页
            if (!isInHomePage()) {
                log("重新启动后仍不在首页，退出");
                showErrorAndExit("无法进入闲鱼首页");
                return;
            }
        }
        
        log("已在闲鱼首页");

        // 步骤4: 尝试进入签到界面
        log("=== 尝试进入签到界面 ===");
        let signInSuccess = false;
        
        // 首先检查是否有签到入口
        if (hasSignInEntry()) {
            log("找到签到入口，尝试点击");
            signInSuccess = clickSignInButton();
            if (signInSuccess) {
                log("进入签到界面成功");
            } else {
                log("点击签到入口失败");
            }
        } else {
            log("未找到签到入口");
        }
        
        // 如果没有进入签到界面，尝试直接进入任务界面
        if (!signInSuccess) {
            log("签到失败或没有签到入口，尝试直接进入任务界面");
        }

        // 步骤5: 进入赚骰子任务界面
        log("=== 进入任务界面 ===");
        let taskPageSuccess = enterTaskPage();
        if (!taskPageSuccess) {
            log("进入任务界面失败，尝试重新从首页进入");
            
            // 先返回首页
            if (!returnToHomePage()) {
                log("无法返回首页，尝试重新启动闲鱼");
                launchApp("闲鱼");
                sleep(5000);
                
                if (!isInHomePage()) {
                    log("重新启动后仍不在首页，退出");
                    showErrorAndExit("无法进入任务界面");
                    return;
                }
            }
            
            // 再次尝试进入任务界面
            taskPageSuccess = enterTaskPage();
            if (!taskPageSuccess) {
                log("再次尝试进入任务界面失败，退出");
                showErrorAndExit("无法进入任务界面");
                return;
            }
        }

        // 步骤6: 首次进入任务界面，领取所有可领取的奖励
        log("=== 首次进入任务界面，领取所有可领取奖励 ===");
        if (!hasClaimedInitialRewards) {
            claimAllRewards();
            hasClaimedInitialRewards = true;
            sleep(2000);
        }

        // 步骤7: 确保在任务界面，然后执行所有任务
        log("=== 开始执行任务 ===");
        
        // 确保在任务界面
        if (!ensureInTaskPage()) {
            log("无法进入任务界面，退出");
            showErrorAndExit("无法进入任务界面");
            return;
        }
        
        // 执行所有任务
        let tasksCompleted = performAllTasks();
        
        if (tasksCompleted && isRunning) {
            // 步骤8: 任务完成后重新进入任务界面领取奖励
            log("=== 重新进入任务界面领取奖励 ===");
            if (!ensureInTaskPage()) {
                // 如果不在任务界面，尝试重新进入
                reenterTaskPageForRewards();
            }
            
            // 检查并领取所有奖励
            log("=== 检查并领取所有任务完成后的奖励 ===");
            claimAllRewards();
            
            // 步骤9: 所有任务完成后，再次进入任务列表领取剩余奖励
            log("=== 所有任务完成后，重新进入任务列表领取剩余奖励 ===");
            sleep(2000);
            
            // 尝试返回任务界面
            if (!returnToTaskPageAfterTask()) {
                log("返回任务界面失败，尝试重新进入");
                reenterTaskPageForRewards();
            }
            
            claimAllRewards();
            
            // 完成任务通知
            log("=== 任务完成 ===");
            showCompletionNotification();
        } else {
            log("=== 任务未完成或被中断 ===");
            showErrorAndExit("任务执行被中断或未完成");
        }
        
        log("=== 脚本执行结束 ===");
        
    } catch (e) {
        log("脚本执行出错: " + e);
        updateStatus("执行出错");
        // 出错后尽量回到任务界面领一次奖励，避免白跑
        try {
            if (ensureInTaskPage()) claimAllRewards();
        } catch (e2) {}
    }
    
    // 脚本结束后等待5秒关闭悬浮窗
    sleep(5000);
    closeFloatWindow();
}

// ===== 页面判断 =====

// 判断是否在首页
function isInHomePage() {
    let indicators = ["首页", "推荐", "关注", "新发", "省钱神券", "领红包", "神奇副业"];
    for (let indicator of indicators) {
        if (textContains(indicator).exists()) return true;
    }
    let signBtn = id("icon_entry_lottie").packageName(XIANYU_PKG).findOne(1000);
    return signBtn != null;
}

// 判断是否在签到页面
function isInSignPage() {
    let signIndicators = ["今日签到", "签到", "闲鱼币", "得股子赚闲鱼币", "赚骰子", "签到收益"];
    for (let indicator of signIndicators) {
        if (textContains(indicator).exists()) return true;
    }
    return false;
}

// 判断是否在任务页面
function isInTaskPage() {
    // 用精准关键词判断，避免其他含"任务"二字的页面误判
    let taskIndicators = ["去完成", "做任务赚骰子", "做任务赚闲鱼币", "做任务", "获得1个骰子", "领取奖励", "赚骰子", "继续浏览", "去浏览", "倒计时"];
    for (let indicator of taskIndicators) {
        if (textContains(indicator).exists()) return true;
    }
    return false;
}

// 检查是否有签到入口
function hasSignInEntry() {
    // 检查是否有签到动画控件
    let signBtn = id("icon_entry_lottie").packageName(XIANYU_PKG).findOne(2000);
    if (signBtn) {
        return true;
    }
    
    // 检查是否有"签到"文本
    if (textContains("签到").exists()) {
        return true;
    }
    
    // 检查是否有"赚骰子"等任务入口
    let taskElements = ["赚骰子", "得股子赚闲鱼币", "骰子", "扔骰子", "做任务", "任务中心", "每日任务", "赚闲鱼币"];
    for (let element of taskElements) {
        if (textContains(element).exists()) {
            return true;
        }
    }
    
    return false;
}

// ===== 导航辅助 =====

// 返回首页
function returnToHomePage() {
    log("尝试返回首页...");
    
    // 尝试多次返回直到在首页
    for (let i = 0; i < 10; i++) {
        if (isInHomePage()) {
            log("已返回首页");
            return true;
        }
        
        // 按返回前检查是否还在闲鱼内，避免退到桌面
        if (currentPackage() !== XIANYU_PKG) {
            launchApp("闲鱼");
            sleep(3000);
            continue;
        }
        
        back();
        sleep(2000);
        
        // 检查是否返回到首页
        if (isInHomePage()) {
            log("通过返回键返回到首页");
            return true;
        }
        
        // 尝试点击底部导航栏的"首页"
        if (clickByText("首页") || clickByText("推荐") || clickByText("关注")) {
            log("通过底部导航返回首页");
            sleep(2000);
            if (isInHomePage()) {
                return true;
            }
        }
    }
    
    log("多次尝试后仍无法返回首页");
    return false;
}

// 确保在任务界面
function ensureInTaskPage() {
    log("检查是否在任务界面...");
    
    // 检查当前是否在闲鱼
    if (currentPackage() !== XIANYU_PKG) {
        log("不在闲鱼应用内");
        isInXianyu = false;
        // 尝试返回闲鱼
        if (!returnToXianyu()) {
            log("返回闲鱼失败");
            return false;
        }
        isInXianyu = true;
    }
    
    // 检查是否在任务界面
    if (isInTaskPage()) {
        log("已在任务界面");
        return true;
    }
    
    // 不在任务界面，尝试重新进入
    log("不在任务界面，尝试重新进入");
    
    // 先返回上一级
    for (let i = 0; i < 3; i++) {
        back();
        sleep(1000);
        if (isInTaskPage()) return true;
    }
    
    // 检查是否在首页
    if (isInHomePage()) {
        log("已回到首页，重新进入任务界面");
        return enterTaskPage();
    }
    
    // 如果不在首页，尝试返回首页
    for (let i = 0; i < 5; i++) {
        // 避免按返回退出闲鱼
        if (currentPackage() !== XIANYU_PKG) {
            launchApp("闲鱼");
            sleep(3000);
        } else {
            back();
        }
        sleep(1000);
        if (isInTaskPage()) return true;
        if (isInHomePage()) {
            break;
        }
    }
    
    // 重新进入任务界面
    return enterTaskPage();
}

// 进入任务页面
function enterTaskPage() {
    log("查找任务入口...");
    sleep(3000);
    
    if (isInTaskPage()) {
        log("已在任务界面");
        return true;
    }
    
    // 精准入口优先，避免误点其他含"任务"二字的入口（如超级擦亮）
    let taskElements = ["赚闲鱼币", "赚骰子", "得股子赚闲鱼币", "闲鱼币", "扔骰子", "做任务", "任务中心", "每日任务"];
    for (let element of taskElements) {
        if (clickByTextContains(element)) {
            log(`点击${element}按钮`);
            sleep(3000);
            
            // 检查是否进入任务界面
            if (isInTaskPage()) {
                log("成功进入任务界面");
                return true;
            }
            
            // 点错页面时按返回键恢复，再试下一个入口
            back();
            sleep(2000);
        }
    }
    
    log("未找到任务入口");
    return false;
}

// 返回任务页面
function returnToTaskPage() {
    for (let i = 0; i < 5; i++) {
        if (isInTaskPage()) {
            log("已返回任务界面");
            return true;
        }
        back();
        sleep(2000);
    }
    log("返回任务界面失败");
    return false;
}

// 从任务返回任务列表（返回三次，逐次检查）
function returnToTaskPageAfterTask() {
    log("从任务返回任务列表...");
    
    // 第一次返回
    back();
    sleep(3000);
    
    // 检查是否在任务列表
    if (isInTaskPage()) {
        log("第一次返回后已在任务列表");
        return true;
    }
    
    // 第二次返回
    back();
    sleep(3000);
    
    // 检查是否在任务列表
    if (isInTaskPage()) {
        log("第二次返回后已在任务列表");
        return true;
    }
    
    // 检查是否在首页
    if (isInHomePage()) {
        log("返回后回到了首页，需要重新进入任务列表");
        // 尝试重新进入任务界面
        if (enterTaskPage()) {
            log("已重新进入任务列表");
            return true;
        } else {
            log("重新进入任务列表失败");
            return false;
        }
    }
    
    log("返回后不在任务列表也不在首页，尝试第三次返回");
    
    // 第三次返回
    back();
    sleep(3000);
    
    // 检查是否在任务列表
    if (isInTaskPage()) {
        log("第三次返回后已在任务列表");
        return true;
    }
    
    // 检查是否在首页
    if (isInHomePage()) {
        log("返回后回到了首页，需要重新进入任务列表");
        // 尝试重新进入任务界面
        if (enterTaskPage()) {
            log("已重新进入任务列表");
            return true;
        }
    }
    
    log("多次返回后仍不在任务列表");
    return false;
}

// 重新进入任务页面领取奖励
function reenterTaskPageForRewards() {
    log("重新进入任务界面...");
    for (let i = 0; i < 3; i++) {
        back();
        sleep(1000);
    }
    sleep(2000);
    return enterTaskPage();
}

// 返回到闲鱼
function returnToXianyu() {
    log("尝试返回闲鱼...");
    
    // 方法1: 尝试多次返回
    for (let i = 0; i < 10; i++) {
        if (currentPackage() === XIANYU_PKG) {
            log("已返回闲鱼");
            isInXianyu = true;
            return true;
        }
        
        back();
        sleep(2000);
    }
    
    // 方法2: 如果返回失败，重新启动闲鱼
    log("多次返回失败，重新启动闲鱼");
    launchApp("闲鱼");
    sleep(5000);
    
    // 检查是否成功启动闲鱼
    if (currentPackage() === XIANYU_PKG) {
        log("已重新启动闲鱼");
        isInXianyu = true;
        return true;
    }
    
    isInXianyu = false;
    return false;
}

// 打开闲鱼应用
function openXianyu() {
    log("启动闲鱼App...");
    try {
        let launched = launchApp("闲鱼");
        if (!launched) {
            log("启动闲鱼App失败");
            return false;
        }
        
        sleep(5000);
        for (let i = 0; i < 10; i++) {
            if (currentPackage() === XIANYU_PKG) {
                log("闲鱼App已启动");
                sleep(3000);
                return true;
            }
            sleep(1000);
        }
        log("闲鱼启动超时");
        return false;
    } catch (e) {
        log("打开闲鱼出错: " + e);
        return false;
    }
}

// 点击签到按钮
function clickSignInButton() {
    log("查找签到按钮...");
    
    let signBtn = id("icon_entry_lottie").packageName(XIANYU_PKG).findOne(2000);
    if (signBtn) {
        log("通过ID找到签到按钮");
        let bounds = signBtn.bounds();
        safeClickPoint(bounds.centerX(), bounds.centerY());
        sleep(3000);
        return true;
    }
    
    // 尝试点击固定的签到区域
    let fixedBounds = [36, 132, 144, 240];
    safeClickPoint(fixedBounds[0] + (fixedBounds[2] - fixedBounds[0]) / 2, 
                   fixedBounds[1] + (fixedBounds[3] - fixedBounds[1]) / 2);
    sleep(3000);
    
    if (isInSignPage()) {
        log("通过bounds点击进入签到界面");
        return true;
    }
    
    if (clickByText("签到")) {
        log("通过文本找到签到按钮");
        sleep(3000);
        return true;
    }
    
    log("未找到签到按钮");
    return false;
}

// ===== 任务执行 =====

// 执行所有任务（含列表下滑，直到做完所有任务）
function performAllTasks() {
    log("开始执行任务...");
    
    // 确保在任务界面
    if (!ensureInTaskPage()) {
        log("无法进入任务界面，无法执行任务");
        return false;
    }
    
    sleep(3000);
    
    // 先做完当前屏幕可见的任务
    performVisibleTasks();
    
    // 列表下方可能还有更多任务，向下滑动逐批完成，直到连续多次找不到新的任务
    let emptyRounds = 0;
    while (isRunning && emptyRounds < 3) {
        swipe(width / 2, height * 0.75, width / 2, height * 0.35, 600);
        sleep(2000);
        
        let moreButtons = text("去完成").find();
        if (moreButtons.length === 0) {
            emptyRounds++;
            continue;
        }
        emptyRounds = 0;
        log(`下滑后发现${moreButtons.length}个待做任务，继续执行`);
        performVisibleTasks();
    }
    
    if (isRunning) {
        log("所有任务执行完成");
        updateStatus("任务完成");
        return true;
    }
    
    return false;
}

// 执行当前可见的任务
function performVisibleTasks() {
    updateStatus("执行任务中");
    
    // 执行每个任务（上限40个，防止异常死循环）
    for (let i = 0; i < 40 && isRunning; i++) {
        // 每次循环都重新查找任务按钮，避免使用失效的旧控件
        let taskButtons = text("去完成").find();
        if (taskButtons.length === 0) {
            log("当前屏幕没有待做的任务");
            break;
        }
        
        // 列表缩短后按剩余任务继续
        if (i >= taskButtons.length) i = taskButtons.length - 1;
        
        // 获取任务描述
        let taskButton = taskButtons[i];
        let taskDesc = getTaskDescription(taskButton);
        
        log(`开始执行第${i + 1}个任务：${taskDesc}`);
        
        try {
            if (taskButton.clickable()) {
                // 点击任务按钮
                safeClick(taskButton);
                sleep(3000);
                
                // 检查并处理对话框（如"闲鱼想要打开淘宝"）
                if (checkAndHandleDialog()) {
                    log("已处理跳转对话框，任务可能未完成");
                    // 返回任务界面
                    returnToTaskPageAfterTask();
                    continue;
                }
                
                // 执行任务
                let taskSuccess = false;
                
                // 判断任务类型
                if (isBrowseTask(taskDesc)) {
                    taskSuccess = performBrowseTask(taskDesc);
                } else if (isSearchTask(taskDesc)) {
                    taskSuccess = performSearchTask(taskDesc);
                } else if (isJumpTask(taskDesc)) {
                    taskSuccess = performJumpTask(taskDesc);
                } else {
                    // 默认当作浏览任务
                    taskSuccess = performBrowseTask(taskDesc);
                }
                
                if (taskSuccess) {
                    log(`第${i + 1}个任务执行成功`);
                    
                    // 返回任务界面
                    if (!returnToTaskPageAfterTask()) {
                        log("返回任务界面失败，尝试重新进入");
                        if (!ensureInTaskPage()) {
                            log("重新进入任务界面失败，退出任务执行");
                            break;
                        }
                    }
                    
                    // 等待任务列表加载完成
                    sleep(3000);
                    
                    // 尝试领取当前任务的奖励
                    log("尝试领取当前任务的奖励");
                    claimAllRewards();
                    
                    // 防止点击过快
                    sleep(2000);
                    
                } else {
                    log(`第${i + 1}个任务执行失败`);
                    failedTasks.push({index: i, desc: taskDesc});
                    
                    // 返回任务界面
                    returnToTaskPageAfterTask();
                    
                    // 防止点击过快
                    sleep(2000);
                }
            }
        } catch (e) {
            // 单个任务出错不影响整体流程
            log(`第${i + 1}个任务执行出错: ${e}`);
            failedTasks.push({index: i, desc: taskDesc});
            returnToTaskPageAfterTask();
        }
    }
    
    // 如果有失败任务，尝试重试一次
    if (failedTasks.length > 0 && isRunning) {
        log(`有${failedTasks.length}个任务失败，尝试重试`);
        retryFailedTasks();
    }
    
    return isRunning;
}

// 获取任务描述
function getTaskDescription(taskButton) {
    try {
        let b = taskButton.bounds();
        
        // 在任务按钮上方寻找描述文本
        let searchTop = b.top - 100;
        if (searchTop < 0) searchTop = 0;
        
        let nearbyText = textMatches(/.*/).boundsInside(
            b.left - 200, searchTop, 
            b.right + 200, b.top
        ).find();
        
        for (let textElement of nearbyText) {
            let text = textElement.text();
            if (text && text.length > 0 && text !== "去完成" && !text.includes("+") && !text.match(/^\d+$/)) {
                return text;
            }
        }
        
        return "未知任务";
    } catch (e) {
        return "未知任务";
    }
}

// 判断是否是浏览任务
function isBrowseTask(taskDesc) {
    // 浏览任务的关键词
    let browseKeywords = [
        "浏览", "观看", "逛一逛", "看看", "查看",
        "继续浏览", "滑动浏览", "浏览指定", "去浏览",
        "浏览指定频道好物", "去浏览全新好物", "看视频奖励"
    ];
    
    for (let keyword of browseKeywords) {
        if (taskDesc.includes(keyword)) {
            return true;
        }
    }
    
    return false;
}

// 判断是否是搜索任务
function isSearchTask(taskDesc) {
    let searchKeywords = ["搜一搜", "搜索", "查找", "搜一搜推荐商品"];
    
    for (let keyword of searchKeywords) {
        if (taskDesc.includes(keyword)) {
            return true;
        }
    }
    
    return false;
}

// 判断是否是跳转任务
function isJumpTask(taskDesc) {
    let jumpKeywords = [
        "打开", "前往", "跳转", "进入", "去",
        "支付宝", "淘宝", "蚂蚁", "应用", "APP",
        "蚂蚁森林", "芭芭农场"
    ];
    
    for (let keyword of jumpKeywords) {
        if (taskDesc.includes(keyword)) {
            return true;
        }
    }
    
    return false;
}

// 执行浏览任务 - 只向下滑动
function performBrowseTask(taskDesc) {
    log(`执行浏览任务: ${taskDesc}`);
    
    // 等待页面加载
    sleep(3000);
    
    // 检查是否有"继续浏览"或倒计时
    let hasTimer = textContains("继续浏览").exists() || 
                   textContains("s获1个骰子").exists() || 
                   textContains("倒计时").exists();
    
    if (hasTimer) {
        log("检测到浏览倒计时任务");
        
        // 查找倒计时文本
        let timerText = "";
        if (textContains("继续浏览").exists()) {
            let element = textContains("继续浏览").findOne(2000);
            if (element) timerText = element.text();
        } else if (textContains("s获1个骰子").exists()) {
            let element = textContains("s获1个骰子").findOne(2000);
            if (element) timerText = element.text();
        } else if (textContains("倒计时").exists()) {
            let element = textContains("倒计时").findOne(2000);
            if (element) timerText = element.text();
        }
        
        log(`任务描述: ${timerText}`);
        
        // 提取倒计时秒数
        let seconds = 15; // 默认15秒
        let match = timerText.match(/(\d+)s/);
        if (match && match[1]) {
            seconds = parseInt(match[1]);
        }
        
        // 检查是否是视频任务
        if (taskDesc.includes("看视频奖励")) {
            seconds = 16; // 视频任务通常需要16秒
            log("检测到视频任务，设置浏览时间为16秒");
        }
        
        log(`需要浏览 ${seconds} 秒`);
        
        // 模拟人工滑动浏览 - 只向下滑动
        let startTime = new Date().getTime();
        let endTime = startTime + (seconds + 2) * 1000; // 额外加2秒
        
        let swipeCount = 0;
        
        while (new Date().getTime() < endTime && isRunning) {
            swipeCount++;
            
            // 只向下滑动
            let scrollDirection = 1; // 1表示向下
            
            // 滑动距离：300-700像素
            let scrollDistance = Math.floor(Math.random() * 400) + 300;
            
            // 滑动位置：中间区域
            let scrollX = Math.floor(Math.random() * (width - 400)) + 200;
            let startY = height * 0.4;
            let endY = startY + scrollDirection * scrollDistance;
            
            // 确保不超出屏幕
            if (endY < 100) endY = 100;
            if (endY > height - 100) endY = height - 100;
            
            // 执行滑动
            swipe(scrollX, startY, scrollX, endY, 500 + Math.random() * 300);
            
            log(`模拟向下滑动, 距离: ${scrollDistance}px, 第${swipeCount}次`);
            
            // 滑动后等待时间：1-3秒
            let waitTime = Math.floor(Math.random() * 2000) + 1000;
            
            sleep(waitTime);
            
            // 检查任务是否完成
            if (textContains("任务完成").exists() || 
                textContains("已完成").exists() ||
                textContains("完成观看").exists()) {
                log("检测到任务完成提示");
                break;
            }
            
            // 检查是否需要点击"继续浏览"按钮
            if (textContains("继续浏览").exists() && textContains("继续浏览").clickable()) {
                textContains("继续浏览").findOne().click();
                log("点击继续浏览按钮");
                sleep(1000);
            }
            
            // 检查是否有跳转对话框
            if (checkAndHandleDialog()) {
                log("处理了跳转对话框，继续浏览");
            }
        }
        
        // 等待2秒确保任务完成
        log("浏览完成，等待2秒...");
        sleep(2000);
        
    } else {
        // 其他浏览任务，简单处理
        log("简单浏览任务，等待16秒...");
        // 简单滑动几下，只向下滑动
        for (let i = 0; i < 5; i++) {
            let scrollX = Math.floor(Math.random() * (width - 400)) + 200;
            swipe(scrollX, height * 0.6, scrollX, height * 0.3, 500);
            log(`第${i + 1}次向下滑动`);
            sleep(2000);
        }
    }
    
    // 尝试返回
    if (!returnToTaskPageAfterTask()) {
        log("从浏览任务返回失败");
        return false;
    }
    
    return true;
}

// 执行搜索任务
function performSearchTask(taskDesc) {
    log(`执行搜索任务: ${taskDesc}`);
    
    // 等待页面加载
    sleep(4000);
    
    // 检查是否在搜索页面
    let inSearchPage = false;
    
    // 检查搜索页面特征
    if (textContains("搜索有福利").exists() || 
        textContains("历史搜索").exists() || 
        textContains("搜索发现").exists() ||
        textContains("搜索宝贝").exists()) {
        inSearchPage = true;
        log("在搜索页面");
    }
    
    if (inSearchPage) {
        // 方法1: 尝试点击一个历史搜索或搜索发现
        let clicked = false;
        
        // 查找所有可能的点击项
        let possibleItems = [];
        
        // 查找历史搜索项（通常有边框或特殊样式）
        let historyItems = textMatches(/^(?!搜索|历史搜索|搜索发现).{2,20}$/).find();
        for (let item of historyItems) {
            let text = item.text();
            if (text && text.length >= 2 && text.length <= 10 && 
                !text.includes("近一个月") && !text.includes("下单") && 
                !text.includes("点击") && !text.includes("曝光")) {
                possibleItems.push(item);
            }
        }
        
        // 如果没找到，尝试更宽泛的查找
        if (possibleItems.length === 0) {
            let allTexts = textMatches(/^[^0-9+\-×÷=<>(){}\[\]'"|\\/~`!@#$%^&*?,;:]{2,15}$/).find();
            for (let item of allTexts) {
                let text = item.text();
                if (text && text.length >= 2 && text.length <= 15) {
                    let b = item.bounds();
                    // 排除太小的元素
                    if (b.width() > 30 && b.height() > 20) {
                        possibleItems.push(item);
                    }
                }
            }
        }
        
        // 随机选择一个点击
        if (possibleItems.length > 0) {
            let randomIndex = Math.floor(Math.random() * possibleItems.length);
            let selectedItem = possibleItems[randomIndex];
            let text = selectedItem.text();
            let b = selectedItem.bounds();
            
            log(`随机点击搜索项: "${text}", 坐标: (${b.centerX()}, ${b.centerY()})`);
            safeClickPoint(b.centerX(), b.centerY());
            clicked = true;
            sleep(3000);
        }
        
        if (!clicked) {
            // 如果没找到合适的搜索项，点击屏幕中间下方区域（通常是历史搜索区域）
            log("未找到合适搜索项，点击屏幕中间下方区域");
            click(width / 2, height * 0.6);
            sleep(3000);
        }
    } else {
        log("不在搜索页面，可能已进入搜索结果页");
    }
    
    // 模拟浏览搜索结果15-16秒
    log("模拟浏览搜索结果15-16秒...");
    let startTime = new Date().getTime();
    let endTime = startTime + 16000; // 16秒
    
    let swipeCount = 0;
    
    while (new Date().getTime() < endTime && isRunning) {
        swipeCount++;
        
        // 只向下滑动
        let scrollDistance = Math.floor(Math.random() * 400) + 300; // 300-700像素
        let scrollX = Math.floor(Math.random() * (width - 400)) + 200;
        let startY = height * 0.6;
        let endY = startY - scrollDistance; // 向下滑动
        
        // 确保不超出屏幕
        if (endY < 100) endY = 100;
        
        swipe(scrollX, startY, scrollX, endY, 500 + Math.random() * 300);
        log(`第${swipeCount}次向下滑动浏览搜索结果`);
        
        // 等待1-3秒
        sleep(1000 + Math.random() * 2000);
        
        // 检查是否有跳转对话框
        if (checkAndHandleDialog()) {
            log("处理了跳转对话框，继续浏览");
        }
        
        // 检查任务是否完成
        if (textContains("任务完成").exists() || 
            textContains("已完成").exists() ||
            textContains("完成观看").exists()) {
            log("检测到任务完成提示");
            break;
        }
    }
    
    log("搜索浏览完成，准备返回");
    
    // 返回逻辑：返回两次，然后检查是否在任务列表
    return returnFromSearchTask();
}

// 从搜索任务返回
function returnFromSearchTask() {
    log("从搜索任务返回任务列表...");
    
    // 第一次返回
    back();
    sleep(3000);
    
    // 检查是否在任务列表
    if (isInTaskPage()) {
        log("第一次返回后已在任务列表");
        return true;
    }
    
    // 第二次返回
    back();
    sleep(3000);
    
    // 检查是否在任务列表
    if (isInTaskPage()) {
        log("第二次返回后已在任务列表");
        return true;
    }
    
    // 检查是否在首页
    if (isInHomePage()) {
        log("返回后回到了首页，需要重新进入任务列表");
        // 尝试重新进入任务界面
        if (enterTaskPage()) {
            log("已重新进入任务列表");
            return true;
        } else {
            log("重新进入任务列表失败");
            return false;
        }
    }
    
    log("返回后不在任务列表也不在首页，尝试第三次返回");
    
    // 第三次返回
    back();
    sleep(3000);
    
    // 检查是否在任务列表
    if (isInTaskPage()) {
        log("第三次返回后已在任务列表");
        return true;
    }
    
    // 检查是否在首页
    if (isInHomePage()) {
        log("返回后回到了首页，需要重新进入任务列表");
        // 尝试重新进入任务界面
        if (enterTaskPage()) {
            log("已重新进入任务列表");
            return true;
        }
    }
    
    log("多次返回后仍不在任务列表");
    return false;
}

// 执行跳转任务 - 处理打开其他应用的对话框
function performJumpTask(taskDesc) {
    log(`执行跳转任务: ${taskDesc}`);
    
    // 等待页面加载
    sleep(3000);
    
    // 检查是否有"打开淘宝"等对话框
    if (checkAndHandleDialog()) {
        log("已处理跳转对话框");
        
        // 返回任务界面
        back();
        sleep(2000);
        return true;
    }
    
    // 检查是否跳转到了其他应用
    let currentPackageName = currentPackage();
    if (currentPackageName !== XIANYU_PKG) {
        log(`检测到跳转到其他应用: ${currentPackageName}`);
        
        // 等待几秒
        sleep(3000);
        
        // 尝试返回闲鱼
        if (returnToXianyu()) {
            log("已成功返回闲鱼");
            return true;
        } else {
            log("返回闲鱼失败");
            return false;
        }
    }
    
    // 如果没有跳转，检查是否有"打开"按钮可以点击
    let openButtons = textContains("打开").find();
    if (openButtons.length > 0) {
        for (let button of openButtons) {
            if (button.clickable()) {
                log("点击打开按钮");
                button.click();
                sleep(3000);
                
                // 检查是否跳转成功
                if (currentPackage() !== XIANYU_PKG) {
                    log("跳转到其他应用成功");
                    
                    // 等待3秒
                    sleep(3000);
                    
                    // 返回闲鱼
                    return returnToXianyu();
                }
                break;
            }
        }
    }
    
    // 简单任务，等待后返回
    log("未检测到跳转，等待5秒后返回");
    sleep(5000);
    
    // 尝试返回
    back();
    sleep(2000);
    
    return true;
}

// 检查并处理对话框 - 遇到跳转对话框立即点击取消
function checkAndHandleDialog() {
    // 检查是否有打开其他应用的对话框（如"闲鱼想要打开淘宝"）
    if (textContains("想要打开").exists() && (textContains("取消").exists() || textContains("打开").exists())) {
        log("检测到打开其他应用的对话框，立即点击取消避免跳转");
        
        // 优先点击取消，避免跳转
        if (textContains("取消").exists()) {
            clickByText("取消");
            log("已点击取消，避免跳转到其他应用");
            sleep(2000);
            return true;
        }
        
        // 如果没有取消按钮，点击允许/打开
        if (textContains("允许").exists()) {
            clickByText("允许");
            log("已点击允许");
            sleep(2000);
            return true;
        }
        
        if (textContains("打开").exists()) {
            clickByText("打开");
            log("已点击打开");
            sleep(2000);
            return true;
        }
    }
    
    // 检查其他类型的对话框
    if (textContains("去支付宝").exists() || textContains("去淘宝").exists()) {
        log("检测到跳转提示");
        
        // 点击取消按钮
        if (textContains("取消").exists()) {
            clickByText("取消");
            log("已点击取消，避免跳转");
            sleep(3000);
            return true;
        }
    }
    
    return false;
}

// 重试失败的任务
function retryFailedTasks() {
    log(`开始重试${failedTasks.length}个失败任务`);
    
    // 先确保在任务界面
    if (!ensureInTaskPage()) {
        log("无法进入任务界面，无法重试失败任务");
        return;
    }
    
    updateStatus("重试失败任务");
    
    // 重试每个失败的任务（最多重试一轮）
    for (let round = 0; round < failedTasks.length && isRunning; round++) {
        let failedTask = failedTasks[0]; // 每次都取第一个失败任务
        log(`重试任务：${failedTask.desc}`);
        
        // 查找对应的任务按钮，按描述匹配
        let taskButtons = text("去完成").find();
        let matched = false;
        
        for (let j = 0; j < taskButtons.length; j++) {
            let desc = getTaskDescription(taskButtons[j]);
            if (desc === failedTask.desc) {
                let taskButton = taskButtons[j];
                
                if (taskButton && taskButton.clickable()) {
                    taskButton.click();
                    sleep(3000);
                    
                    // 检查并处理对话框
                    if (checkAndHandleDialog()) {
                        log("已处理跳转对话框");
                        // 返回任务界面
                        returnToTaskPageAfterTask();
                        break;
                    }
                    
                    // 执行任务
                    let taskSuccess = false;
                    
                    if (isBrowseTask(failedTask.desc)) {
                        taskSuccess = performBrowseTask(failedTask.desc);
                    } else if (isSearchTask(failedTask.desc)) {
                        taskSuccess = performSearchTask(failedTask.desc);
                    } else if (isJumpTask(failedTask.desc)) {
                        taskSuccess = performJumpTask(failedTask.desc);
                    } else {
                        taskSuccess = performBrowseTask(failedTask.desc);
                    }
                    
                    if (taskSuccess) {
                        log(`重试任务成功：${failedTask.desc}`);
                        
                        // 返回任务界面
                        returnToTaskPageAfterTask();
                        
                        // 尝试领取奖励
                        claimAllRewards();
                        
                        // 从失败列表中移除
                        failedTasks.shift();
                        matched = true;
                    }
                }
                break;
            }
        }
        
        // 没在当前列表找到该任务（可能已完成或不在屏幕上），跳过它
        if (!matched && failedTasks.length > 0) {
            let skipped = failedTasks.shift();
            log(`跳过无法重试的任务：${skipped.desc}`);
        }
        
        // 刷新任务列表
        sleep(2000);
    }
    
    if (failedTasks.length > 0) {
        log(`仍有${failedTasks.length}个任务失败，需要手动处理`);
        failedTasks.forEach(task => {
            log(`失败任务: ${task.desc}`);
        });
    }
}

// 领取所有奖励
function claimAllRewards() {
    log("开始检查并领取所有奖励...");
    let rewardButtons = text("领取奖励").find();
    log(`找到${rewardButtons.length}个可领取奖励`);
    
    if (rewardButtons.length === 0) {
        return;
    }
    
    // 点击上限，防止列表刷新导致的死循环
    let maxClicks = 20;
    let clicked = 0;
    
    while (isRunning && clicked < maxClicks) {
        rewardButtons = text("领取奖励").find();
        if (rewardButtons.length === 0) break;
        
        let button = rewardButtons[0];
        if (button.clickable()) {
            button.click();
            clicked++;
            log(`正在领取第${clicked}个奖励`);
            sleep(2000);
            
            let waitTime = 0;
            while (textContains("领取中").exists() && waitTime < 5000) {
                sleep(500);
                waitTime += 500;
            }
            
            sleep(1000);
        } else {
            break;
        }
    }
    log("所有奖励领取完成");
}

// ===== 点击工具 =====

// 安全点击函数，防止点击过快
function safeClick(element) {
    let currentTime = new Date().getTime();
    if (currentTime - lastClickTime < 1000) {
        sleep(1000);
    }
    try {
        element.click();
    } catch (e) {
        // 控件点击失败时按坐标兜底
        try {
            let b = element.bounds();
            click(b.centerX(), b.centerY());
        } catch (e2) {}
    }
    lastClickTime = new Date().getTime();
}

// 安全点击坐标
function safeClickPoint(x, y) {
    let currentTime = new Date().getTime();
    if (currentTime - lastClickTime < 1000) {
        sleep(1000);
    }
    click(x, y);
    lastClickTime = new Date().getTime();
    log(`点击坐标: (${x}, ${y})`);
}

// 通过文本点击
function clickByText(textToClick) {
    let element = text(textToClick).findOne(2000);
    if (element) {
        return clickNodeSmart(element, textToClick);
    }
    return false;
}

// 通过包含文本点击
function clickByTextContains(textToClick) {
    let element = textContains(textToClick).findOne(2000);
    if (element) {
        return clickNodeSmart(element, textToClick);
    }
    return false;
}

// 智能点击节点：可点击直接点，否则向上找可点击父节点，最后按中心坐标点
function clickNodeSmart(node, name) {
    let target = node;
    for (let i = 0; i < 5 && target; i++) {
        if (target.clickable()) {
            safeClick(target);
            log(`已点击: ${name}`);
            return true;
        }
        target = target.parent();
    }
    // 控件不可点击时，直接按中心坐标点（兼容不可点击的文本入口）
    let b = node.bounds();
    safeClickPoint(b.centerX(), b.centerY());
    log(`已按坐标点击: ${name} (${b.centerX()}, ${b.centerY()})`);
    return true;
}

// ===== 悬浮窗与日志 =====

// 初始化悬浮窗
function initFloatWindow() {
    try {
        floatWindow = floaty.rawWindow(
            <frame gravity="center" bg="#88000000">
                <vertical padding="5" bg="#55000000">
                    <horizontal bg="#333333" padding="5">
                        <text id="title" text="闲鱼任务日志" textColor="#FFFFFF" textSize="14" marginLeft="5" layout_weight="1"/>
                        <button id="closeBtn" text="×" textSize="18" textColor="#FF4444" w="35" h="35" marginRight="5"/>
                    </horizontal>
                    <scroll id="scrollView" bg="#22000000" h="*" w="*">
                        <text id="logContent" text="初始化中..." textColor="#FFFFFF" textSize="12" padding="5" lineHeight="1.2"/>
                    </scroll>
                    <horizontal bg="#444444" padding="5" h="30">
                        <text id="status" text="准备中..." textColor="#FFFF00" textSize="10" marginLeft="5" layout_weight="1"/>
                        <text id="time" text="" textColor="#AAAAAA" textSize="10" marginRight="5"/>
                    </horizontal>
                </vertical>
            </frame>
        );
        
        let windowWidth = Math.min(450, width * 0.7);
        let windowHeight = Math.min(400, height * 0.35);
        floatWindow.setPosition(10, 120);
        floatWindow.setSize(windowWidth, windowHeight);
        
        let downX, downY, windowX, windowY;
        floatWindow.title.setOnTouchListener(function(view, event) {
            switch(event.getAction()) {
                case event.ACTION_DOWN:
                    downX = event.getRawX();
                    downY = event.getRawY();
                    windowX = floatWindow.getX();
                    windowY = floatWindow.getY();
                    break;
                case event.ACTION_MOVE:
                    let dx = event.getRawX() - downX;
                    let dy = event.getRawY() - downY;
                    floatWindow.setPosition(windowX + dx, windowY + dy);
                    break;
            }
            return true;
        });
        
        floatWindow.closeBtn.on("click", () => {
            ui.run(() => {
                log("用户手动停止脚本");
                isRunning = false;
                floatWindow.close();
                exit();
            });
        });
        
        updateTime();
        setInterval(() => {
            updateTime();
        }, 1000);
        // 每秒更新一次
        log("悬浮窗初始化成功");
        
    } catch (e) {
        console.error("创建悬浮窗失败:", e);
        toast("悬浮窗创建失败，但脚本将继续运行");
    }
}

// 日志函数，包含详细的时间戳（时分秒）
function log(message) {
    // 获取当前时间，包含秒数
    let now = new Date();
    let hours = now.getHours().toString().padStart(2, '0');
    let minutes = now.getMinutes().toString().padStart(2, '0');
    let seconds = now.getSeconds().toString().padStart(2, '0');
    let timeStr = `${hours}:${minutes}:${seconds}`;
    
    let fullMessage = `[${timeStr}] ${message}`;
    
    console.log(fullMessage);
    
    // 电脑端实时同步：追加到固定日志文件，供 watch_log.ps1 读取
    try { files.append(LOG_FILE, fullMessage + "\n"); } catch (e) {}
    
    if (floatWindow && floatWindow.logContent) {
        ui.run(() => {
            let currentText = floatWindow.logContent.getText();
            if (currentText && currentText.trim().length > 0) {
                floatWindow.logContent.setText(currentText + "\n" + fullMessage);
            } else {
                floatWindow.logContent.setText(fullMessage);
            }
            
            setTimeout(() => {
                ui.run(() => {
                    if (floatWindow.scrollView) {
                        let scrollView = floatWindow.scrollView;
                        let contentHeight = floatWindow.logContent.getHeight();
                        let scrollHeight = scrollView.getHeight();
                        if (contentHeight > scrollHeight) {
                            scrollView.scrollTo(0, contentHeight - scrollHeight);
                        }
                    }
                });
            }, 100);
        });
    }
}

// 更新悬浮窗时间显示
function updateTime() {
    if (floatWindow && floatWindow.time) {
        ui.run(() => {
            // 获取当前时间并格式化为"HH:mm:ss"格式
            let now = new Date();
            let hours = now.getHours().toString().padStart(2, '0');
            let minutes = now.getMinutes().toString().padStart(2, '0');
            let seconds = now.getSeconds().toString().padStart(2, '0');
            let timeStr = hours + ':' + minutes + ':' + seconds;
            floatWindow.time.setText(timeStr);
        });
    }
}

// 更新状态
function updateStatus(status) {
    if (floatWindow && floatWindow.status) {
        ui.run(() => {
            floatWindow.status.setText(status);
        });
    }
}

// 关闭悬浮窗
function closeFloatWindow() {
    if (floatWindow) {
        ui.run(() => {
            floatWindow.close();
        });
    }
}

// 显示任务完成通知
function showCompletionNotification() {
    log("显示任务完成通知");
    updateStatus("任务完成");
    dialogs.alert("闲鱼任务完成", "所有签到和任务已完成！\n\n完成时间: " + new Date().toLocaleString());
    sleep(5000);
}

// 显示错误并退出
function showErrorAndExit(errorMessage) {
    log(errorMessage);
    updateStatus("执行失败");
    dialogs.alert("脚本执行失败", errorMessage);
    sleep(3000);
    closeFloatWindow();
}

// 启动脚本
main();
