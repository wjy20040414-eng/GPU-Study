# GPU Study v2.0.4 · Mac 版

这个通用应用包含 Apple 芯片和 Intel 两种运行环境、课程索引、文字识别与计算工具。系统要求为 macOS 14 或更新版本。无需安装 Homebrew、Node.js 或 Python。

## 首次使用

1. 下载 GPU-Study-v2.0.4-macOS-Universal.zip 和同名 .sha256 校验文件。可在终端运行 shasum -a 256 后加一个空格，把 ZIP 拖入终端，再按回车。确认结果与校验文件一致。
2. 解压，把 GPU Study.app 拖到“应用程序”，双击打开。这个版本使用本地签名，未经过 Apple Developer ID 签名或公证。如果系统提示无法验证开发者，先核对来源和摘要，并阅读 Apple 的说明 https://support.apple.com/zh-cn/102445 。若提示文件损坏或含恶意软件，请停止使用并重新核实来源。
3. 浏览器会打开 http://127.0.0.1:18794/ 。首次运行会从本项目 GitHub 的 v2.0.1 发行包下载模型所在的 35 个分卷，下载量约 3.5 GiB。请预留 8 GB 磁盘空间并保持页面打开。程序只从分卷读取四份模型，逐份核对 SHA-256。若连接中断，退出后重新打开会复用已校验的分卷。
4. 状态栏显示“已就绪”后即可离线使用。选择题请保留完整公共条件、题干和选项。可用 ⌘+V 粘贴截图，⌘+Enter 提交，Option+N 切换到下一题。点“退出助手”或在应用窗口按 ⌘+Q 结束本机推理服务。退出后才可切换到其它版本。

## 已有模型或需要离线部署

在 Finder 按 ⇧+⌘+G 前往 ~/Library/Application Support/ ，在其中新建 GPU-Study 文件夹，将原版的 Model 文件夹复制进去。确认以下文件都在 ~/Library/Application Support/GPU-Study/Model/ 目录下，随后再启动应用。

- Qwen3.5-4B-Q4_K_M.gguf
- mmproj-F16.gguf
- course-epoch2-f16.gguf
- bge-small-zh-v1.5-q8_0.gguf

已有的同名文件若校验失败，程序会保留并提示处理。请备份后移出有问题的文件，再重启应用。删除应用不会删除上述模型目录。

## 运行方式

- Apple 芯片会检查可用的 Metal 设备。无法加载时回退到 CPU，Intel 版使用 CPU。状态栏显示实际运行模式。长截图的处理时间受内存与设备影响。
- 页面和模型服务仅监听本机地址，使用 18791 至 18794 端口。遇到冲突先退出另一个助手实例。窗口关闭后后台服务会在空闲超时后退出。可从程序坞重新显示答题页。
- 复用原课程模型、BGE 计算路由和 v2.0.4 截图核对逻辑。Windows 的 DSH NEXT、Vulkan 配置和启动程序不包含在本包内。Windows 的整卷成绩不能直接作为 Mac 整卷成绩。
- 课程资料仅供个人非商用学习与研究，请遵守课程规定。来源和许可说明随应用放在 Contents/Resources/App/使用说明.md，模型与运行库许可分别位于 Model 和 Runtime 目录。
