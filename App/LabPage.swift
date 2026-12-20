import Foundation

enum LabPage {
    static func document(_ html:String)->String {
        let controls="""
        <script>
        (()=>{let paused=false,delay=0,at=0;
        const frame=window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame=fn=>{function run(t){if(paused)frame(run);else fn(t-delay)}return frame(run)};
        const repeat=window.setInterval.bind(window);
        window.setInterval=(fn,n,...args)=>repeat(()=>{if(!paused && typeof fn==='function')fn(...args)},n);
        addEventListener('message',e=>{
          if(e.source!==parent || !['pause','play'].includes(e.data))return;
          if(paused===(e.data==='pause'))return;
          paused=!paused;if(paused)at=performance.now();else delay+=performance.now()-at;
          for(const a of document.getAnimations())paused?a.pause():a.play();
          window.dispatchEvent(new CustomEvent('luma-playback',{detail:{paused}}));
        });
        })();
        </script>
        """
        let encoded=Data((controls+html).utf8).base64EncodedString()
        let shell="""
        <!doctype html><meta charset=utf-8><meta name="viewport" content="width=device-width,initial-scale=1">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-src 'self' about:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; worker-src 'none'">
        <style>body{margin:0;font:15px system-ui;color:#283348}header{padding:10px 8px;background:#f3f7ff}button{font:inherit;border:none;background:white;border-radius:18px;margin-right:12px;padding:8px 13px}iframe{border:0;width:100%;height:calc(100dvh - 68px)}</style>
        <header><button id="press">暂停</button><button id="reset">重置</button>仅在本机运行</header>
        <iframe sandbox="allow-scripts" allow="camera 'none';microphone 'none';geolocation 'none';display-capture 'none'" title="互动实验"></iframe>
        <script>
        const frame=document.querySelector('iframe'),press=document.querySelector('#press');let paused=false;
        const body=new TextDecoder().decode(Uint8Array.from(atob('\(encoded)'),c=>c.charCodeAt(0)));
        function load(){paused=false;press.textContent='暂停';frame.srcdoc=body}
        press.onclick=()=>{paused=!paused;press.textContent=paused?'继续':'暂停';frame.contentWindow.postMessage(paused?'pause':'play','*')};
        document.querySelector('#reset').onclick=load;load()
        </script>
        """
        return shell
    }
}
