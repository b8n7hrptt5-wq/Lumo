'use strict';
// This is a bounded notation reader, not a TeX interpreter. Only fixed MathML tags and
// attributes are generated. Unsupported expressions fall back as a single escaped unit.
const Formula=(()=>{
  const escape=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const emphasis=s=>s.replace(/\*\*([^*]+)\*\*/g,'<mark>$1</mark>');
  const maxLength=2048,maxDepth=24,maxTokens=480;
  const invalid=()=>{throw new Error('unsupported formula');};
  // The two existing range walkers concatenate text nodes. Keep a readable linear
  // equivalent for structural operators without adding a second copy of the formula.
  const join=s=>'<mtext class="formulaJoin" aria-hidden="true">'+escape(s)+'</mtext>';
  const token=(name,v)=>'<'+name+'>'+escape(v)+'</'+name+'>';
  const row=s=>'<mrow>'+s+'</mrow>';
  const op=s=>token('mo',s);
  const grouped=s=>/<mo>[+−±∓/=<>]/.test(s)?row(join('(')+s+join(')')):s;
  const greek={
    alpha:'α',beta:'β',gamma:'γ',delta:'δ',epsilon:'ϵ',varepsilon:'ε',zeta:'ζ',eta:'η',theta:'θ',vartheta:'ϑ',
    iota:'ι',kappa:'κ',lambda:'λ',mu:'μ',nu:'ν',xi:'ξ',omicron:'ο',pi:'π',rho:'ρ',sigma:'σ',tau:'τ',
    upsilon:'υ',phi:'ϕ',varphi:'φ',chi:'χ',psi:'ψ',omega:'ω',Gamma:'Γ',Delta:'Δ',Theta:'Θ',Lambda:'Λ',
    Xi:'Ξ',Pi:'Π',Sigma:'Σ',Upsilon:'Υ',Phi:'Φ',Psi:'Ψ',Omega:'Ω'
  };
  const symbols={
    cdot:'⋅',times:'×',div:'÷',pm:'±',mp:'∓',leq:'≤',le:'≤',geq:'≥',ge:'≥',lt:'<',gt:'>',ne:'≠',neq:'≠',
    sim:'∼',simeq:'≃',approx:'≈',equiv:'≡',propto:'∝',infty:'∞',to:'→',rightarrow:'→',Rightarrow:'⇒',
    leftarrow:'←',leftrightarrow:'↔',Leftrightarrow:'⇔',rightleftharpoons:'⇌',uparrow:'↑',downarrow:'↓',
    bot:'⊥',perp:'⊥',parallel:'∥',angle:'∠',triangle:'△',circ:'∘',because:'∵',therefore:'∴',degree:'°',
    sum:'∑',prod:'∏',int:'∫',iint:'∬',oint:'∮',partial:'∂',nabla:'∇',in:'∈',notin:'∉',subset:'⊂',
    subseteq:'⊆',supset:'⊃',supseteq:'⊇',cup:'∪',cap:'∩',emptyset:'∅',forall:'∀',exists:'∃',
    dots:'…',ldots:'…',cdots:'⋯',vert:'|',lvert:'|',rvert:'|',langle:'⟨',rangle:'⟩'
  };
  const functions=new Set('sin cos tan cot sec csc arcsin arccos arctan log ln lg exp max min lim det gcd'.split(' '));
  const sub='₀₁₂₃₄₅₆₇₈₉',sup='⁰¹²³⁴⁵⁶⁷⁸⁹';
  const digits=(s,table)=>s.replace(/[0-9]/g,n=>table[n]);
  // Restricted mhchem-style syntax. Require explicit ^ for a charge magnitude:
  // NH4+ is ammonium, Fe^3+ is an iron(III) ion; never infer charges from chemistry.
  function chemistry(raw){
    const arrows={'<=>':'⇌','<->':'↔','->':'→','<-':'←','↑':'↑','↓':'↓','⇌':'⇌','→':'→','=':'='};
    let i=0,out='',group=0,atom=false,parts='';
    while(i<raw.length){
      const t=raw.slice(i);
      const take=pattern=>{const m=t.match(pattern);if(m)i+=m[0].length;return m;};
      let m;
      if((m=take(/^\s+/))){out+=' ';continue;}
      if((m=take(/^(<=>|<->|->|<-|⇌|→)\[([A-Za-z0-9一-鿿 ℃Δ]{1,32})\]/))){
        parts+=token('mtext',out)+'<mover>'+op(arrows[m[1]])+row(join('(')+token('mtext',m[2])+join(')'))+'</mover>';
        out='';atom=false;continue;
      }
      if((m=take(/^(?:<=>|<->|->|<-|↑|↓|⇌|→|=)/))){out+=arrows[m[0]];atom=false;continue;}
      if((m=take(/^\((?:aq|s|l|g)\)/))){out+=m[0];atom=false;continue;}
      if((m=take(/^[A-Z][a-z]?/))){out+=m[0];atom=true;continue;}
      if((m=take(/^\^(?:\{(\d*[+-])\}|(\d*[+-]))/))){
        if(!atom)invalid();
        out+=digits(m[1]||m[2],sup).replace('+','⁺').replace('-','⁻');atom=false;continue;
      }
      if((m=take(/^_(?:\{(\d+)\}|(\d+))/))){
        if(!atom)invalid();
        out+=digits(m[1]||m[2],sub);continue;
      }
      if((m=take(/^\d+/))){out+=atom?digits(m[0],sub):m[0];continue;}
      if(t.startsWith('(')){out+='(';group++;atom=false;i++;continue;}
      if(t.startsWith(')')){if(--group<0)invalid();out+=')';atom=true;i++;continue;}
      if(t.startsWith('·')||t.startsWith('*')){out+='·';atom=false;i++;continue;}
      if(/^[+-]/.test(t)){
        const terminal=atom&&i>0&&!/\s/.test(raw[i-1])&&/^(?:\s|$|\()/.test(t.slice(1));
        if(!terminal&&t[0]==='-')invalid();
        out+=terminal?(t[0]==='+'?'⁺':'⁻'):'+';atom=false;i++;continue;
      }
      invalid();
    }
    if(group||!/[A-Z]/.test(out))invalid();
    return parts?row(parts+token('mtext',out)):token('mtext',out);
  }
  function parse(s){
    let i=0,depth=0,tokens=0,fences=0;
    const space=()=>{while(i<s.length&&/\s/.test(s[i]))i++;};
    const enter=()=>{if(++depth>maxDepth)invalid();};
    const leave=v=>{depth--;return v;};
    function argument(){
      space();
      if(s[i]!=='{')invalid();
      i++;return group('}');
    }
    function literal(chemical){
      space();
      if(s[i++]!=='{')invalid();
      const start=i;
      let level=1;
      while(i<s.length&&level){
        const c=s[i++];
        if(c==='{'&&(!chemical||++level>2))invalid();
        if(c==='}')level--;
        if(c==='\\'||c==='$')invalid();
      }
      if(level)invalid();
      const value=s.slice(start,i-1);
      if(!value.trim())invalid();
      return value;
    }
    function macro(){
      const cmd=s.slice(i).match(/^[A-Za-z]+|^./)?.[0];
      if(!cmd)invalid();
      i+=cmd.length;
      if(Object.hasOwn(greek,cmd))return token('mi',greek[cmd]);
      if(Object.hasOwn(symbols,cmd))return op(symbols[cmd]);
      if(functions.has(cmd))return '<mi mathvariant="normal">'+cmd+'</mi>';
      if(['{','}','%','#','&','$','_'].includes(cmd))return op(cmd);
      if([',',';',':',' ','quad','qquad'].includes(cmd))return token('mtext',cmd==='quad'?' ':cmd==='qquad'?'  ':' ');
      if(cmd==='!')return '<mspace width="0em"></mspace>';
      if(cmd==='text'||cmd==='operatorname')return token('mtext',literal(false));
      if(cmd==='ce')return chemistry(literal(true));
      if(['mathrm','textnormal','mathbf','mathit'].includes(cmd)){
        const mode=cmd==='mathbf'?'bold':cmd==='mathit'?'italic':'normal';
        const prev=variant;variant=mode;const a=argument();variant=prev;return a;
      }
      if(['frac','dfrac','tfrac'].includes(cmd)){
        const a=argument(),b=argument();
        return '<mfrac>'+grouped(a)+row(join('/')+grouped(b))+'</mfrac>';
      }
      if(cmd==='sqrt'){
        space();let index;
        if(s[i]==='['){i++;index=group(']');}
        const a=argument();
        if(index)return '<mroot>'+a+row(join('开')+index+join('次方'))+'</mroot>';
        return '<msqrt>'+join('√(')+a+join(')')+'</msqrt>';
      }
      if(['vec','bar','overline','hat','dot'].includes(cmd)){
        const symbol={vec:'→',bar:'¯',overline:'¯',hat:'^',dot:'˙'}[cmd];
        return '<mover accent="true">'+argument()+op(symbol)+'</mover>';
      }
      if(cmd==='overset'||cmd==='stackrel'||cmd==='underset'){
        const label=argument(),base=argument(),tag=cmd==='underset'?'munder':'mover';
        return '<'+tag+'>'+base+row(join('(')+label+join(')'))+'</'+tag+'>';
      }
      if(cmd==='xrightarrow'||cmd==='xleftarrow'){
        space();let below;
        if(s[i]==='['){i++;below=group(']');}
        const above=argument(),base=op(cmd==='xrightarrow'?'→':'←');
        if(below)return '<munderover>'+base+below+above+'</munderover>';
        return '<mover>'+base+above+'</mover>';
      }
      if(cmd==='left'||cmd==='right'){
        if(cmd==='left')fences++;
        else if(--fences<0)invalid();
        space();
        const c=s[i++];
        if(c==='.')return '<mspace width="0em"></mspace>';
        if(c==='\\'&&['{','}'].includes(s[i]))return op(s[i++]);
        if(!['(',')','[',']','|'].includes(c))invalid();
        return op(c);
      }
      invalid();
    }
    let variant='';
    function atom(single=false){
      if(++tokens>maxTokens||i>=s.length)invalid();
      const c=s[i++];
      if(c==='{')return group('}');
      if(c==='\\')return macro();
      if(/[0-9]/.test(c)){
        const tail=single?'':s.slice(i).match(/^\d*(?:\.\d+)?/)[0];
        i+=tail.length;return token('mn',c+tail);
      }
      if(/[a-zA-Zα-ωΑ-Ω]/u.test(c))return variant?'<mi mathvariant="'+variant+'">'+c+'</mi>':token('mi',c);
      if(/[一-鿿₀-₉⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻℃°]/u.test(c))return token('mtext',c);
      if('+-−*/=≠≈≤≥<>×÷±∓⋅·∶:,.!?()[]|′∠∥⊥∈∉∞∂∑∫△→←↑↓⇌∪∩∅，；。'.includes(c))return op(c==='-'?'−':c);
      invalid();
    }
    function group(end){
      enter();let result='';
      const balance=fences;
      while(i<s.length){
        space();if(i===s.length||s[i]===end)break;
        const base=atom();
        let lower,upper;
        space();
        while(s[i]==='_'||s[i]==='^'){
          const up=s[i++]==='^';
          space();
          if(up?upper:lower)invalid();
          const script=atom(true);
          const marked=row(join(up?'^':'_')+grouped(script));
          if(up)upper=marked;else lower=marked;
          space();
        }
        result+=lower&&upper?'<msubsup>'+base+lower+upper+'</msubsup>':
          lower?'<msub>'+base+lower+'</msub>':upper?'<msup>'+base+upper+'</msup>':base;
      }
      if(!result||balance!==fences||(end&&s[i++]!==end))invalid();
      return leave(row(result));
    }
    return group('');
  }
  function render(value){
    const source=String(value??'');
    if(!/[\\$]/.test(source))return emphasis(escape(source));
    const openers=/\\\(|\\\[|\$\$|\$/g;
    const formulas=[];
    let start=0,html='',m,total=0;
    while((m=openers.exec(source))){
      if(formulas.length>=256||total>=262144)break;
      const open=m[0],at=m.index,from=openers.lastIndex;
      if(at&&source[at-1]==='\\')continue;
      if(open==='$'&&(/[a-zA-Z0-9_$]/.test(source[at-1]||'')||/\s/.test(source[from]||'')))continue;
      const close=open==='\\['?'\\]':open==='\\('?'\\)':open;
      const end=source.indexOf(close,from);
      if(end<0)break;
      const until=end+close.length;
      // Keep spreadsheet references ($B$2) and paired prices as ordinary text.
      if(open==='$'&&(/[a-zA-Z0-9_$]/.test(source[until]||'')||/\s/.test(source[end-1])))continue;
      const raw=source.slice(at,until),inner=source.slice(from,end);
      const display=open==='$$'||open==='\\[';
      let rendered;
      if(inner.length<=maxLength&&inner.trim()&&!inner.includes('$')){
        try{
          const markup=parse(inner);
          rendered='<span class="lumaFormula'+(display?' formulaBlock':'')+'"><math display="'+
            (display?'block':'inline')+'">'+markup+'</math></span>';
        }catch{ /* Preserve the complete original notation. */ }
      }
      // Markers are inserted after HTML escaping. Input cannot create a marker,
      // and the emphasis pass cannot replace stars inside generated MathML.
      html+=escape(source.slice(start,at))+'<f'+formulas.length+'>';
      total+=rendered?.length||0;
      formulas.push(rendered||escape(raw));
      start=openers.lastIndex=until;
    }
    return emphasis(html+escape(source.slice(start))).replace(/<f(\d+)>/g,(_,id)=>formulas[id]);
  }
  return {render};
})();
if(typeof module!=='undefined')module.exports=Formula;
