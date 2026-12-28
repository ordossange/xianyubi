/**
 * 闲鱼币主任务 - 独立脚本（增量，可单独设置定时任务）
 * 完整执行：进入任务列表 -> 循环执行 -> 领奖
 * 复用 MainExecutor，行为与 main.js「开始」完全一致。
 */
"ui";

var executor = null;
try {
    executor = require('../core/MainExecutor.js')(runtime, global);
    executor.getLog().info('=== 独立脚本：闲鱼币主任务 ===');
    var ok = executor.exec();
    executor.getLog().info('主任务结束: ' + ok);
    toast('闲鱼币主任务完成: ' + ok);
} catch (e) {
    if (executor) executor.getLog().printException(e, '主任务异常');
    else console.log('主任务异常: ' + e);
    toast('主任务异常: ' + e);
}
