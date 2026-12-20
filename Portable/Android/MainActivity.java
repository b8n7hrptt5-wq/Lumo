package study.lumo.relay;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import android.view.*;
import java.io.*;
import java.nio.charset.StandardCharsets;

public final class MainActivity extends Activity {
    private final static String PAGE = "https://lumo.invalid/";
    private WebView view;
    private byte[] export;
    private ValueCallback<Uri[]> incoming;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        view = new WebView(this);
        android.widget.FrameLayout host=new android.widget.FrameLayout(this);
        host.addView(view);
        if(android.os.Build.VERSION.SDK_INT>=30){
            getWindow().setDecorFitsSystemWindows(false);
            host.post(()->getWindow().getInsetsController().setSystemBarsAppearance(
                WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS,
                WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS));
        }
        host.setBackgroundColor(0xfff7f9fc);
        host.setOnApplyWindowInsetsListener((v,w)->{
            v.setPadding(w.getSystemWindowInsetLeft(),w.getSystemWindowInsetTop(),
                w.getSystemWindowInsetRight(),w.getSystemWindowInsetBottom());
            return w.consumeSystemWindowInsets();
        });
        setContentView(host);
        if ((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE)!=0)
            WebView.setWebContentsDebuggingEnabled(true);
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        view.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest req){ return true; }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest req){
                return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));
            }
        });
        view.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> callback,FileChooserParams p) {
                if (incoming!=null) incoming.onReceiveValue(null);
                incoming=callback;
                Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true);
                try { startActivityForResult(pick,1); }
                catch (RuntimeException e) { incoming=null; callback.onReceiveValue(null); notice("无法打开文件选择器"); }
                return true;
            }
        });
        view.addJavascriptInterface(new SaveFile(),"RelayAndroid");
        try (InputStream in=getAssets().open("index.html")){
            ByteArrayOutputStream out=new ByteArrayOutputStream();
            byte[] buf=new byte[8192];
            for(int n;(n=in.read(buf))!=-1;) out.write(buf,0,n);
            view.loadDataWithBaseURL(PAGE,out.toString("UTF-8"),"text/html","UTF-8",PAGE);
        } catch(IOException ex){ notice("课程页面加载失败"); }
    }
    private void notice(String text){android.widget.Toast.makeText(this,text,android.widget.Toast.LENGTH_LONG).show();}
    public final class SaveFile {
        @JavascriptInterface public void save(String content){
            runOnUiThread(()->{
                if (export!=null||content==null||content.length()>12000000) return;
                export=content.getBytes(StandardCharsets.UTF_8);
                try { startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType("application/json")
                    .putExtra(Intent.EXTRA_TITLE,"Lumo-relay.json"),2); }
                catch(RuntimeException e){ export=null;notice("无法打开保存窗口"); }
            });
        }
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        boolean ok=result==RESULT_OK && data!=null;
        if(request==1&&incoming!=null){
            java.util.ArrayList<Uri> files=new java.util.ArrayList<>();
            if(ok && data.getClipData()!=null){
                for(int i=0;i<data.getClipData().getItemCount();i++)files.add(data.getClipData().getItemAt(i).getUri());
            } else if(ok) files.add(data.getData());
            files.removeIf(u->u==null||!"content".equals(u.getScheme()));
            incoming.onReceiveValue(files.isEmpty()?null:files.toArray(new Uri[0]));incoming=null;
        }
        if(request==2){
            byte[] bytes=export; export=null;
            if(!ok)return;
            Uri uri=data.getData();
            if(uri==null||!"content".equals(uri.getScheme())||bytes==null){notice("请重新导出");return;}
            new Thread(()->{
                try(OutputStream stream=getContentResolver().openOutputStream(uri,"wt")){
                    stream.write(bytes);
                }catch(Exception e){runOnUiThread(()->notice("保存失败，请更换目录"));return;}
                runOnUiThread(()->notice("接力文件已保存"));
            }).start();
        }
    }
    @Override public void onBackPressed(){
        view.evaluateJavascript("window.goBack && window.goBack()",result->{
            if(!"true".equals(result))moveTaskToBack(true);
        });
    }
    @Override protected void onDestroy(){view.removeJavascriptInterface("RelayAndroid");view.destroy();super.onDestroy();}
}
