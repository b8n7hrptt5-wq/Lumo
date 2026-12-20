# 参与开发 · Contributing

欢迎提交能复现的问题。[公开反馈](https://github.com/b8n7hrptt5-wq/Lumo/issues/new/choose)请写设备、系统版本、应用版本和最短复现步骤。演示时请用 Examples，遮住身份、文件路径和成绩。

- Mac 和 iPhone 见 [Build](Docs/Build.md)。原生同步测试可运行下方的 Swift 命令。
- [Windows](Docs/Windows.md) 和 [Android](Docs/Android.md) 共用 Portable/UI。改完后先生成页面，再跑交互测试。测试需要 Node.js、Playwright 和 Chromium，可用 CHROME 指定本机 Chromium 可执行文件。
- 接力文件的迁移须兼容旧记录。至少检查取消导入、错误文件、错题重练、窄屏和恢复副本。提交时区分真机、模拟器和浏览器结果。

```sh
python3 Portable/build.py
node Portable/test.cjs
node --test Tests/assistant.cjs Tests/Exam/session.cjs
swiftc Family/App/Report.swift Family/App/Sync.swift Tests/SyncFolders.swift -o .build/test-sync
.build/test-sync
```

Please include the device, OS, version, reproduction steps and actual test coverage. Use public examples only. Avoid credentials, provisioning profiles, private lessons, learning records and binaries. See the [non-commercial licence](LICENSE) before sharing modifications.
