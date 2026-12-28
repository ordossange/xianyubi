/**
 * 每日签到 - 独立脚本（增量，可单独设置定时任务）
 * 只执行签到 + 每日领取，不进入任务列表循环。
 * 复用现有 XianyuCoinRunner.doSign()/dailyClaim()，不改动现有代码。
 */
"ui";

var executor = null;
try {
    executor = require('../core/MainExecutor.js')(runtime, global);
    var log = executor.getLog();
    log.info('=== 独立脚本：每日签到 ===');

    // 启动闲鱼并确保前台（复用 Runner 的导航逻辑）
    var runner = executor.getRunner();
    runner.openApp();
    if (!runner.gotoCoinCenter()) {
        log.warn('未能进入币中心，签到中止');
        toast('未能进入币中心');
    } else {
        runner.doSign();
        runner.dailyClaim();
        log.info('签到完成');
        toast('每日签到完成');
    }
} catch (e) {
    if (executor) executor.getLog().printException(e, '签到异常');
    else console.log('签到异常: ' + e);
    toast('签到异常: ' + e);
}
