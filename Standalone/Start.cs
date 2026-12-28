// Windows x64, .NET Framework 4.x. No DSH installation or external Node is required.
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;

internal static class Standalone {
    const string Address = "http://127.0.0.1:18794/";
    [DllImport("kernel32.dll")] static extern IntPtr CreateJobObject(IntPtr security, string name);
    [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job, int code, IntPtr info, uint size);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr obj);

    // One job per launch. Closing the last handle also removes only our own children.
    static IntPtr NewJob() {
        IntPtr job = CreateJobObject(IntPtr.Zero, null);
        if (job == IntPtr.Zero) return job;
        // JOBOBJECT_EXTENDED_LIMIT_INFORMATION (x64), BasicLimitInformation.LimitFlags.
        const int size = 144;
        var buffer = Marshal.AllocHGlobal(size);
        try {
            Marshal.Copy(new byte[size], 0, buffer, size);
            Marshal.WriteInt32(buffer, 16, 0x2000); // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
            if (SetInformationJobObject(job, 9, buffer, size)) return job;
            CloseHandle(job);
            return IntPtr.Zero;
        } finally { Marshal.FreeHGlobal(buffer); }
    }

    [STAThread] static int Main(string[] args) {
        bool quiet = args.Length == 1 && args[0] == "--no-browser";
        var root = AppDomain.CurrentDomain.BaseDirectory;
        var job = IntPtr.Zero;
        try {
            foreach (var file in new[] { @"Standalone\node.exe", @"Standalone\server.cjs", @"Standalone\index.html",
                @"Standalone\ui.js", @"Standalone\style.css", @"Runtime\llama-server.exe", @"Toolbox\gateway.cjs" })
                if (!File.Exists(Path.Combine(root, file))) throw new IOException("请先完整解压缩。缺少 " + file);
            job = NewJob();
            if (job == IntPtr.Zero) throw new IOException("无法创建后台进程组。请从解压后的文件夹运行。");
            var info = new ProcessStartInfo(Path.Combine(root, @"Standalone\node.exe"), @"Standalone\server.cjs") {
                UseShellExecute = false, WorkingDirectory = root, CreateNoWindow = true, RedirectStandardOutput = true,
                RedirectStandardInput = true, RedirectStandardError = true, WindowStyle = ProcessWindowStyle.Hidden
            };
            info.EnvironmentVariables.Remove("NODE_OPTIONS");
            info.EnvironmentVariables.Remove("NODE_PATH");
            info.EnvironmentVariables["HF_HUB_OFFLINE"] = "1";
            using (var child = Process.Start(info)) {
                child.BeginErrorReadLine();
                if (!AssignProcessToJobObject(job, child.Handle)) {
                    child.Kill();
                    throw new IOException("无法管理后台服务。请在普通 Windows 桌面运行。");
                }
                child.StandardInput.WriteLine("start");
                child.StandardInput.Close();
                var ready = child.StandardOutput.ReadLineAsync();
                if (!ready.Wait(12000) || (ready.Result != "ready" && ready.Result != "exists"))
                    throw new IOException("网页服务未能启动。请确认 18794 端口空闲、文件已完整解压。");
                if (!quiet) Process.Start(new ProcessStartInfo(Address) { UseShellExecute = true });
                if (ready.Result == "exists") return 0;
                var drain = child.StandardOutput.ReadToEndAsync();
                child.WaitForExit();
                drain.Wait(2000);
                return child.ExitCode;
            }
        } catch (Exception e) {
            if (!quiet) MessageBox.Show(e.Message, "GPU 离线助手", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return 1;
        } finally { if (job != IntPtr.Zero) CloseHandle(job); }
    }
}
