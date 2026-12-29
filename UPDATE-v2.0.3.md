# GPU-Study v2.0.3 · Windows 累积补丁

适用于已解压的 v2.0.1 完整版或已更新的 v2.0.2。可直接更新，无需逐版安装。首次安装请先下载 [v2.0.1 Windows 基础版](https://github.com/wjy20040414-eng/GPU-Study/releases/tag/v2.0.1)。GitHub 自动生成的 Source code 压缩包不含完整运行环境与大模型。

## 安装

1. 退出 GPU-Study 及相关本地服务。备份现用的 `Toolbox` 文件夹。自行修改过源码时，先核对 `V203-patch.json` 中对应版本的 `previous` 清单，保留自己的改动。
2. 下载 [Windows 累积补丁](https://github.com/wjy20040414-eng/GPU-Study/releases/download/v2.0.3/GPU-Study-v2.0.3-Patch-Windows.zip) 和同名校验文件。用 PowerShell 运行 `Get-FileHash .\GPU-Study-v2.0.3-Patch-Windows.zip`，核对结果与校验文件中的 SHA-256。
3. 解压到临时位置。把解压出的 `GPU-Study` 内的文件及文件夹合并到原安装目录，允许替换相应的同名文件。确认原目录中有 `Toolbox/parallel-parse.cjs` 和 `V203-patch.json`，避免多套一层文件夹。
4. 仍用原来的独立启动器或 DSH 入口。基础版界面可能仍显示旧版编号，以 `V203-patch.json` 中的文件校验值为准。

## 计算与复核

沿用本地 BGE、MLP、课程模型和运行库。当前补丁包含 v2.0.2 的计算路由，重点改进对取值范围、单位、索引、掩码、控制流图、分块复用、广播与冲突、访存区间、卷积和驻留资源的计算。对明确给定的复制方向和地址空间，补充了 CUDA 参数核对。

请写明线程编号起点、分支条件、元素字节数及资源限制。符号或单位识别错误、缺失上下文和不常见的题目表述都可能导致误判。多选题要核对每个选项。模拟题测试不能预测真实考试成绩，题图 OCR 也会带来额外误差。

## 回退

关闭程序。有完整备份时优先恢复备份。标准安装也可以按更新前版本选择 `Rollback-v2.0.1` 或 `Rollback-v2.0.2`，将其中每个 `.bak` 文件复制到 `Toolbox` 并去掉末尾的 `.bak`，覆盖对应文件。清单中该版本 `previous` 值为 `null` 的条目是相对旧版新增的文件，恢复旧入口后可移到备份目录。根据清单逐项核对，不要删除自定义文件。

设置 `GPU_STUDY_CALC_MLP=0` 后再启动可停用 MLP 补充计算。其他控制流与语义修复仍然有效，完整回退请使用上面的文件恢复方法。
