using System.Reflection;
using System.Net.Http;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal static class Program {
    private const string Page = "https://lumo.invalid/";
    static readonly HttpClient Client = new(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false }) {
        Timeout = TimeSpan.FromSeconds(40), MaxResponseContentBufferSize = 262144
    };
    static bool asking;
    static async Task Ask(CoreWebView2 web, string packet) {
        if (asking || packet.Length > 160000) return;
        using var doc = JsonDocument.Parse(packet);
        var root = doc.RootElement;
        if (!root.TryGetProperty("id", out var id) || !id.TryGetGuid(out var token)) return;
        if (root.TryGetProperty("wiki",out var word)) {
            var query=word.GetString();
            if(string.IsNullOrWhiteSpace(query)||query.Length>160)return;
            asking=true;
            var text="";
            try {
                using var lookup=new HttpRequestMessage(HttpMethod.Get,"https://zh.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&generator=search&gsrnamespace=0&gsrlimit=3&prop=extracts&exintro=1&explaintext=1&exchars=900&exlimit=3&gsrsearch="+Uri.EscapeDataString(query));
                lookup.Headers.UserAgent.ParseAdd("LumoStudy/1.0 (Windows; Lumo)");
                using var reply=await Client.SendAsync(lookup);
                if(reply.IsSuccessStatusCode)text=await reply.Content.ReadAsStringAsync();
            } catch(Exception e) when(e is HttpRequestException or TaskCanceledException or FormatException) { }
            finally { asking=false; }
            web.PostWebMessageAsJson(JsonSerializer.Serialize(new { id=token,result=text }));
            return;
        }
        if (
            !root.TryGetProperty("key",out var key) || key.ValueKind!=JsonValueKind.String ||
            !root.TryGetProperty("payload", out var body) || body.ValueKind!=JsonValueKind.String) return;
        var secret = key.GetString()!;
        var content = body.GetString()!;
        if (content.Length>24000 || secret.Length<8 || secret.Length>256 || secret.Any(c=>c<'!'||c>'~')) return;
        asking=true;
        var result="";
        try {
            using var request = new HttpRequestMessage(HttpMethod.Post, "https://api.deepseek.com/chat/completions");
            request.Headers.Authorization = new("Bearer", secret);
            request.Content = new StringContent(content, System.Text.Encoding.UTF8, "application/json");
            using var response = await Client.SendAsync(request);
            result=response.IsSuccessStatusCode ? await response.Content.ReadAsStringAsync() : "HTTP "+(int)response.StatusCode;
        } catch (Exception e) when (e is HttpRequestException or TaskCanceledException or FormatException) { }
        finally { asking=false; }
        web.PostWebMessageAsJson(JsonSerializer.Serialize(new { id = token, result }));
    }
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
                web.WebMessageReceived += async (_, e) => {
                    if (e.Source != Page) return;
                    if (e.WebMessageAsJson.StartsWith("{", StringComparison.Ordinal)) {
                        try { await Ask(web, e.WebMessageAsJson); }
                        catch (Exception ex) when (ex is InvalidOperationException or JsonException or System.Runtime.InteropServices.COMException) { }
                        return;
                    }
                    if (e.WebMessageAsJson.Length==0 || e.WebMessageAsJson[0]!='"') return;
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
