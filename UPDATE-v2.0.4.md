# GPU-Study v2.0.4 · Windows 累积补丁

适用于 v2.0.1、v2.0.2 和 v2.0.3。这个补丁更新截图识别和本地求解流程，复用原有模型、课程资料、OCR 语言文件和启动器。首次安装请先下载并解压 [v2.0.1 完整版](https://github.com/wjy20040414-eng/GPU-Study/releases/tag/v2.0.1)，再直接应用本补丁。

## 安装

1. 退出 GPU-Study 和相关本地服务。备份安装目录下的 `Toolbox`，保留自己的设置及改动。已修改过程序文件的用户，可先核对 [V204-patch.json](V204-patch.json) 的 `previous` 清单。
2. 下载 [Windows 累积补丁](https://github.com/wjy20040414-eng/GPU-Study/releases/download/v2.0.4/GPU-Study-v2.0.4-Patch-Windows.zip) 和 [SHA-256 校验文件](https://github.com/wjy20040414-eng/GPU-Study/releases/download/v2.0.4/GPU-Study-v2.0.4-Patch-Windows.zip.sha256)。在下载目录用 PowerShell 运行 `Get-FileHash .\GPU-Study-v2.0.4-Patch-Windows.zip -Algorithm SHA256`，核对摘要。若不一致，请重新下载。
3. 解压到临时目录，将解压出的 `GPU-Study` **里面的内容**合并到原安装目录，允许覆盖相应的程序文件。`V204-patch.json` 应与 `独立启动.exe` 位于同一层，`Toolbox` 中应有 `image-proof.cjs`。
4. 仍使用原来的独立启动器或 DSH 入口。启动器可能沿用基础版的版本号。在安装目录运行下面的 PowerShell 命令，可以核对更新后的所有运行文件。若有文件缺失或不一致，请退出程序并检查解压路径。

```powershell
$manifest = Get-Content -LiteralPath '.\V204-patch.json' -Raw -Encoding UTF8 | ConvertFrom-Json
if ($manifest.version -ne 'v2.0.4') { throw '清单版本不匹配' }
foreach ($entry in $manifest.sha256.PSObject.Properties) {
    $hash = Get-FileHash -LiteralPath $entry.Name -Algorithm SHA256 -ErrorAction Stop
    if ($hash.Hash -ne $entry.Value) { throw "文件校验失败 $($entry.Name)" }
}
'v2.0.4 文件校验通过'
```

## 截图答题

- 每次提交一张完整题图，保留公共条件、代码、图注、单位和所有选项。有前置小题时，将需要的已知条件放在同一张图里。手动补充文字或使用多轮对话时，保留常规处理流程。
- 在资源允许时，程序用两种语言顺序并行识别同一张图。对于可核验的题目，程序核对题面、选项、求解方法和结果。部分未标明题型的截图会再次转写确认。无法确认时会交给模型看原图。
- 两次 OCR 使用同一个引擎，仍可能重复识别错误。中英文混排、控制流标签和多选题建议核对原图。若运行环境下图文识别不稳定，可先用文字作答，或在启动程序的 PowerShell 会话中设置 `$env:GPU_STUDY_IMAGE_PROOF='0'` 后再从该会话启动，以关闭新增的截图核对流程。重新打开不含该变量的终端即可恢复。

## 验证范围

同一台 RTX 5060 对照测试了 259 张由历年题文字排版的 PNG，全程逐张提交并隐藏历年题参考。剔除 56 道需辨析题和 19 道重复引用后，按 184 道题计分。多选需完全匹配，未交付可提取的选项计错。

| 范围 | v2.0.3 | v2.0.4 |
|---|---:|---:|
| 全部计分题 | 119/184（64.67%） | 144/184（78.26%） |
| 数值与掩码 | 30/51（58.82%） | 45/51（88.24%） |
| 多选 | 14/37（37.84%） | 20/37（54.05%） |
| 有讲评或参考 | 40/74（54.05%） | 54/74（72.97%） |
| 按推算答案计分 | 79/110（71.82%） | 90/110（81.82%） |

其中 28 道改对、3 道由对转错。全部截图的单题中位用时从 3.90 秒降至 3.43 秒，累计用时从 1,109.5 秒增至 1,154.4 秒，长题二次核对会增加耗时。对照使用相同的 GPU 图片编码和推理设置，补丁保留原启动器的硬件设置。这批题也参与了调试，结果仅反映上述条件下的回归表现，无法预测新题、手机拍照或其他设备的表现。

## 回退

退出程序，优先恢复更新前备份的整个 `Toolbox`。标准安装也可以按以下步骤恢复。

1. 根据**更新前**的版本选择 `Rollback-v2.0.1`、`Rollback-v2.0.2` 或 `Rollback-v2.0.3`。
2. 将其中的 `.bak` 文件复制到 `Toolbox`，保留子目录并去掉末尾的 `.bak`。例如，`ocr/read.cjs.bak` 应恢复为 `Toolbox/ocr/read.cjs`。
3. 对照 `V204-patch.json` 中该旧版的 `previous` 清单。值为 `null` 的条目在旧版中不存在，可将本次新增的对应文件移至备份目录。其余文件应与该清单的摘要相同。保留自行修改的文件。
