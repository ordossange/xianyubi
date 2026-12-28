#!/usr/bin/env python3
"""potato-verify: 逐项核验 ACCEPTANCE.md 的自动化部分。"""
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEST_RUNNER = os.path.join(ROOT, 'tests', 'run_tests.py')


def main():
    results = []
    # 1) 全量测试（覆盖验收项 1-7 中可自动化的部分）
    try:
        p = subprocess.run([sys.executable, TEST_RUNNER], cwd=ROOT,
                           capture_output=True, text=True, timeout=120)
        out = p.stdout
        syntax_ok = '语法检查' in out and '失败' not in out.split('语法检查')[1].split('\n')[0]
        logic_ok = p.returncode == 0 and '全部检查通过' in out
        results.append(('语法检查', syntax_ok, '' if syntax_ok else '见 run_tests.py 输出'))
        results.append(('逻辑测试全绿', logic_ok, '' if logic_ok else '见 run_tests.py 输出'))
        if not logic_ok:
            print(out[-3000:])
    except Exception as e:
        results.append(('测试执行', False, str(e)))

    # 2) 关键文件存在性
    required = [
        'config.js', 'main.js', 'core/TaskLoop.js', 'core/ConfigCenter.js',
        'lib/recognition/RecognizerChain.js', 'lib/recognition/WidgetRecognizer.js',
        'lib/recognition/OcrRecognizer.js', 'lib/recognition/ColorRecognizer.js',
        'lib/recognition/YoloRecognizer.js', 'core/RuntimeStore.js',
        'core/AccountManager.js',
        'core/PopupCloser.js', 'core/StatusManager.js',
        'tests/test_popupcloser.js', 'tests/test_status.js', 'unit/可视化配置.js', 'unit/二次补领.js',
        'unit/取色与区域框选.js', 'unit/区域校验悬浮窗.js', 'unit/OCR引擎自检.js',
        'unit/模型下载.js', 'unit/导出证据包.js', 'unit/闲鱼币主任务.js', 'unit/每日签到.js',
    ]
    missing = [f for f in required if not os.path.exists(os.path.join(ROOT, f))]
    results.append(('关键文件完整', not missing, ','.join(missing)))

    # 3) 输出
    print('=== potato-verify 验收结果 ===')
    all_ok = True
    for name, ok, detail in results:
        mark = 'PASS' if ok else 'FAIL'
        if not ok:
            all_ok = False
        print(f'{mark} {name}' + (f' -> {detail}' if detail else ''))
    print('=== 总评: ' + ('全部通过' if all_ok else '存在未通过项') + ' ===')
    return 0 if all_ok else 1


if __name__ == '__main__':
    sys.exit(main())
