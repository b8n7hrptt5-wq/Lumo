# Windows 上的 Lumo

接力预览版 0.1.0 面向 Windows 10 或 11 的 x64 电脑。代码在 [Portable/Windows](../Portable/Windows)。[看看能学什么](Relay.md)。

[下载接力预览版 0.1.0](https://github.com/b8n7hrptt5-wq/Lumo/releases/download/v1.0.20/Lumo-Windows-x64-0.1.0.zip)。解压到独立文件夹，双击 Lumo.exe。需要 WebView2 Runtime，程序未做 Authenticode 签名。

## 自行构建

1. 下载 [main 源码](https://github.com/b8n7hrptt5-wq/Lumo/archive/refs/heads/main.zip)，完整解压。安装 Python 3、.NET 8 SDK 和 Microsoft Edge WebView2 Runtime。
2. 在仓库根目录打开 PowerShell，运行下面三行。首次构建会从 NuGet 获取依赖。
3. 双击输出目录的 Lumo.exe 即可运行。系统会按本机策略检查未签名的程序。

```powershell
py -3 Portable/build.py
dotnet publish Portable/Windows/Lumo.csproj -c Release -o .build/windows
Start-Process .build/windows/Lumo.exe
```

首次进入选「试试路程与位移」，拖动滑块，记一笔，完成练习。点「接力」可以把记录发到手机。记录在当前 Windows 用户的本机 WebView2 数据目录，换电脑或清除应用数据前请导出。

## English

Extract the complete main branch. On Windows x64 install Python 3, the .NET 8 SDK and Edge WebView2 Runtime. Run the three commands above at the repository root. The EXE includes the .NET runtime. Keep a personal export before changing computers. See [Relay](Relay.md) for the Chinese controls.
