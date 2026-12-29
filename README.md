# GPU-Study 离线助手 · V2.0.4

在 Windows 或 macOS 上离线解答 GPU 架构与编程问题。支持粘贴题图、中文和英文输入、课件检索、专业计算与答案复核。独立版使用 Qwen3.5-4B、课程 LoRA、视觉投影、BGE 和 OCR。Windows 另有 DSH NEXT 入口。

## v2.0.4 截图识别与计算核对

处理单张题图时，程序会在资源允许的情况下并行识别中英文，核对公共条件、选项和本地计算结果。部分转写有分歧的题目会再次读图。补丁沿用原有模型、BGE + MLP 路由和启动器。

- **已安装 v2.0.1、v2.0.2 或 v2.0.3**　[下载 Windows 累积补丁](https://github.com/wjy20040414-eng/GPU-Study/releases/download/v2.0.4/GPU-Study-v2.0.4-Patch-Windows.zip)，按[安装和回退说明](UPDATE-v2.0.4.md)直接更新。
- **Windows 首次安装**　先按下方 Windows 基础版说明安装 v2.0.1 完整版，再应用 v2.0.4 补丁。
- **核对文件**　[补丁 SHA-256](https://github.com/wjy20040414-eng/GPU-Study/releases/download/v2.0.4/GPU-Study-v2.0.4-Patch-Windows.zip.sha256) 和 [更新清单](V204-patch.json)。

## 下载 macOS 通用版

[下载 GPU Study for Mac](https://github.com/wjy20040414-eng/GPU-Study/releases/download/v2.0.4/GPU-Study-v2.0.4-macOS-Universal.zip) · [SHA-256](https://github.com/wjy20040414-eng/GPU-Study/releases/download/v2.0.4/GPU-Study-v2.0.4-macOS-Universal.zip.sha256) · [安装与离线部署](macos/README.md)

macOS 14 及以上可使用同一份 ZIP。解压后将 `GPU Study.app` 拖入“应用程序”，双击打开。首次打开会自动下载并核对模型，建议保留 8 GB 可用空间。已安装 Windows 版的用户可复制原版 `Model` 文件夹，省去重新下载。

Apple 芯片在可用时启用 Metal，Intel 版使用 CPU。可用 ⌘+V 粘贴题图，⌘+Enter 提交，Option+N 进入下一题。[两种架构的整包验证记录](https://github.com/wjy20040414-eng/GPU-Study/actions/runs/52542984964)使用 CPU，Metal 加速尚未实测。应用使用本地签名，未经过 Apple Developer ID 签名或公证。请先确认下载来源和校验值。

## 下载 v2.0.1 Windows 基础版

**[打开基础版发行页](https://github.com/wjy20040414-eng/GPU-Study/releases/tag/v2.0.1)**。请选择完整发行包，GitHub 自动生成的 Source code 压缩包不含大模型和完整运行库。

- **自动下载**　将 [Download-GPU-Study.cmd](https://github.com/wjy20040414-eng/GPU-Study/releases/download/v2.0.1/Download-GPU-Study.cmd) 保存到空文件夹后双击。脚本从本仓库下载分卷，核对 SHA-256 并合并为 ZIP。中断时可再次双击。下载、合并和解压共需约 11 GB 空间。
- **手动下载**　从发行页下载全部 36 个分卷（`.zip.001` 至 `.zip.036`），放在一起，用 7-Zip 打开第一卷解压。单个分卷不能独立运行。
- **开始答题**　打开解压后的 `GPU-Study` 文件夹，双击 `独立启动.exe`。模型加载完成后即可断网答题。

完整 ZIP 的 SHA-256 为 `cf485b87067653b945e5efb9fdbf0904b34f6cecf63d3f73336e8d7a64e6a27f`。各分卷校验值见 [SHA256SUMS.txt](https://github.com/wjy20040414-eng/GPU-Study/releases/download/v2.0.1/SHA256SUMS.txt)。

## 源码与资料

源码包含计算模块、离线索引、前端、启动器、课程工具、训练脚本和测试。使用 Node.js 24 可运行 `node --test "tests/*.test.cjs" "tests/*.test.mjs"`。开发时把完整版内的 `Model`、`Runtime` 和 `Standalone/node.exe` 放在相同相对路径即可补齐运行文件。

公开副本移除了训练服务器的连接信息。历史训练同步脚本单独使用 `GPU_STUDY_SYNC_HOSTS`、`GPU_STUDY_SYNC_PORT` 和 `GPU_STUDY_SYNC_HOST_KEY`。日常使用无需配置这些变量。

课程笔记参考 [UCAS-Gpu-Arch-Kb-2026](https://github.com/Wzhongkai/UCAS-Gpu-Arch-Kb-2026)，练习来自 [GPU-Course-Lab](https://github.com/STEAVETM/GPU-Course-Lab/tree/795751b36dba166e11d7e617ee4616ae639b4e5d)。资料仅供个人非商用学习与研究，第三方材料保留原有权利和许可。详细来源和局限见 [使用说明](使用说明.md)。请遵守课程对于设备、资料和模型使用的规定。

## Windows 独立版怎么用

1. 浏览器自动打开[本机答题页](http://127.0.0.1:18794/)。等右上角显示「已就绪」。网页和模型都在本机运行，断网也能用。
2. 按 `Ctrl+V` 粘贴一张 PNG 或 JPG，或直接输入中英文题目。把公共条件、代码和所有选项放在同一张图里。
3. 点「开始答题」或按 `Ctrl+Enter`。需要时点「复核」查看第二次结果。遇到数字、单位或代码识别异常，改用文字再试。
4. 点「下一题」或按 `Alt+N` 清空当前内容。每题独立提交。用完点右上角「退出助手」释放内存和显存。

勾选「隐藏历年题参考」可做盲测。只查资料时，直接双击 [GPU-Search.html](GPU-Search.html)，无需启动模型。

## 换一台 Windows 电脑

将整个 `GPU-Study` 文件夹复制到新电脑，保留目录结构。建议先断网试用一次，输入 `帮助`，再发一道题图。独立版优先使用支持 Vulkan 的显卡，加载失败时会尝试 CPU，速度可能较慢。

**两个入口一次只开一个。** 切换前完全退出原来的助手，等约 40 秒。启动失败时检查文件是否解压完整，以及本机端口 `18791–18794` 是否被占用。

## 可选的 DSH NEXT 模式

原电脑沿用桌面的 **GPU 考试启动.cmd**。使用解压副本时双击包内的 **启动.cmd**。选择工作区 **GPU-Study** 和下表中的模型，关闭智能搜索，每题新建会话。用完从「应用」菜单退出。

只有新电脑也要用 DSH 时，才需要另装 DSH NEXT 和系统版 Node.js 24 x64。启动器固定查找 `F:\DSH NEXT\DSH NEXT.exe` 和 `C:\Program Files\nodejs\node.exe`。在 DSH 中打开项目文件夹，按下表添加本机模型。

| 设置 | 值 |
|---|---|
| 接口 | OpenAI Chat Completions（`openai-completions`） |
| Base URL | `http://127.0.0.1:18792/v1` |
| API Key | 本机无需密钥，若必填可填 `local` |
| 模型 ID | `qwen-course-tools` |
| 名称 | 本机 GPU · 题图与课件 · 32K |
| 输入 | 文本和图片 |
| 上下文 / 最大输出 | `32768` / `2048` |

在 DSH 插件管理中启用 `dsh-paste-preview` 后重启应用。`Extras` 附有该插件 0.1.0 版。若 ModLens 把图片变成文件路径，将它的 `pasteToPath` 设为 `false`。
