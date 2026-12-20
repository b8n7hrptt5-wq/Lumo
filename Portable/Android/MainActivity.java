package study.lumo.relay;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.webkit.*;
import android.view.*;
import java.io.*;
import java.nio.charset.StandardCharsets;

public final class MainActivity extends Activity {
    private final static String PAGE = "https://lumo.invalid/";
    private WebView view;
    private byte[] export;
    private boolean asking;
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
    private TextToSpeech reader;
    private String speechId;
    private void stopSpeech(){
        speechId=null;
        if(reader!=null){reader.stop();reader.shutdown();reader=null;}
    }
    private void speechEnded(String id,boolean failed){
        runOnUiThread(()->{
            if(isDestroyed()||!id.equals(speechId))return;
            stopSpeech();
            if(failed)notice("请在系统语音设置中安装离线中文语音");
            view.evaluateJavascript("window.reportSpoken("+org.json.JSONObject.quote(id)+")",null);
        });
    }
    private void startSpeech(String id,String message){
        stopSpeech();speechId=id;
        reader=new TextToSpeech(this,status->view.post(()->{
            if(!id.equals(speechId)||reader==null)return;
            if(status!=TextToSpeech.SUCCESS||reader.setLanguage(java.util.Locale.SIMPLIFIED_CHINESE)<0){
                speechEnded(id,true);return;
            }
            android.speech.tts.Voice voice=reader.getVoice();
            if(voice==null||voice.isNetworkConnectionRequired()){
                java.util.Set<android.speech.tts.Voice> choices=reader.getVoices();
                voice=null;
                if(choices!=null)for(android.speech.tts.Voice v:choices){
                    if("zh".equals(v.getLocale().getLanguage())&&!v.isNetworkConnectionRequired()){voice=v;break;}
                }
                if(voice==null||reader.setVoice(voice)==TextToSpeech.ERROR){speechEnded(id,true);return;}
            }
            reader.setOnUtteranceProgressListener(new UtteranceProgressListener(){
                @Override public void onStart(String token){}
                @Override public void onDone(String token){speechEnded(token,false);}
                @Override public void onError(String token){speechEnded(token,true);}
            });
            if(reader.speak(message,TextToSpeech.QUEUE_FLUSH,null,id)==TextToSpeech.ERROR)speechEnded(id,true);
        }));
    }
    public final class SaveFile {
        @JavascriptInterface public void speakReport(String id,String message){
            if(id!=null&&id.matches("[0-9a-f-]{36}")&&message!=null&&message.length()<=TextToSpeech.getMaxSpeechInputLength())
                runOnUiThread(()->{if(!isDestroyed())startSpeech(id,message);});
        }
        @JavascriptInterface public void stopReport(){runOnUiThread(MainActivity.this::stopSpeech);}
        private long lastTouch;
        @JavascriptInterface public void feedback(String event){
            view.post(()->{
                long now=android.os.SystemClock.uptimeMillis();
                if (!view.hasWindowFocus() || now-lastTouch<145) return;
                lastTouch=now;
                int style=HapticFeedbackConstants.CLOCK_TICK;
                if ("snap".equals(event)) style=HapticFeedbackConstants.KEYBOARD_TAP;
                if ("success".equals(event)) style=android.os.Build.VERSION.SDK_INT>=30 ? HapticFeedbackConstants.CONFIRM:HapticFeedbackConstants.VIRTUAL_KEY;
                if ("warning".equals(event)) style=android.os.Build.VERSION.SDK_INT>=30 ? HapticFeedbackConstants.REJECT:HapticFeedbackConstants.LONG_PRESS;
                view.performHapticFeedback(style);
            });
        }
        @JavascriptInterface public void wiki(String id,String query){
            if(id==null||!id.matches("[0-9a-f-]{36}")||query==null||query.isEmpty()||query.length()>160)return;
            request(id,null,query);
        }
        @JavascriptInterface public void coach(String id,String key,String payload){
            if(id==null||!id.matches("[0-9a-f-]{36}")||key==null||!key.matches("[!-~]{8,256}")
                ||payload==null||payload.length()>24000)return;
            request(id,key,payload);
        }
        private void request(String id,String key,String payload){
            runOnUiThread(()->{
                if(asking||isDestroyed())return;
                asking=true;
                new Thread(()->{
                    String reply=ask(key,payload);
                    runOnUiThread(()->{
                        asking=false;
                        if(!isDestroyed())view.evaluateJavascript("window.coachResult("+org.json.JSONObject.quote(id)+","+org.json.JSONObject.quote(reply)+")",null);
                    });
                },"lesson-coach").start();
            });
        }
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
    // The page cannot choose a URL. Never follow a redirect with the session key.
    private static String ask(String key,String payload){
        javax.net.ssl.HttpsURLConnection connection=null;
        try{
            String endpoint=key==null?"https://zh.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&generator=search&gsrnamespace=0&gsrlimit=3&prop=extracts&exintro=1&explaintext=1&exchars=900&exlimit=3&gsrsearch="+Uri.encode(payload):"https://api.deepseek.com/chat/completions";
            connection=(javax.net.ssl.HttpsURLConnection)new java.net.URL(endpoint).openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setConnectTimeout(10000);
            connection.setReadTimeout(35000);
            if(key==null){
                connection.setRequestProperty("User-Agent","LumoStudy/1.0 (Android; study.lumo.relay)");
            }else{
            connection.setRequestMethod("POST");
            connection.setRequestProperty("Content-Type","application/json");
            connection.setRequestProperty("Authorization","Bearer "+key);
            connection.setDoOutput(true);
            try(OutputStream s=connection.getOutputStream()){s.write(payload.getBytes(StandardCharsets.UTF_8));}
            }
            int code=connection.getResponseCode();
            if(code!=200)return "HTTP "+code;
            try(InputStream in=connection.getInputStream()){
                ByteArrayOutputStream buf=new ByteArrayOutputStream();
                byte[] chunk=new byte[4096];int n;
                while((n=in.read(chunk))!=-1){
                    if(buf.size()+n>262144)return "";
                    buf.write(chunk,0,n);
                }
                return buf.toString("UTF-8");
            }
        }catch(IOException ex){return "";}
        finally{if(connection!=null)connection.disconnect();}
    }
    @Override public void onBackPressed(){
        view.evaluateJavascript("window.goBack && window.goBack()",result->{
            if(!"true".equals(result))moveTaskToBack(true);
        });
    }
    @Override protected void onDestroy(){stopSpeech();view.removeJavascriptInterface("RelayAndroid");view.destroy();super.onDestroy();}
}
