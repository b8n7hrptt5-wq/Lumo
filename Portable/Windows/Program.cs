using System.Reflection;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal static class Program {
    private const string Page = "https://lumo.invalid/";
    [STAThread]
    static void Main() {
        ApplicationConfiguration.Initialize();
        var form = new Form {
            Text = "Lumo", StartPosition = FormStartPosition.CenterScreen,
            Width = 1160, Height = 810, MinimumSize = new Size(420, 560),
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath)
        };
        var view = new WebView2 { Dock = DockStyle.Fill };
        form.Controls.Add(view);
        form.Shown += async (_, _) => {
            try {
                var dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Lumo", "Relay");
                var env = await CoreWebView2Environment.CreateAsync(null, dir);
                await view.EnsureCoreWebView2Async(env);
                var web = view.CoreWebView2;
                web.Settings.AreHostObjectsAllowed = false;
                web.Settings.IsWebMessageEnabled = true;
                web.WebMessageReceived += (_, e) => {
                    if (e.Source != Page) return;
                    string json = e.TryGetWebMessageAsString();
                    if (json.Length > 12000000) return;
                    form.BeginInvoke(new Action(() => {
                        using var file = new SaveFileDialog { FileName = "Lumo-relay.json", Filter = "JSON|*.json" };
                        if (file.ShowDialog(form) != DialogResult.OK) return;
                        try { File.WriteAllText(file.FileName, json); }
                        catch (Exception ex) { MessageBox.Show(form, ex.Message, "保存失败"); }
                    }));
                };
                web.Settings.AreDevToolsEnabled = false;
                web.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
                web.NewWindowRequested += (_, e) => e.Handled = true;
                web.NavigationStarting += (_, e) => e.Cancel = e.Uri != Page;
                web.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
                web.WebResourceRequested += (_, e) => {
                    if (e.Request.Uri == Page) {
                        var html = Assembly.GetExecutingAssembly().GetManifestResourceStream("Study.html");
                        e.Response = env.CreateWebResourceResponse(html, 200, "OK",
                            "Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store");
                    } else if (!e.Request.Uri.StartsWith("blob:"+Page,StringComparison.Ordinal)) {
                        e.Response = env.CreateWebResourceResponse(null, 403, "Blocked", "");
                    }
                };
                web.Navigate(Page);
            } catch (Exception err) {
                MessageBox.Show("Lumo 无法启动。请检查 Microsoft Edge WebView2 Runtime。\n"+err.Message, "Lumo");
                form.Close();
            }
        };
        Application.Run(form);
    }
}
