using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

// A windowless bootstrap for DSH NEXT. Only this launcher owns the services it starts.
// Reopening it may activate DSH but must never load a second copy of the model.
internal static class LocalNext
{
    const string DesktopApp = @"F:\DSH NEXT\DSH NEXT.exe";
    const string Backend = "http://127.0.0.1:18791";
    const string Gateway = "http://127.0.0.1:18792";
    const string MutexName = @"Local\GpuStudy_DSH_Next_4B_18791";
    const string Weights = @"Model\Qwen3.5-4B-Q4_K_M.gguf";
    const string ModelArgs = "-m " + Weights + " --offline --host 127.0.0.1 --port 18791 --alias qwen3.5-4b-local " +
        "--no-webui --no-ui-mcp-proxy --no-slots --no-context-shift --jinja --reasoning off " +
        "-np 1 -c 32768 -b 512 -ub 128 -fa on -ctk q8_0 -ctv q4_0 -t 5 -tb 5 --poll 0 " +
        "--cache-ram 0 -ctxcp 0 --cache-prompt --fit off --temp 0.1 --top-p 0.9 --seed 42 --log-disable ";
    static readonly string Root = Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, ".."));
    static readonly string Llama = Path.Combine(Root, @"Runtime\llama-server.exe");
    static readonly string Node = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"nodejs\node.exe");
    // Offload the language layers only. The projector runs locally on the CPU.
    const string Projector = "Model/mmproj-F16.gguf";
    const string VisionArgs = "--mmproj " + Projector + " --no-mmproj-offload --image-max-tokens 1536 ";
    static bool VisionEnabled;
    static bool StartedWithProjector;
    static string Adapter = "base";
    static string AdapterArgs()
    {
        string config = Path.Combine(Root, @"Model\active-lora.txt");
        Adapter = File.Exists(config) ? File.ReadAllText(config).Trim() : "base";
        if (Adapter == "base") return "";
        if (!new[] { "course-r2-e1-f16.gguf", "course-r2-e2-f16.gguf", "course-epoch2-f16.gguf" }.Contains(Adapter))
            throw new InvalidDataException("无法识别 Model\\active-lora.txt 中的权重名称。使用原模型请填 base。");
        if (!File.Exists(Path.Combine(Root, "Model", Adapter)))
            throw new FileNotFoundException("缺少 LoRA 权重 " + Adapter + "。使用原模型请将 Model\\active-lora.txt 改为 base。");
        return "--lora Model/" + Adapter + " ";
    }
    static bool MatchesAdapter()
    {
        string info = Read(Backend + "/lora-adapters").Trim();
        if (Adapter == "base") return Regex.IsMatch(info, @"^\[\s*\]$");
        return Regex.Matches(info, "\"path\"\\s*:").Count == 1 &&
               info.Contains(Adapter + "\"") && Regex.IsMatch(info, "\"scale\"\\s*:\\s*1(?:\\.0+)?\\s*[,}]");
    }

    static string Read(string url)
    {
        try {
            var request = (HttpWebRequest)WebRequest.Create(url);
            request.Proxy = null;
            request.AllowAutoRedirect = false;
            request.Timeout = request.ReadWriteTimeout = 2500;
            using (var response = request.GetResponse())
            using (var reader = new StreamReader(response.GetResponseStream()))
                return reader.ReadToEnd();
        } catch (WebException) { return ""; }
    }
    static bool ModelReady()
    {
        return Regex.IsMatch(Read(Backend + "/health"), "\"status\"\\s*:\\s*\"ok\"") &&
               Read(Backend + "/v1/models").Contains("\"qwen3.5-4b-local\"") &&
               CheckProperties() && MatchesAdapter();
    }
    static bool CheckProperties()
    {
        string props = Read(Backend + "/props");
        if (!Regex.IsMatch(props, "\"n_ctx\"\\s*:\\s*32768\\b")) return false;
        var modality = Regex.Match(props, "\"modalities\"\\s*:\\s*\\{[^}]*\"vision\"\\s*:\\s*(true|false)");
        VisionEnabled = modality.Success ? modality.Groups[1].Value == "true" : StartedWithProjector;
        return true;
    }
    static bool ToolsReady()
    {
        string s = Read(Gateway + "/health");
        return s.Contains("\"revision\":\"merged-05\"") && s.Contains("\"version\":\"gpu-dsh-1\"") &&
               s.Contains("\"model\":\"qwen-course-tools\"") && s.Contains("\"bge\":true") &&
               s.Contains("\"visionVersion\":\"native11\"") &&
               s.Contains("\"nativeVision\":" + (VisionEnabled ? "true" : "false"));
    }
    static bool InUse(int port)
    {
        return IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners()
            .Any(t => t.Port == port && (t.Address.Equals(IPAddress.Loopback) || t.Address.Equals(IPAddress.Any)));
    }
    static bool Running()
    {
        foreach (var p in Process.GetProcessesByName("DSH NEXT")) {
            using (p) {
                try {
                    if (string.Equals(p.MainModule.FileName, DesktopApp, StringComparison.OrdinalIgnoreCase)) return true;
                } catch (System.ComponentModel.Win32Exception) { }
                  catch (InvalidOperationException) { }
            }
        }
        return false;
    }
    static void StopOwned(Process p)
    {
        if (p == null) return;
        using (p) {
            try { if (!p.HasExited) { p.Kill(); p.WaitForExit(3000); } }
            catch (InvalidOperationException) { }
            catch (System.ComponentModel.Win32Exception) { }
        }
    }
    static Process StartWorker(string exe, string args, Func<bool> ready, int seconds)
    {
        var start = new ProcessStartInfo(exe, args) {
            WorkingDirectory = Root, UseShellExecute = false, CreateNoWindow = true,
            WindowStyle = ProcessWindowStyle.Hidden
        };
        start.EnvironmentVariables["HF_HUB_OFFLINE"] = "1";
        Process child = Process.Start(start);
        var watch = Stopwatch.StartNew();
        while (watch.Elapsed.TotalSeconds < seconds && !child.WaitForExit(250)) {
            if (ready() && !child.HasExited) return child;
        }
        StopOwned(child);
        return null;
    }
    static void CheckFiles()
    {
        foreach (var file in new[] {DesktopApp, Llama, Node, Weights, @"Model\bge-small-zh-v1.5-q8_0.gguf",
                @"Toolbox\course.json", @"Toolbox\slides.i8", @"Toolbox\gateway.cjs", @"Toolbox\router.cjs",
                @"Toolbox\vision.cjs", @"Toolbox\ocr\read.cjs"}) {
            if (!File.Exists(Path.Combine(Root, file))) throw new FileNotFoundException("找不到启动所需的文件\n" + file);
        }
    }
    static Process LoadModel()
    {
        var args = ModelArgs + AdapterArgs();
        if (ModelReady()) return null;
        if (InUse(18791)) throw new IOException("18791 正在使用中，或仍在运行上一版权重。请在方便时完全退出旧服务，等待约 40 秒再启动。");
        string path = Path.Combine(Root, Projector);
        bool available = File.Exists(path) && new FileInfo(path).Length == 672423616L;
        const string gpu = "--device Vulkan0 -ngl 28";
        const string cpu = "--device none -ngl 0 --no-op-offload --no-kv-offload --no-repack";
        Process p = null;
        // A projector load failure must not take the previous text + OCR route down.
        foreach (string device in new[] {gpu, cpu}) {
            if (available && !InUse(18791)) {
                StartedWithProjector = true;
                p = StartWorker(Llama, args + VisionArgs + device, ModelReady, device == gpu ? 105 : 135);
                if (p != null) break;
            }
            StartedWithProjector = false;
            VisionEnabled = false;
            if (!InUse(18791)) p = StartWorker(Llama, args + device, ModelReady, device == gpu ? 75 : 100);
            if (p != null) break;
        }
        if (p == null) throw new IOException("本机模型启动失败，请检查可用内存和模型文件。");
        return p;
    }
    static Process LoadTools()
    {
        if (ToolsReady()) return null;
        if (InUse(18792) || InUse(18793))
            throw new IOException("课件接口或索引端口已占用。请等待几秒后重新启动。");
        var args = @"Toolbox\gateway.cjs --owner=" + Process.GetCurrentProcess().Id;
        args += VisionEnabled ? " --native-vision" : " --vision-fallback";
        var p = StartWorker(Node, args, ToolsReady, 45);
        if (p == null) throw new IOException("课件检索或计算器未能就绪。请保留完整的 GPU-Study 文件夹。");
        return p;
    }
    static void OpenNext()
    {
        var cmd = new ProcessStartInfo(DesktopApp) {
            WorkingDirectory = Path.GetDirectoryName(DesktopApp), UseShellExecute = true
        };
        using (var app = Process.Start(cmd)) { }
    }
    static void KeepAlive()
    {
        // A short grace period permits DSH's own restart without reloading the weights.
        int absent = 0;
        while (absent < 12) {
            Thread.Sleep(3000);
            absent = Running() ? 0 : absent + 1;
        }
    }
    [STAThread] static int Main(string[] args)
    {
        bool check = args.Length == 1 && args[0] == "--check";
        Process model = null, gateway = null;
        try {
            CheckFiles();
            if (check) { AdapterArgs(); return ModelReady() && ToolsReady() ? 0 : 2; }
            using (var mutex = new Mutex(false, MutexName)) {
                try { if (!mutex.WaitOne(0)) return 0; }
                catch (AbandonedMutexException) { }
                try {
                    model = LoadModel();
                    gateway = LoadTools();
                    OpenNext();
                } finally { mutex.ReleaseMutex(); }
            }
            if (model != null || gateway != null) KeepAlive();
            return 0;
        } catch (Exception e) {
            if (!check) MessageBox.Show(e.Message, "GPU 离线答题 · DSH NEXT", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return 1;
        } finally {
            // The gateway exits on owner termination and closes its own BGE child.
            if (gateway != null) gateway.Dispose();
            StopOwned(model);
        }
    }
}
