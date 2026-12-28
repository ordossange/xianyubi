/**
 * 通用函数：sleep / 随机 / 设备信息 / 保活
 */
function CommonFunction(runtime, global) {
    var self = this;

    this.sleep = function (ms, jitter) {
        var t = ms || 800;
        if (jitter) t += Math.floor(Math.random() * jitter);
        try { sleep(t); } catch (e) {
            // 测试环境无 sleep：忙等一小段，避免死循环
            var end = Date.now() + Math.min(t, 50);
            while (Date.now() < end) {}
        }
    };

    this.randomBetween = function (a, b) {
        return Math.floor(a + Math.random() * (b - a));
    };

    this.randomPick = function (arr) {
        if (!arr || !arr.length) return null;
        return arr[Math.floor(Math.random() * arr.length)];
    };

    this.deviceWidth = function () {
        try { return device.width; } catch (e) { return 1080; }
    };

    this.deviceHeight = function () {
        try { return device.height; } catch (e) { return 2376; }
    };

    this.sdkInt = function () {
        try {
            if (typeof device.sdkInt === 'number') return device.sdkInt;
            if (typeof device.getSdkVersion === 'function') return parseInt(device.getSdkVersion(), 10);
            if (typeof device.sdkVersion === 'string') return parseInt(device.sdkVersion, 10);
        } catch (e) {}
        return 0; // 未知
    };

    this.keepAliveTick = function (cfg) {
        if (!cfg || !cfg.keepAlive || cfg.keepAlive.wakeup === false) return;
        try { device.wakeUp(); } catch (e) {}
    };

    this.isPortrait = function () {
        return self.deviceWidth() <= self.deviceHeight();
    };
}

module.exports = function (runtime, global) { return new CommonFunction(runtime, global); };
