/**
 * 二次补领 - 独立脚本（当天已执行过主任务后，再次进入任务列表补领）
 *
 * 与 main.js 的 forceBtn 等价，但可单独设置定时任务或在 AutoJs6 中手动触发。
 * 复用现有 MainExecutor，不改动任何现有路径。
 */
"ui";

var executor = null;
try {
    executor = require('../core/MainExecutor.js')(runtime, global);
    var scheduler = executor.getScheduler();
    // 绕过每日一次锁（仅本次）
    scheduler.allowRerun();
    executor.getLog().info('=== 二次补领启动 ===');
    var ok = executor.exec();
    executor.getLog().info('二次补领结束: ' + ok);
    toast('二次补领完成: ' + ok);
} catch (e) {
    if (executor) executor.getLog().printException(e, '二次补领异常');
    else console.log('二次补领异常: ' + e);
    toast('二次补领异常: ' + e);
}
