# 手册维护

在 docs/manual/README.md 修改使用说明，使用与发行记录一致的版本及本版使用提示。运行 `python docs/manual-tools/sync.py --write` 更新离线文件，运行 `python docs/manual-tools/sync.py` 校验版本、截图和链接。依赖在 requirements.txt 中。单独修改说明只做文档检查，不发布新程序。
