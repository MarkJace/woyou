"""卧游 Woyou — 本地个人地理探索台。"""

import os
import tempfile

# SQLite 的 VACUUM 需要临时目录。部分环境默认临时目录不可写（例如受限的
# HOME / 缺少 /var/tmp），会导致缓存永远无法真正缩小。必须在 sqlite3 模块
# 初始化前设置，SQLITE_TMPDIR 才会生效。
os.environ.setdefault("SQLITE_TMPDIR", tempfile.gettempdir())

__version__ = "0.10.0"
__app_name__ = "卧游"
