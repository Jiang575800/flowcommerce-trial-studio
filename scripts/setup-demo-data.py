import os
from pathlib import Path
from shutil import copyfile
from tempfile import TemporaryDirectory

root = Path(__file__).resolve().parents[1]
working = root / '.demo-data'
working.mkdir(exist_ok=True)

for name in ('catalog.sqlite', 'us-market-complete-36285.sqlite',
             'simulated-market-complete-36285.sqlite', 'selection-scores.sqlite'):
    target = working / name
    if target.exists():
        print(f'保留现有工作库 {name}')
        continue
    with TemporaryDirectory(dir=working) as temporary:
        staged = Path(temporary) / name
        copyfile(root / 'data' / name, staged)
        try:
            os.link(staged, target)
        except FileExistsError:
            print(f'保留现有工作库 {name}')
        else:
            print(f'已准备工作库 {name}')
