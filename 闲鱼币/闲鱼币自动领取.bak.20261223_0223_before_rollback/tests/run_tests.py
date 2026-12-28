#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
闲鱼币自动领取 - PC 端测试运行器

用法：
    python tests/run_tests.py

功能：
    1. 用 esprima 对所有 .js 做语法检查（自动剥离 AutoJs XML 字面量）；
    2. 用 quickjs 加载 mock_autojs.js + test_logic.js，执行单元/集成测试。
"""
import os
import re
import sys

BASE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(BASE)

try:
    import esprima
    import quickjs
except ImportError as e:
    print("缺少依赖: %s" % e)
    print("请运行: python -m pip install esprima quickjs")
    sys.exit(2)


def strip_xml(src):
    """AutoJs XML 字面量不是标准 JS，语法检查/quickjs 前替换为 null。
    支持嵌套标签：从匹配的开标签开始，按栈深度找到配对的闭标签。"""
    tag_re = re.compile(r"<(/?)([A-Za-z][\w.-]*)\b[^>]*?(/?)>")
    out = []
    i = 0
    while True:
        m = tag_re.search(src, i)
        if not m:
            out.append(src[i:])
            break
        out.append(src[i:m.start()])
        if m.group(2) not in ("frame", "vertical", "horizontal", "text", "button", "scroll", "progressbar", "checkbox", "input"):
            out.append(m.group(0))
            i = m.end()
            continue
        if m.group(1) == "/" or m.group(3) == "/":
            # 孤立的闭合/自闭合标签，写法异常，直接保留（esprima 会报错）
            out.append(m.group(0))
            i = m.end()
            continue
        depth = 1
        pos = m.end()
        while depth > 0:
            nxt = tag_re.search(src, pos)
            if not nxt:
                break
            if nxt.group(1) == "/":
                depth -= 1
            elif nxt.group(3) != "/":
                depth += 1
            pos = nxt.end()
        out.append("null")
        i = pos
    return "".join(out)


def collect_js():
    files = []
    for dirpath, _, names in os.walk(ROOT):
        # 跳过日志目录
        if "logs" in dirpath:
            continue
        for n in names:
            if n.endswith(".js"):
                files.append(os.path.join(dirpath, n))
    return sorted(files)


def syntax_check():
    print("=" * 60)
    print("1) 语法检查 (esprima)")
    print("=" * 60)
    failed = 0
    for f in collect_js():
        rel = os.path.relpath(f, ROOT)
        try:
            with open(f, "r", encoding="utf-8") as fh:
                src = strip_xml(fh.read())
            esprima.parseScript(src, {"tolerant": False})
            print("  OK   %s" % rel)
        except Exception as e:
            failed += 1
            print("  FAIL %s -> %s" % (rel, e))
    print("语法检查: %d 通过, %d 失败" % (len(collect_js()) - failed, failed))
    return failed


def normalize(path):
    p = path.replace("\\", "/")
    while p.startswith("./") or p.startswith("../"):
        p = p[2:] if p.startswith("./") else p[3:]
    return p


def run_js_tests():
    print("")
    print("=" * 60)
    print("2) 逻辑测试 (quickjs + mock AutoJs)")
    print("=" * 60)

    sources = {}
    for f in collect_js():
        rel = normalize(os.path.relpath(f, ROOT)).replace("\\", "/")
        with open(f, "r", encoding="utf-8") as fh:
            sources[rel] = strip_xml(fh.read())

    ctx = quickjs.Context()
    output = []

    def py_print(*args):
        output.append(" ".join(str(a) for a in args))

    def py_log(s):
        output.append(str(s))

    ctx.add_callable("print", py_print)
    ctx.add_callable("__pyconsole_log", py_log)
    ctx.eval("var console = { log: function(s){ __pyconsole_log(s); } };")

    cache = {}

    def py_require(path):
        key = normalize(str(path)).replace("\\", "/")
        if key in cache:
            return cache[key]
        if key not in sources:
            # 返回 null 而不是抛异常：quickjs 中 Python 异常不可被 JS try/catch 捕获
            return None
        src = sources[key]
        wrapped = (
            "(function(){ var module={exports:{}}; var exports=module.exports;\n"
            + src + "\n; return module.exports; })()"
        )
        try:
            val = ctx.eval(wrapped)
        except Exception as e:
            import traceback
            output.append("MODULE LOAD ERROR %s: %s" % (key, e))
            traceback.print_exc()
            raise
        cache[key] = val
        return val

    ctx.add_callable("__pyrequire", py_require)
    ctx.eval("var require = function(p){ return __pyrequire(p); };")

    # 加载 mock 与测试
    mock_src = open(os.path.join(BASE, "mock_autojs.js"), "r", encoding="utf-8").read()
    ctx.eval(mock_src)
    test_files = ["test_logic.js", "test_taskloop.js", "test_recognition.js", "test_configcenter.js", "test_popupcloser.js", "test_status.js", "test_thirdparty_exit.js", "test_navguard.js", "test_swipeguard.js"]
    try:
        for tf in test_files:
            test_src = open(os.path.join(BASE, tf), "r", encoding="utf-8").read()
            ctx.eval(test_src)
    except Exception as e:
        output.append("TEST EXCEPTION: %s" % e)
        for line in output:
            print("  " + line)
        return 1

    for line in output:
        print("  " + line)

    fails = [l for l in output if l.startswith("FAIL") or "TEST EXCEPTION" in l]
    return 1 if fails else 0


def main():
    s = syntax_check()
    t = run_js_tests()
    print("")
    print("=" * 60)
    if s == 0 and t == 0:
        print("全部检查通过 ✅")
        return 0
    print("存在失败项 ❌ (语法=%d, 测试=%d)" % (s, t))
    return 1


if __name__ == "__main__":
    sys.exit(main())
