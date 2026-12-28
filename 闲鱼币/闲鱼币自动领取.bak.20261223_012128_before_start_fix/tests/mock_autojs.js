/**
 * AutoJs6 API 模拟层（仅供 tests/run_tests.py 在 quickjs 中运行）
 * 提供可控的 UI 状态，使业务逻辑可在 PC 上做单元/集成测试。
 */
var runtime = {};
var global = (typeof globalThis !== 'undefined') ? globalThis : this;

var __mock = {
    width: 1080,
    height: 2376,
    sdk: 29,
    package: 'com.taobao.idlefish',
    activity: 'com.taobao.fleamarket.HomeActivity',
    nodes: [],
    redButtons: [],
    clicks: [],
    swipes: [],
    backs: 0,
    shellCalls: [],
    files: {},
    store: {},
    pixelFn: null,
    captureOK: true,
};

/* ---------- 设备 ---------- */
var device = {
    get width() { return __mock.width; },
    get height() { return __mock.height; },
    get sdkInt() { return __mock.sdk; },
    getCurrentActivity: function () { return __mock.activity; },
    getCurrentPackageName: function () { return __mock.package; },
    wakeUp: function () {},
};
function currentPackage() { return __mock.package; }
function packageName(p) {
    return {
        text: function () {
            return { findOnce: function () { return null; } };
        },
    };
}

/* ---------- 控件节点 ---------- */
function __mkNode(o) {
    return {
        text: function () { return o.t || ''; },
        desc: function () { return o.d || ''; },
        id: function () { return o.id || ''; },
        className: function () { return o.cls || 'android.widget.TextView'; },
        clickable: function () { return o.clickable === true; },
        clickableValue: o.clickable === true,
        bounds: function () {
            var b = o.bounds || [0, 0, 0, 0];
            return {
                left: b[0], top: b[1], right: b[2], bottom: b[3],
                width: function () { return b[2] - b[0]; },
                height: function () { return b[3] - b[1]; },
                centerX: function () { return (b[0] + b[2]) / 2; },
                centerY: function () { return (b[1] + b[3]) / 2; },
            };
        },
        click: function () { __mock.clicks.push({ node: o.t || o.d || o.id }); return true; },
        exists: function () { return true; },
        waitForGone: function () { return true; },
    };
}

function __list(arr) {
    return {
        size: function () { return arr.length; },
        get: function (i) { return arr[i]; },
    };
}

function __selector(pred) {
    var clickableOnly = false;
    var sel = {
        findOnce: function () {
            for (var i = 0; i < __mock.nodes.length; i++) {
                if (pred(__mock.nodes[i]) && (!clickableOnly || __mock.nodes[i].clickableValue)) return __mock.nodes[i];
            }
            return null;
        },
        find: function () {
            var arr = [];
            for (var i = 0; i < __mock.nodes.length; i++) {
                if (pred(__mock.nodes[i]) && (!clickableOnly || __mock.nodes[i].clickableValue)) arr.push(__mock.nodes[i]);
            }
            return __list(arr);
        },
        clickable: function (v) { clickableOnly = v !== false; return sel; },
        text: function (kw) { return __selector(function (n) { return n.text() === kw; }); },
    };
    return sel;
}

function text(kw) { return __selector(function (n) { return n.text() === kw; }); }
function textContains(kw) { return __selector(function (n) { return n.text().indexOf(kw) >= 0; }); }
function desc(kw) { return __selector(function (n) { return n.desc() === kw; }); }
function descContains(kw) { return __selector(function (n) { return n.desc().indexOf(kw) >= 0; }); }
function id(s) { return __selector(function (n) { return n.id() === s; }); }
function selector() { return { find: function () { return __list(__mock.nodes.slice()); } }; }

/* ---------- 输入 ---------- */
function click(x, y) { __mock.clicks.push({ x: x, y: y }); }
function swipe(x1, y1, x2, y2, d) { __mock.swipes.push([x1, y1, x2, y2, d]); }
function back() { __mock.backs++; }
function home() { __mock.backs++; }
function sleep(ms) {} // 测试中不真实等待
function shell(cmd) { __mock.shellCalls.push(cmd); return { code: 0, result: '' }; }

var app = { launch: function (p) { __mock.package = p; } };

/* ---------- 线程 ---------- */
var threads = {
    start: function (fn) {
        // 测试环境同步执行，守候线程会立即结束（通过 state.done）
        try { fn(); } catch (e) {}
        return { interrupt: function () {}, isAlive: function () { return false; } };
    },
    interrupt: function () {},
};

/* ---------- 图像 ---------- */
var images = {
    captureScreen: function () {
        if (!__mock.captureOK) return null;
        return {
            getWidth: function () { return __mock.width; },
            getHeight: function () { return __mock.height; },
            getPixel: function (x, y) {
                if (__mock.pixelFn) return __mock.pixelFn(x, y);
                return 0xffffffff;
            },
            recycle: function () {},
        };
    },
    requestScreenCapture: function () { return true; },
};

/* ---------- 悬浮窗 / UI ---------- */
var floaty = {
    window: function () {
        var w = {
            txt: { setText: function () {} },
            setAdjustEnabled: function () {},
            getWidth: function () { return 150; },
            getHeight: function () { return 40; },
            setPosition: function () {},
            close: function () {},
        };
        return w;
    },
};

var ui = {
    layout: function () {},
    run: function (fn) { try { fn(); } catch (e) {} },
};

/* ---------- 文件 / 存储 ---------- */
var files = {
    exists: function (p) { return Object.prototype.hasOwnProperty.call(__mock.files, p); },
    append: function (p, s) { __mock.files[p] = (__mock.files[p] || '') + s; },
    read: function (p) { return __mock.files[p] || ''; },
    write: function (p, s) { __mock.files[p] = s; },
    copy: function (a, b) { __mock.files[b] = __mock.files[a] || ''; },
};

var storages = {
    create: function () {
        return {
            get: function (k, d) { return Object.prototype.hasOwnProperty.call(__mock.store, k) ? __mock.store[k] : d; },
            put: function (k, v) { __mock.store[k] = v; },
            remove: function (k) { delete __mock.store[k]; },
        };
    },
};

/* ---------- 其他 ---------- */
var dialogs = { rawInput: function () { return null; } };
function toast(s) {}
function setClipboard(s) {}
function setTimeout(fn, ms) {}
function setInterval(fn, ms) {}
function requestScreenCapture() { return true; }

/* console 由 python 注入，这里确保存在 */
if (typeof console === 'undefined') {
    var console = { log: function () {} };
}
