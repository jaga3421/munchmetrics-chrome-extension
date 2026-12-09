import { nameGraphemes, normalizeWrappedName } from './name';
import { saveWrappedVideo } from './videoStore';

let preparedAudioContext = null;
let preparedAudioBuffer = null;
let preparedAudioPromise = null;

export function primeWrappedSoundtrack(event) {
  const AudioOutput = window.AudioContext || window.webkitAudioContext;
  if (!event?.isTrusted || !AudioOutput) return Promise.resolve(false);

  try {
    if (!preparedAudioContext || preparedAudioContext.state === 'closed') {
      preparedAudioContext = new AudioOutput({ latencyHint: 'interactive' });
    }
    const context = preparedAudioContext;
    const resumed = context.state === 'running' ? Promise.resolve() : context.resume();
    if (!preparedAudioPromise) {
      preparedAudioPromise = fetch(new URL('./soundtrack.mp3', import.meta.url))
        .then((response) => {
          if (!response.ok) throw new Error('Audio unavailable');
          return response.arrayBuffer();
        })
        .then((bytes) => context.decodeAudioData(bytes))
        .then((buffer) => {
          preparedAudioBuffer = buffer;
          return buffer;
        })
        .catch((error) => {
          preparedAudioPromise = null;
          throw error;
        });
    }
    return Promise.all([resumed, preparedAudioPromise]).then(() => true).catch(() => false);
  } catch (_) {
    return Promise.resolve(false);
  }
}

export function mountWrappedFilm(root, score, name, seconds, gesture, videoCallbacks = {}) {
  const get = selector => root.querySelector(selector);
  const canvas = get('canvas'), ctx = canvas.getContext('2d'), portrait = root;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const sheet = get('.wrapped-share-sheet'), share = get('.wrapped-share'), replay = get('.wrapped-replay');
  const actions = get('.wrapped-actions'), done = get('.wrapped-share-done'), status = get('[role=status]'), progress = get('progress');
  const data = {...score}, wrappedName = normalizeWrappedName(name);
  const listeners = new AbortController(), events = { signal: listeners.signal };
  let elapsed = 0, frame = 0, lastTime = null, poster = null, posterBlob = null, posterRevision = 0, disposed = false;
  let recorder = null, recordedChunks = [], recordingStream = null, captureTrack = null;
  let lastReportedSecond = -1, lastCapturedAt = 0;

  const INK='#30212a',PAPER='#fff4ef',SWIGGY='#ff742e',ZOMATO='#f5474c';
  const BODY='"Avenir Next", Avenir, "Segoe UI", Arial, sans-serif';
  const WORDMARK='"Arial Rounded MT Bold", "Trebuchet MS", Arial, sans-serif';
  const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
  const num=new Intl.NumberFormat('en-IN');
  const money=p=>'₹'+num.format(Math.floor(p/100))+(p%100?'.'+String(p%100).padStart(2,'0'):'');
  function hourRange(h){const n=(h+1)%24,mark=v=>v<12?'am':'pm';return (h%12||12)+(mark(n)===mark(h)?'':' '+mark(h))+'-'+(n%12||12)+' '+mark(n);}
  const clamp=v=>Math.min(1,Math.max(0,v)),mix=(a,b,t)=>a+(b-a)*t,TAU=Math.PI*2;
  const easeSamples=Array.from({length:257},(_,i)=>{
    const x=i/256;let lo=0,hi=1;
    for(let j=0;j<18;j++){const t=(lo+hi)/2,v=1-t;if(3*v*v*t*.34+3*v*t*t*.25+t*t*t<x)lo=t;else hi=t;}
    const t=(lo+hi)/2;return t*t*(3-2*t);
  });
  function ease(v){const x=clamp(v)*256,i=Math.floor(x);return x===0?0:i===256?1:mix(easeSamples[i],easeSamples[i+1],x-i);}
  const out=ease;
  const INTRO_SECONDS=4, OUTRO_SECONDS=8;
  const METRICS=[
    {key:'spend'},{key:'days'},{key:'orders'},{key:'average'},{key:'largest'},
    {key:'busy'},{key:'high'},{key:'clock'},{key:'dish'},{key:'restaurant'}
  ];
  function timeline(seconds){
    return [...METRICS,{key:'ending'}].map((scene,i)=>({...scene,start:INTRO_SECONDS+i*seconds}));
  }
  const BEAT_SECONDS=seconds===2?2:4,SCENES=timeline(BEAT_SECONDS),DURATION=SCENES.at(-1).start+OUTRO_SECONDS;
  function text(c,str,x,y,size,color,options={}){
    const value=String(str),max=options.max??9999,face=options.face||BODY,weight=options.weight||550;
    c.save();c.translate(x,y);c.textBaseline='alphabetic';c.textAlign=options.align||'left';
    c.font=weight+' '+size+'px '+face;
    if('letterSpacing' in c)c.letterSpacing=(options.track||0)+'px';
    let width=c.measureText(value).width;
    if(width>max){const ratio=max/width;size*=ratio;c.font=weight+' '+size+'px '+face;if('letterSpacing' in c)c.letterSpacing=(options.track||0)*ratio+'px';width=c.measureText(value).width;}
    c.fillStyle=color;c.fillText(value,0,0,max);c.restore();return Math.min(width,max);
  }
  const END_CTA='Google "Munchmetrics" for your '+data.year+' food spend recap.';
  function wrappedTitle(){return wrappedName?'Munchmetrics × '+wrappedName:'Munchmetrics';}
  function identityLines(c,value,width,size,weight){
    c.save();c.font=weight+' '+size+'px '+BODY;
    let lines=[''];
    for(const glyph of nameGraphemes(value)){
      const i=lines.length-1,next=lines[i]+glyph;
      if(c.measureText(next).width<=width||!lines[i]){lines[i]=next;continue;}
      const space=next.lastIndexOf(' ');
      if(space>next.length*.48){lines[i]=next.slice(0,space);lines.push(next.slice(space+1));}
      else lines.push(glyph.trimStart());
    }
    c.restore();return lines.filter(Boolean);
  }
  function identityLayout(c,value,width,size,weight){
    let lines=identityLines(c,value,width,size,weight);
    while(lines.length>2&&size>12){
      size-=.5;lines=identityLines(c,value,width,size,weight);
    }
    if(lines.length>2)lines=[lines[0],lines.slice(1).join('')];
    return {lines,size};
  }
  function filmHeader(c,lightness){
    const color=blend('#f1d3cc','#664750',lightness);
    const {lines,size}=identityLayout(c,wrappedTitle(),312,14,560);
    const y=lines.length===1?30:22;
    lines.forEach((line,i)=>text(c,line,180,y+17*i,size,color,{weight:560,align:'center',max:312}));
  }
  function rule(c,x,y,x2,y2,color,w=1){c.strokeStyle=color;c.lineWidth=w;c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.stroke();}
  function disk(c,x,y,r,color){c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,TAU);c.fill();}
  const bold=(c,s,x,y,size,color,max=320,opt={})=>text(c,s,x,y,size,color,{weight:650,max,track:-size*.047,...opt});
  function blend(a,b,p){
    const ch=(hex,i)=>parseInt(hex.slice(i,i+2),16);
    return 'rgb('+[1,3,5].map(i=>Math.round(mix(ch(a,i),ch(b,i),p))).join(',')+')';
  }
  const cameraFraming=key=>key==='largest'?{y:data?.rankArtY??508,scale:.65}:key==='orders'?{y:420,scale:.94}:{y:400,scale:1};
  const radians=Math.PI/180;
  const sceneTransitionSeconds=index=>index===0?.94:.70;
  // The camera follows a shallow oval in front of the object. Its track parameter
  // advances continuously; the horizontal viewing angle rounds each outer bend.
  function resetOrbit(){resetOrbit.cache=null;}
  function orbitSchedule(){
    if(resetOrbit.cache?.scenes===SCENES)return resetOrbit.cache;
    const beat=BEAT_SECONDS,step=Math.PI/4,amplitude=.62,crest=.15,launch=.18,finalCruise=7*radians;
    const edge=1+amplitude*Math.cos(TAU*crest);
    return resetOrbit.cache={scenes:SCENES,beat,step,amplitude,crest,launch,finalCruise,
      lastWarp:1-finalCruise*beat/(step*edge),ending:SCENES.find(s=>s.key==='ending').start};
  }
  function smoothVelocity(u){return u*u*u*(10+u*(6*u-15));}
  function smoothSlope(u){return 30*u*u*(1-u)*(1-u);}
  function orbitDrive(t){
    if(t<=INTRO_SECONDS)return {track:0,phase:0,rate:0};
    const s=orbitSchedule();
    let track,speed;
    if(t>=s.ending){
      const local=t-s.ending,tau=.42,k=1-s.lastWarp;
      const curvature=s.step*s.amplitude*TAU*Math.sin(TAU*s.crest)*k*k/(s.beat*s.beat);
      const decay=Math.exp(-local/tau);
      track=METRICS.length*s.step+s.finalCruise*local+.5*curvature*local*local*decay;
      speed=s.finalCruise+curvature*local*(1-.5*local/tau)*decay;
    }else{
      const progress=(t-INTRO_SECONDS)/s.beat,i=Math.floor(progress),u=progress-i;
      let h=u,dh=1;
      if(i===0&&u<s.launch){
        const j=u/s.launch;h=u*smoothVelocity(j);dh=smoothVelocity(j)+j*smoothSlope(j);
      }else if(i===METRICS.length-1&&u>.43){
        const j=(u-.43)/.57,b=smoothVelocity(j);
        h=u+s.lastWarp*(1-u)*b;dh=1-s.lastWarp*b+s.lastWarp*(1-u)*smoothSlope(j)/.57;
      }
      const a=TAU*(h-s.crest),turn=h+s.amplitude*(Math.sin(a)+Math.sin(TAU*s.crest))/TAU;
      track=s.step*(i+turn);speed=s.step/s.beat*(1+s.amplitude*Math.cos(a))*dh;
    }
    const sn=Math.sin(track),cs=Math.cos(track),limit=32*radians;
    return {track,phase:limit*sn*(.9+.1*sn*sn),rate:limit*cs*(.9+.3*sn*sn)*speed};
  }
  function modelCamera(t){
    const frame=frameAt(t),a=cameraFraming(SCENES[frame.a]?.key||'intro');
    const b=frame.a===frame.b?a:cameraFraming(SCENES[frame.b]?.key||'intro');
    const s=smoothVelocity(frame.p),centerY=mix(a.y,b.y,s),scale=mix(a.scale,b.scale,s);
    if(t<=INTRO_SECONDS)return {ex:0,ey:0,ez:600,fx:0,fy:0,fz:-1,rx:1,rz:0,downX:0,downY:1,downZ:0,
      distance:600,focal:600,centerY,scale,faceSide:1};
    const drive=orbitDrive(t),age=t-INTRO_SECONDS,daysIndex=SCENES.findIndex(sc=>sc.key==='days'),days=SCENES[daysIndex].start;
    const daysFrame=frameAt(t),fromDays=daysFrame.a===daysIndex,toDays=daysFrame.b===daysIndex;
    const calendarFront=fromDays&&toDays?1:toDays?ease(daysFrame.p):fromDays?1-ease(daysFrame.p):0;
    const cal=smoothVelocity(clamp((t-days)/.5))*smoothVelocity(clamp((days+BEAT_SECONDS-t)/.5));
    const depth=1-Math.cos(drive.track);
    const orbitElevation=(4.2*smoothVelocity(clamp(age/.75))+1.1*depth+3.2*cal)*radians;
    const elevation=mix(orbitElevation,2.2*radians,calendarFront);
    // Depth and elevation keep moving at the lateral extrema. There is no direction snap.
    const distance=600-8*depth,az=mix(drive.phase,0,calendarFront),ca=Math.cos(az),sa=Math.sin(az),ce=Math.cos(elevation),se=Math.sin(elevation);
    return {ex:distance*sa*ce,ey:-distance*se,ez:distance*ca*ce,fx:-sa*ce,fy:se,fz:-ca*ce,rx:ca,rz:-sa,
      downX:sa*se,downY:ce,downZ:ca*se,distance,focal:600,centerY,scale,faceSide:1};
  }
  function projectModel(c,x,y,z) {
    const dx=x-c.ex,dy=y-c.ey,dz=z-c.ez;
    const depth=dx*c.fx+dy*c.fy+dz*c.fz;
    const scale=c.focal*c.scale/Math.max(80,depth);
    return {x:180+(dx*c.rx+dz*c.rz)*scale,y:c.centerY+(dx*c.downX+dy*c.downY+dz*c.downZ)*scale,
      z:c.distance-depth,scale};
  }
  function projectedLabel(time,key,x,y,z=0){return projectModel(modelCamera(time),x-180,y-400,z);}
  function providerBillboard(c,camera,label,x,y,z){
    const p=projectModel(camera,x,y,z);
    const right=projectModel(camera,x+camera.rx,y,z+camera.rz);
    const down=projectModel(camera,x+camera.downX,y+camera.downY,z+camera.downZ);
    c.save();c.transform(right.x-p.x,right.y-p.y,down.x-p.x,down.y-p.y,p.x,p.y);
    text(c,label,0,0,15,PAPER,{weight:620,max:128,align:'center'});c.restore();
  }
  function sources(d,joiner=' and '){return [...d.rows].sort((a,b)=>a.key==='z'?-1:b.key==='z'?1:0).map(r=>r.name).join(joiner);}
  function shortDate(day){return new Date(Date.UTC(data.year,0,day)).toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});}
const ordersText=n=>n+' '+(n===1?'order':'orders');
function nameLead(stat){
  if(!stat.n)return '';
  if(stat.ties<=3)return stat.names.join(' + ');
  return stat.names.slice(0,2).join(' + ')+' + '+(stat.ties-2)+' others';
}
function writtenScore(d){
  if(!d.orders)return 'No '+data.year+' orders yet.';
  const spent=d.priced?'Recorded expense '+money(d.paise)+' across '+ordersText(d.priced)+' with prices. Average '+money(d.average)+'.':'No prices recorded.';
  const providers=d.rows.map(r=>r.name+' '+ordersText(r.orders)).join(', ')+'.';
  const named=(stat,label)=>stat.n?label+': '+stat.names.join(', ')+'. '+(stat.ties>1?'Each appears':'Appears')+' on '+stat.n+' of '+ordersText(d.orders)+'.':'No '+label.toLowerCase()+' recorded.';
  const peak=d.peak.indices.length?d.peak.indices.map(hourRange).join(', ')+', '+ordersText(d.peak.max)+(d.peak.indices.length>1?' each.':'.'):'No order times recorded.';
  const months=(indices)=>indices.map(i=>MONTHS[i]).join(', ');
  const ranks=(d.topOrders||[]).map(r=>money(r.cost)+(r.venue?' at '+r.venue:', restaurant name unavailable')+', '+rankDate(r)).join('. ');
  return [wrappedName?wrappedTitle()+'.':'',ordersText(d.orders)+' in '+data.year+' so far.',providers,spent,d.dated?d.days+' known order '+(d.days===1?'day.':'days.'):'No order dates recorded.',
    d.busy.indices.length?'Busiest months: '+months(d.busy.indices)+', '+ordersText(d.busy.max)+(d.busy.indices.length>1?' each.':'.'):'No order months recorded.',
    d.high.indices.length?'Highest recorded monthly spend: '+months(d.high.indices)+', '+money(d.high.max)+'.':'No monthly spend recorded.',
    peak,named(d.dish,'Dish names'),named(d.restaurant,'Restaurant names'),ranks&&'Largest recorded orders: '+ranks+'.',END_CTA].filter(Boolean).join(' ');
}

const PARTICLE_LIMIT=1080;
const particleIllustrations=(()=>{
  const W=256,H=184,cx=180,cy=400,turn=Math.PI*2;
  const clamp=n=>Math.max(0,Math.min(1,n));
  const lerp=(a,b,p)=>a+(b-a)*p;

  const exact=new Set(['orders','largest','busy','months','high','clock']);
  const blush=['#c1838c','#e0a19d','#f1b7ae','#ffded0','#a16776','#d89da1'];
  const identity={s:'#ff772f',z:'#f74e54'};
  let targets=Object.create(null);
  const points = new Float32Array(PARTICLE_LIMIT*10);
  const depthOrder = Array.from({length:PARTICLE_LIMIT},(_,i)=>i);
  // Each point carries a persistent light identity, including its pulse rate and phase.
  const ids = Array.from({length:PARTICLE_LIMIT},(_,i)=>({
    phase:hash(i,12)*turn,period:2.5+hash(i,23)*2.0,drift:hash(i,18)*turn,
    scatter:hash(i,13),focus:hash(i,35),hot:hash(i,42)<.105,
    z:0
  }));
  const colorCache=new Map(),sprites=new Map();
  function hash(i,s=0){const q=Math.sin((i+11)*78.233+(s+1)*31.743)*43758.5453;return q-Math.floor(q);}
  function colorOf(hex){
    if(!colorCache.has(hex))colorCache.set(hex,[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255));
    return colorCache.get(hex);
  }
  // The fragment shader and Canvas fallback share one projected point stream.
  // Draw into a tightly cropped transparent layer to leave the type pass sharp.
  const layerTop=186,layerHeight=414,fieldWidth=360;
  let gpu,glAttempted=false;
  function makePointLayer(){
    const surface=document.createElement('canvas');
    const gl=surface.getContext('webgl',{alpha:true,antialias:false,depth:false,stencil:false,premultipliedAlpha:true,preserveDrawingBuffer:false});
    if(!gl)return null;
    const program=gl.createProgram(),shaders=[];
    const vert='attribute vec3 positionRadius;attribute vec3 tint;attribute vec2 lighting;attribute vec2 tail;'+
      'uniform float ratio;varying mediump vec3 color;varying mediump vec2 shine;varying mediump vec3 streak;void main(){'+
      'gl_Position=vec4(positionRadius.x/180.-1.,1.-(positionRadius.y-186.)/207.,0.,1.);'+
      'float r=max(.25,positionRadius.z);float range=4.5+length(tail)/r;gl_PointSize=max(1.,2.*r*range*ratio);'+
      'streak=vec3(tail/r,range);color=tint;shine=lighting;}';
    const frag='precision mediump float;varying mediump vec3 color;varying mediump vec2 shine;varying mediump vec3 streak;uniform float dark;void main(){'+
      'vec2 p=(gl_PointCoord-.5)*2.*streak.z;float r2=dot(p,p);vec2 trail=streak.xy;float len2=dot(trail,trail);'+
      'float u=clamp(dot(p,trail)/max(.001,len2),0.,1.);vec2 delta=p-u*trail;float trailD=dot(delta,delta);if(r2>20.2&&trailD>7.)discard;'+
      'float core=exp(-1.40*r2),mid=exp(-.53*r2),bloom=exp(-.205*r2),hot=shine.y;'+
      'float wake=(1.-u)*(1.-u)*exp(-2.6*trailD)*smoothstep(.6,4.,len2)*hot*.33;'+
      'float al=clamp(shine.x*(.93*core+.16*mid+mix(.019,.145,hot)*bloom+wake),0.,.995);'+
      'vec3 blush=vec3(1.,.81,.78),pearl=vec3(1.,.948,.912);vec3 rim=mix(color,blush,dark*.25+hot*.08);'+
      'vec3 source=mix(rim,color,core);source=mix(source,pearl,hot*core*(.27+.65*dark));gl_FragColor=vec4(source*al,al);}';
    function attach(type,source){
      const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){gl.deleteShader(shader);return false;}
      gl.attachShader(program,shader);shaders.push(shader);return true;
    }
    if(!attach(gl.VERTEX_SHADER,vert)||!attach(gl.FRAGMENT_SHADER,frag)){shaders.forEach(s=>gl.deleteShader(s));gl.deleteProgram(program);return null;}
    gl.linkProgram(program);shaders.forEach(s=>gl.deleteShader(s));
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)){gl.deleteProgram(program);return null;}
    const buffer=gl.createBuffer(), ratioLoc=gl.getUniformLocation(program,'ratio'),darkLoc=gl.getUniformLocation(program,'dark');
    gl.useProgram(program);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,points.byteLength,gl.DYNAMIC_DRAW);
    for(const [name,size,offset] of [['positionRadius',3,0],['tint',3,12],['lighting',2,24],['tail',2,32]]){
      const slot=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(slot);gl.vertexAttribPointer(slot,size,gl.FLOAT,false,40,offset);
    }
    gl.disable(gl.DEPTH_TEST);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.clearColor(0,0,0,0);
    let lost=false;
    surface.addEventListener('webglcontextlost',event=>{event.preventDefault();lost=true;});
    function render(c,field){
      if(lost||gl.isContextLost())return false;
      const transform=c.getTransform(),scale=Math.max(1,Math.min(3,Math.hypot(transform.a,transform.b)));
      const width=Math.round(fieldWidth*scale),height=Math.round(layerHeight*scale);
      if(surface.width!==width||surface.height!==height){surface.width=width;surface.height=height;}
      gl.viewport(0,0,width,height);gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(ratioLoc,width/fieldWidth);gl.uniform1f(darkLoc,field);
      gl.bufferSubData(gl.ARRAY_BUFFER,0,points);gl.drawArrays(gl.POINTS,0,PARTICLE_LIMIT);
      c.drawImage(surface,0,layerTop,fieldWidth,layerHeight);return true;
    }
    render.dispose=()=>{gl.deleteBuffer(buffer);gl.deleteProgram(program);gl.getExtension('WEBGL_lose_context')?.loseContext();};
    return render;
  }
  function softStamp(tint,isHot,dark){
    const rgb=tint.map(v=>Math.round(v*15+.001)*17),key=rgb.join(',')+':'+Number(isHot)+':'+Number(dark);
    let stamp=sprites.get(key);if(stamp)return stamp;
    // Limit memory when endpoint pigments cross during repeated transitions.
    if(sprites.size>1400)sprites.clear();
    stamp=document.createElement('canvas');stamp.width=stamp.height=32;const c=stamp.getContext('2d');
    const center=rgb.map((v,i)=>Math.round(lerp(v,[255,239,229][i],isHot?(dark?.75:.24):0)));
    const rim=rgb.map((v,i)=>Math.round(lerp(v,[255,210,204][i],dark?.23:.04)));
    const g=c.createRadialGradient(16,16,0,16,16,16);
    const rgba=(c,a)=>'rgba('+c.join(',')+','+a+')';
    g.addColorStop(0,rgba(center,1));g.addColorStop(.12,rgba(center,.82));g.addColorStop(.23,rgba(rgb,.35));
    g.addColorStop(.42,rgba(rim,isHot?.19:.054));g.addColorStop(.69,rgba(rim,isHot?.041:.008));g.addColorStop(1,rgba(rim,0));
    c.fillStyle=g;c.fillRect(0,0,32,32);sprites.set(key,stamp);return stamp;
  }
  function paintSoftware(c,opacity,field){
    for(const i of depthOrder){
      const k=i*10,r=points[k+2]*4.5;if(r<=.05)continue;
      const stamp=softStamp([points[k+3],points[k+4],points[k+5]],points[k+7]>.2,field>.5);
      if(Math.hypot(points[k+8],points[k+9])>1.05){
        for(let j=4;j>=1;j--){const u=j/5;
          c.globalAlpha=opacity*.15*(1-u)*points[k+7];
          c.drawImage(stamp,points[k]+points[k+8]*u-r,points[k+1]+points[k+9]*u-r,r*2,r*2);}
      }
      c.globalAlpha=opacity*Math.min(1,points[k+6]);
      c.drawImage(stamp,points[k]-r,points[k+1]-r,r*2,r*2);
    }
  }
  function surface(name) {
    const b=document.createElement('canvas');b.width=W;b.height=H;const q=b.getContext('2d',{willReadFrequently:true});
    const mat=(id,z=0)=>'rgb('+(18+id*32)+','+(100+z)+',0)';
    function path(draw,id,z=0){q.fillStyle=mat(id,z);q.beginPath();draw();q.fill();}
    function rect(x,y,w,h,id,z=0,r=0){path(()=>{if(r)q.roundRect(x,y,w,h,r);else q.rect(x,y,w,h);},id,z);}
    function oval(x,y,rx,ry,id,z=0,a=0){path(()=>q.ellipse(x,y,rx,ry,a,0,turn),id,z);}
    function poly(pts,id,z=0){path(()=>{q.moveTo(...pts[0]);for(let i=1;i<pts.length;i++)q.lineTo(...pts[i]);q.closePath();},id,z);}
    function line(pts,w,id,z=0){q.strokeStyle=mat(id,z);q.lineWidth=w;q.lineCap='round';q.lineJoin='round';q.beginPath();q.moveTo(...pts[0]);for(let i=1;i<pts.length;i++)q.lineTo(...pts[i]);q.stroke();}
    function hole(draw){q.save();q.globalCompositeOperation='destination-out';draw();q.restore();}
    if(name==='days'){
      // A bound tabletop calendar with a clear month band, spiral rings, and a real 7 x 4 date grid.
      rect(55,18,148,157,4,-4,12);
      rect(51,14,148,157,2,0,12);
      rect(54,17,142,150,0,5,9);
      rect(54,17,142,35,4,10,8);
      rect(57,46,136,2,3,11,1);
      [72,108,144,180].forEach((x)=>{
        oval(x,14,5.5,8.5,2,15);
        rect(x-2,6,4,17,3,13,2);
      });
      for(let col=0;col<7;col++){
        const x=65+col*17.1;
        oval(x,59,2.1,2.1,3,12);
        for(let row=0;row<4;row++){
          const y=78+row*19.3,chosen=row===2&&col===4;
          if(chosen){
            rect(x-6.2,y-6.8,12.4,13.6,4,12,4);
            oval(x,y,.9,.9,0,13);
          }else{
            rect(x-4.1,y-3.2,8.2,6.4,(row+col)%5===0?3:2,10,2);
          }
        }
      }
    }else if(name==='orders'){
      // One loop and two folded side panels give the bag its silhouette.
      path(()=>{q.moveTo(88,67);q.bezierCurveTo(87,6,157,5,162,65);q.lineTo(148,68);q.bezierCurveTo(145,24,105,25,104,68);q.closePath();},2,0);
      poly([[63,57],[183,54],[209,151],[184,164],[46,157]],1,2);
      poly([[161,58],[182,54],[209,151],[183,163],[170,141]],4,4);
      poly([[63,57],[161,58],[169,72],[61,75]],3,8);
      poly([[61,75],[169,72],[183,163],[46,157]],2,6);
      poly([[46,157],[71,141],[168,144],[183,163]],1,9);
    }else if(name==='average'){
      // Weight hangs on two open triangles above broad, shallow bowls.
      poly([[116,70],[135,70],[140,141],[112,141]],1,6);
      rect(91,142,69,12,2,7,5);rect(78,151,96,10,0,6,4);
      line([[48,54],[199,47]],12,2,9);oval(125,53,13,13,3,11);
      [[54,53],[193,48]].forEach(([x,y])=>{
        line([[x-28,y+51],[x,y+1],[x+28,y+51]],7,1,5);
        path(()=>{q.moveTo(x-36,y+49);q.lineTo(x+36,y+49);q.bezierCurveTo(x+29,y+86,x-26,y+86,x-36,y+49);q.closePath();},2,9);
        rect(x-36,y+47,72,9,0,10,4);
      });
    }else if(name==='bill'){
      q.save();q.translate(128,92);q.rotate(-.13);
      path(()=>{q.moveTo(-49,-65);for(let i=0;i<6;i++){q.lineTo(-40+i*15,-59);q.lineTo(-32+i*15,-65);}
        q.lineTo(50,-65);q.lineTo(50,63);for(let i=0;i<6;i++){q.lineTo(41-i*15,57);q.lineTo(33-i*15,64);}
        q.lineTo(-49,63);q.closePath();},2,3);
      hole(()=>{
        rect(-32,-42,46,9,0,0,1);rect(-32,-18,62,8,0,0,1);rect(-32,1,40,8,0,0,1);
        rect(17,1,13,8,0);rect(-32,20,49,8,0,0,1);rect(-6,39,36,8,0,0,1);
      });q.restore();
    }
    return q.getImageData(0,0,W,H).data;
  }
  // Local relief surfaces, sampled once. The optional normal is available for rim lighting.
  function instrumentMesh(count, dark, seed) {
    const points=[],tau=Math.PI*2;
    const pigment=dark?{
      face:'#b96c77',reverse:'#a45968',wall:'#e09291',rim:'#ffc7b7',
      glint:'#fff0df',inset:'#df9596',mark:'#ffe4cf',minute:'#ffb5a8',pin:'#fff2dd'
    }:{
      face:'#ad7782',reverse:'#b5808c',wall:'#a85b6c',rim:'#8f3450',
      glint:'#7b1f43',inset:'#ae6876',mark:'#661733',minute:'#922f53',pin:'#61162f'
    };
    const frac=x=>x-Math.floor(x);
    function put(x,y,z,r,color,nx=0,ny=0,nz=1,handRole=0) {
      points.push({x:180+x,y:400+y,z,r,color,shade:0,nx,ny,nz,handRole});
    }
    function groups(specs) {
      const sum=specs.reduce((a,v)=>a+v[0],0);
      let cumulative=0,done=0;
      for(const [weight,sample] of specs){
        cumulative+=weight;const end=Math.round(count*cumulative/sum),n=end-done;
        for(let i=0;i<n;i++){
          const j=done+i;
          sample(i,n,(i+.5)/n,frac(.173+(i+.5)*.61803398875),hash(j,seed),hash(j,seed+7));
        }
        done=end;
      }
      return points;
    }
    function ring(radius,z,width,r,shade,axis=-.5) {
      return (i,n,u,v,w,q)=>{
        const a=tau*(u+(w-.5)*.43/n),cs=Math.cos(a),sn=Math.sin(a),rr=radius+(v-.5)*width;
        const lit=cs*axis+sn*(-.766)>.62;
        put(cs*rr,sn*rr,z+(q-.5)*.8,r*(.87+.24*w),lit?pigment.glint:pigment[shade],cs*.24,sn*.24,.97);
      };
    }
    function edge(radius,z0,z1,reeds) {
      return (i,n,u,v,w,q)=>{
        // Rows along the cylinder's axis reveal its thickness even at oblique angles.
        const ridge=i%reeds,row=Math.floor(i/reeds),rows=Math.floor((n-1-ridge)/reeds)+1;
        const a=tau*(ridge+(q-.5)*.23)/reeds,cs=Math.cos(a),sn=Math.sin(a);
        const z=z0+(z1-z0)*((row+.5+(v-.5)*.22)/rows),rr=radius+(ridge%2===0?.15:-.45);
        put(rr*cs,rr*sn,z,1.63+.18*w,ridge%3===0?pigment.rim:pigment.wall,cs,sn,0);
      };
    }
    return {groups,put,ring,edge,pigment,tau};
  }

  function makeExpensePoints(n, dark=false) {
    const mesh=instrumentMesh(n,dark,113),{groups,put,ring,edge,pigment,tau}=mesh;
    // A pair of parallel bars, one bowl and a descending diagonal define the rupee.
    // The same centerlines create its raised face, sidewall and clear area on the coin.
    const paths=[[[-29,-36],[30,-36]],[[-29,-20],[26,-20]]];
    const bowl=[];
    for(let j=0;j<=22;j++){
      const t=j/22,s=1-t;
      bowl.push([s*s*s*(-11)+3*s*s*t*22+3*s*t*t*20+t*t*t*(-22),
                 s*s*s*(-36)+3*s*s*t*(-36)+3*s*t*t*1+t*t*t*1]);
    }
    paths.push(bowl,[[-22,1],[23,42]]);
    const segs=[];let total=0;
    for(const path of paths)for(let j=1;j<path.length;j++){
      const a=path[j-1],b=path[j],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
      segs.push({x:a[0],y:a[1],dx,dy,len,start:total});total+=len;
    }
    function distance(x,y){
      let d=Infinity;
      for(const s of segs){
        const t=Math.max(0,Math.min(1,((x-s.x)*s.dx+(y-s.y)*s.dy)/(s.len*s.len)));
        d=Math.min(d,Math.hypot(x-s.x-t*s.dx,y-s.y-t*s.dy));
      }
      return d;
    }
    function glyph(wall) {
      return (i,n,u,v,w,q)=>{
        const p=u*total,s=segs.find(s=>p<=s.start+s.len)||segs[segs.length-1],t=(p-s.start)/s.len;
        const nx=-s.dy/s.len,ny=s.dx/s.len,width=3.95;
        const off=wall?(i%2?width:-width):(2*v-1)*width;
        put(s.x+t*s.dx+nx*off,s.y+t*s.dy+ny*off,wall?8+w*6:14+(q-.5)*.55,
          wall?1.23:2.40+.28*w,wall?pigment.wall:pigment.mark,
          wall?nx*Math.sign(off):0,wall?ny*Math.sign(off):0,wall?0:1);
      };
    }
    return groups([
      [356,glyph(false)],[90,glyph(true)],
      [151,ring(70.9,9,2.6,2.06,'rim')],[90,ring(62.9,7.1,1.4,1.43,'inset')],
      [170,edge(72,-14,7,54)],
      [57,ring(69.8,-14.6,1.6,1.12,'wall')],
      [122,(i,n,u,v,w,q)=>{
        let x=0,y=0;
        for(let k=0;k<38;k++){
          const r=58.7*Math.sqrt(k?hash(i,119+k):u),a=tau*(k?hash(i,163+k):v);
          x=r*Math.cos(a);y=r*Math.sin(a);if(distance(x,y)>11)break;
        }
        put(x,y,4.7+1.7*(1-(x*x+y*y)/(60*60)),.98+.42*w,pigment.face);
      }],
      [44,(i,n,u,v,w,q)=>{
        // Reverse relief sits at the negative-z face, dim enough to leave the front readable.
        const a=tau*v,r=39+20*u;put(Math.cos(a)*r,Math.sin(a)*r,-14.2,.77+.20*w,pigment.reverse,0,0,-1);
      }]
    ]);
  }

  // Both utensils are modelled in real relief, with a separate hollow bowl, neck and four tines.
  function makeTablewarePoints(n) {
    const {groups,put,tau}=instrumentMesh(n,true,231);
    const wine='#f9cabe',ruby='#e5a49e',rose='#ab7888',shine='#ffe5ce';
    function place(side,x,y,z,r,color){
      const a=side<0?-.092:.092,ca=Math.cos(a),sa=Math.sin(a);
      put((side<0?-43:42)+x*ca-y*sa,x*sa+y*ca,z,r,color);
    }
    function handle(side){
      return (i,n,u,v,w,q)=>{
        const y=-3+u*84;
        const width=2.65+4.15*Math.sin(Math.PI*Math.max(0,(u-.16)/.84)/2)**2;
        const cap=u>.94?Math.sqrt(Math.max(.03,1-((u-.94)/.06)**2)):1;
        const angle=tau*v,co=Math.cos(angle),si=Math.sin(angle);
        place(side,width*cap*co,y,2.8*si*cap+1.7*Math.sin(u*Math.PI),
          1.74+.30*w,co<-.54?shine:si>.35?ruby:rose);
      };
    }
    return groups([
      [241,(i,n,u,v,w,q)=>{
        const tine=i%4,row=Math.floor(i/4),lane=row%3,rows=Math.floor((n-1-tine)/4)+1;
        const along=Math.floor(row/3),steps=Math.max(1,Math.floor((rows-1-lane)/3)+1);
        const t=(along+.5)/steps,width=.62+1.29*Math.min(1,t/.18),x=(tine-1.5)*12.3;
        place(-1,x+(lane-1)*width,-78+53*t,4.7*Math.cos(Math.PI*t)-1.4+(lane===1?1.1:0),
          1.54+.14*w,lane===0?wine:lane===1?ruby:rose);
      }],
      [128,(i,n,u,v,w,q)=>{
        const y=-27+29*u,half=3.0+20.4*(1-u*u*(3-2*u)),side=q<.18?-1:1;
        place(-1,(v*2-1)*half,y,-5.1+u*5.1+side*2.4,1.91+.25*w,side<0?rose:ruby);
      }],
      [155,handle(-1)],[152,handle(1)],
      [47,(i,n,u,v,w,q)=>{
        const a=tau*v;place(1,(3.2+2*u)*Math.cos(a),-2-u*20,1.6*Math.sin(a)-2.2*u,
          1.7+.32*w,ruby);
      }],
      [202,(i,n,u,v,w,q)=>{
        const t=Math.sqrt(u),a=tau*v,cs=Math.cos(a),sn=Math.sin(a);
        // The depression and convex back meet at the bright oval lip.
        const x=26*t*cs*(1-.16*t*sn),y=-46+35*t*sn,z=-(1-t*t)*12-(q<.16?2.9:0);
        place(1,x,y,z,1.48+.46*w,t<.39?rose:(cs<-.3?shine:ruby));
      }],
      [155,(i,n,u,v,w,q)=>{
        const a=tau*u,cs=Math.cos(a),sn=Math.sin(a),rim=1+(v-.5)*.077;
        place(1,26*rim*cs*(1-.16*sn),-46+35*rim*sn,.2+(q-.5)*2.6,
          2.02+.22*w,cs<.32?wine:ruby);
      }]
    ]);
  }

  function makeStorefrontPoints(n) {
    const {groups,put,tau}=instrumentMesh(n,true,419);
    const cream='#ffe0c6',peach='#f4ac9e',coral='#d97e80',blush='#b8717b',glass='#9a6471';
    function rail(a,b,r,color){
      return (i,n,u,v,w,q)=>{
        put(lerp(a[0],b[0],u)+(v-.5)*r,lerp(a[1],b[1],u)+(w-.5)*r,
            lerp(a[2],b[2],u)+(q-.5)*r,1.7+.37*w,color);
      };
    }
    function strip(lines,r,color) {
      const lens=lines.map(([a,b])=>Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]));
      const sum=lens.reduce((a,b)=>a+b,0),funcs=lines.map(([a,b])=>rail(a,b,r,color));
      return (i,n,u,v,w,q)=>{
        let d=u*sum,k=0;while(k<lens.length-1&&d>=lens[k]){d-=lens[k];k++;}
        funcs[k](i,n,d/lens[k],v,w,q);
      };
    }
    const pane=(x1,x2,y1,y2,z)=>[
      [[x1,y1,z],[x2,y1,z]],[[x2,y1,z],[x2,y2,z]],[[x2,y2,z],[x1,y2,z]],[[x1,y2,z],[x1,y1,z]]
    ];
    const build=[
      // Projecting striped canvas awning, above glazed bays and a recessed central door.
      [231,(i,n,u,v,w,q)=>{
        const stripe=i%7,position=(stripe+v)/7,half=80+12*u;
        put((position*2-1)*half,-43+28*u-2*Math.sin(Math.PI*u),2+25*u,
          1.72+.27*w,stripe%2?blush:cream);
      }],
      [133,(i,n,u,v,w,q)=>{
        const stripe=i%7,row=Math.floor(i/7),cols=Math.floor((n-1-stripe)/7)+1;
        const t=(row+.5)/cols,hem=7+10*Math.sin(t*Math.PI);
        const y=-15+hem*(row%3===1?w:1);
        put(-92+184*(stripe+t)/7,y,27+1.8*Math.sin(t*Math.PI),1.75+.3*w,stripe%2?coral:cream);
      }],
      [66,(i,n,u,v,w,q)=>{put(-81+162*u,-58+12*v,-1+2*q,1.55+.28*w,coral);}],
      [76,strip([[[-83,-58,0],[83,-58,0]],[[-84,-45,3],[84,-45,3]],[[-83,56,2],[83,56,2]]],2.2,peach)],
      [161,strip([...pane(-74,-15,3,43,4),...pane(34,74,3,43,4),[[-45,4,4],[-45,43,4]],[[54,4,4],[54,43,4]]],2.6,peach)],
      [76,strip([...pane(-7,26,-1,55,-4),[[-6,28,-4],[25,28,-4]]],2.7,cream)],
      [43,strip([[[-82,-34,1],[-82,55,1]],[[82,-34,1],[82,55,1]]],5.6,peach)],
      [60,(i,n,u,v,w,q)=>{put(-88+176*u,56+6*v,3+(q-.5)*9,1.72+.16*w,cream);}],
      [55,(i,n,u,v,w,q)=>{
        const side=i%2?-1:1;put(side*81,-49+103*u,-20+20*v,1.18+.2*w,blush);
      }],
      [61,(i,n,u,v,w,q)=>{
        const left=i%2===0,x=left?-72+55*u:36+35*u;put(x,5+36*v,-13,1.04+.17*w,glass);
      }],
      [42,strip([[[-67,30,-9],[-54,12,-9]],[[-36,30,-9],[-24,12,-9]],[[40,29,-9],[49,16,-9]],[[19,22,-3],[19,30,-3]]],1.4,coral)],
      [76,(i,n,u,v,w,q)=>{
        // Round door handle and front edge accents are small, fixed architectural details.
        if(i<8){const a=tau*u;put(17+1.45*Math.cos(a),33+1.5*Math.sin(a),-2,1.83,cream);}
        else put(-79+158*u,-47+(v-.5)*3,3+(q-.5)*1.8,1.65+.2*w,peach);
      }]
    ];
    return groups(build);
  }

  function makeAnalogPoints(n,hour,dark=true) {
    const {groups,put,pigment,tau}=instrumentMesh(n,dark,317);
    const valid=Number.isInteger(hour)&&hour>=0&&hour<24;
    const ah=valid?((hour%12)+.5)*tau/12-Math.PI/2:0;
    function rim(i,n,u,v,w,q) {
      const a=tau*u,b=tau*v,co=Math.cos(a),si=Math.sin(a),cb=Math.cos(b);
      const r=76.5+2.95*cb;
      put(r*co,r*si,4.4+4.6*Math.sin(b),1.54+.23*w,
        cb>.25&&co+si<.17?pigment.glint:cb>-.38?pigment.rim:pigment.wall);
    }
    function wall(i,n,u,v,w,q) {
      const a=tau*u,cs=Math.cos(a),sn=Math.sin(a);
      put(77.0*cs,77.0*sn,-8+11*v,1.04+.18*w,pigment.wall);
    }
    function ticks(i,n,u,v,w,q) {
      const side=i%4,k=Math.floor(i/4),count=Math.floor((n-1-side)/4)+1;
      const t=(k+.5)/count,angle=side*Math.PI/2-Math.PI/2,cs=Math.cos(angle),sn=Math.sin(angle);
      const r=71-10.4*t,across=(v-.5)*(4.4-2.0*t);
      put(cs*r-sn*across,sn*r+cs*across,8.9+(q-.5)*1.4,1.66+.25*w,pigment.mark);
    }
    function hand(a,len,width,z,color,size,role){
      return (i,n,u,v,w,q)=>{
        const d=-4.5+(len+4.5)*u,across=(v*2-1)*width*(1-.82*u**1.6);
        put(Math.cos(a)*d-Math.sin(a)*across,Math.sin(a)*d+Math.cos(a)*across,z+(q-.5)*.9,
          size+.17*w,color,0,0,1,role);
      };
    }
    const base=[[355,rim],[117,wall],[176,ticks]];
    if(valid)base.push([165,hand(ah,38,3.3,11,pigment.mark,1.87,1)],
      [120,hand(Math.PI/2,50,1.72,13,'#efaa99',1.67,0)],
      [82,hand(-Math.PI/2,53,.62,14.7,'#eb777b',1.03,2)],
      [37,(i,n,u,v,w,q)=>{
        const a=tau*v,r=4.2*Math.sqrt(u);put(Math.cos(a)*r,Math.sin(a)*r,15.9+(1-u)*1.6,1.85,pigment.pin);
      }]);
    return groups(base);
  }
  function waveformPoints(){
    const columns=37, width=176;
    return Array.from({length:PARTICLE_LIMIT},(_,i)=>{
      const col=i%columns, u=col/(columns-1),v=(Math.floor(i/columns)+hash(i,53))/(Math.ceil((PARTICLE_LIMIT-col)/columns));
      const x=180+(u-.5)*width+(hash(i,47)-.5)*1.65;
      const y=400+(v*2-1)*16, z=(hash(i,51)-.5)*4;
      return {x,y,z,r:1.04+hash(i,55)*.28,shade:0,waveU:u,waveV:v*2-1,
        color:hash(i,64)<.16?'#ffdbcd':hash(i,49)<.5?'#edaaa3':'#ca8290'};
    });
  }
  function waveformY(point,time){
    const u=point.waveU,phase=time*3.2;
    const shape=Math.sin(Math.PI*u)**.72;
    const carrier=.16+.84*(.5+.5*Math.sin(u*19.1-phase))**1.55;
    const envelope=2.4+shape*(6+21*carrier*(.78+.22*Math.sin(phase*.57+u*8.4)));
    return point.waveV*envelope;
  }
  function iconCloud(name) {
    const rgba=surface(name);
    let area=0;
    for(let n=3;n<rgba.length;n+=4)if(rgba[n]>180)area++;
    const at=(x,y)=>((y|0)*W+(x|0))*4;
    // A nearly hexagonal arrangement keeps the edges legible without making a pixel grid.
    let pitch=Math.sqrt(area/(PARTICLE_LIMIT*1.025*.866)),pts=[];
    for(let pass=0;pass<9;pass++){
      pts=[];let row=0;
      for(let y=pitch*.45;y<H-2;y+=pitch*.866,row++){
        let col=0;
        for(let x=pitch*(row%2?.75:.25);x<W-2;x+=pitch,col++){
          const i=col+row*71,px=x+(hash(i,1)-.5)*pitch*.51,py=y+(hash(i,3)-.5)*pitch*.20;
          const k=at(px,py);if(rgba[k+3]<176)continue;
          let rim=0;
          for(const [dx,dy] of [[-5,0],[5,0],[0,-5],[0,5]])if(rgba[at(px+dx,py+dy)+3]>176)rim++;
          const mat=Math.max(0,Math.min(5,Math.round((rgba[k]-18)/32)));
          const footprint=Math.max(0,1-((px-W*.5)/(W*.5))**2-((py-H*.5)/(H*.5))**2);
          const relief=(rgba[k+1]-100)*.95+Math.sqrt(footprint)*(5+rim*1.8);
          const depth=relief+(hash(i,9)-.60)*12+(hash(i,25)<.18?-12:0);
          pts.push({x:cx+px-W/2,y:cy+py-H/2,z:depth,r:pitch*(.485+hash(i,5)*.065),color:blush[mat],shade:rim<3?2:hash(i,7)<.67?0:1});
        }
      }
      if(pts.length>=PARTICLE_LIMIT)break;
      pitch*=.98*Math.sqrt(Math.max(1,pts.length)/PARTICLE_LIMIT);
    }
    // The common point count gives each bead an identity across every shape.
    if(pts.length<PARTICLE_LIMIT)throw new Error('Particle mask did not yield a full silhouette: '+name);
    const contour=pts.filter(p=>p.shade===2),outline=contour.length?contour:pts;
    return Array.from({length:PARTICLE_LIMIT},(_,i)=>{
      const face=pts[Math.floor((i+.5)*pts.length/PARTICLE_LIMIT)],v=hash(i,62);
      if(v<.13)return {...face,z:-13-(face.z*.10),r:face.r*.77,shade:2};
      if(v<.27){const wall=outline[Math.floor(hash(i,64)*outline.length)];
        return {...wall,z:lerp(-13,wall.z+10,hash(i,65)),r:wall.r*.88,shade:1};}
      return {...face,z:face.z+8};
    });
  }
  function allocations(values){
    const sum=values.reduce((s,v)=>s+v,0);
    const counts=values.map(n=>n>0?1:0),budget=PARTICLE_LIMIT-counts.reduce((s,n)=>s+n,0);
    if(!sum)return counts;
    const fr=values.map((v,i)=>{const ideal=v/sum*budget;counts[i]+=Math.floor(ideal);return {i,r:ideal%1};}).sort((a,b)=>b.r-a.r);
    const left=PARTICLE_LIMIT-counts.reduce((s,n)=>s+n,0);for(let i=0;i<left;i++)counts[fr[i].i]++;
    return counts;
  }
  function rectangle(pts,left,top,width,height,n,color) {
    if(!n)return;
    const rows=Math.max(1,Math.min(n,Math.round(Math.sqrt(n*height/(width*.866)))));
    let used=0;
    for(let j=0;j<rows;j++){
      const cols=Math.round((j+1)*n/rows)-used;
      if(!cols)continue;
      const dh=height/rows,dw=width/cols,r=Math.min(dw,dh)*.51;
      for(let i=0;i<cols;i++){
        const k=used+i;
        const x=left+(i+.5)*dw+(i>0&&i<cols-1?((j%2)-.5)*dw*.21:0);
        let vx=x,vy=top+(j+.5)*dh,vz=3;
        const face=hash(k,73),depth=Math.min(12,Math.max(4,width*.23));
        if(face<.10)vz=-depth;
        else if(face<.21){vx=hash(k,75)<.5?left:left+width;vz=lerp(-depth,3,hash(k,76));}
        else if(face<.26){vy=top;vz=lerp(-depth,3,hash(k,77));}
        pts.push({x:vx,y:vy,z:vz,r,shade:face<.21?1:0,color});
      }
      used+=cols;
    }
  }
  function chart(key,d){
    const pts=[];
    if(key==='largest'){
      const vals=d.topCosts,counts=allocations(vals),peak=Math.max(1,...vals);
      vals.forEach((v,i)=>{const x=180+(i-(vals.length-1)/2)*79,h=117*v/peak;
        if(h>0)rectangle(pts,x-27,457-h,54,h,counts[i],i===vals.length-1?'#ffb5a7':'#c3909d');});
    }else if(key==='orders'){
      const values=d.rows.map(r=>r.orders),counts=allocations(values),total=d.orders||1;
      d.rows.forEach((row,i)=>rectangle(pts,72,(d.rows.length===1?414:[386,442][i])-9,216*row.orders/total,18,counts[i],identity[row.key]||identity.s));
    }else{
      const values=key==='high'?d.sp:d.m,counts=allocations(values),peak=Math.max(1,...values);
      values.forEach((v,m)=>{if(v){const h=v/peak*108;rectangle(pts,72.75+m*19.5-7,455-h,14,h,counts[m],v===peak?'#ffc0ad':'#bc8793');}});
    }
    if(!pts.length)return Array.from({length:PARTICLE_LIMIT},()=>({x:180,y:455,z:0,r:0,shade:0,color:'#bc898b'}));
    return pts;
  }
  function dissipate(previous){return previous.map((p,i)=>({...p,x:180+(hash(i,16)-.5)*275,y:398+(hash(i,17)-.5)*116,z:(hash(i,19)-.5)*48,r:.5+hash(i,20),color:'#c29395'}));}
  function spatialCode(p){
    const px=Math.round(clamp((p.x-28)/304)*511),py=Math.round(clamp((p.y-244)/312)*511);
    let code=0;
    for(let i=0;i<9;i++)code|=((px>>i)&1)<<(2*i)|((py>>i)&1)<<(2*i+1);
    return code;
  }
  function pair(prev,next){
    // Locality-preserving assignment avoids an all-pairs search at phone-sized densities.
    const a=prev.map((p,i)=>[spatialCode(p),i]).sort((a,b)=>a[0]-b[0]);
    const b=next.map(p=>[spatialCode(p),p]).sort((a,b)=>a[0]-b[0]);
    const matched=new Array(next.length);
    for(let i=0;i<a.length;i++)matched[a[i][1]]=b[i][1];
    for(let pass=0;pass<2;pass++){
      for(let i=0;i<a.length;i++)for(let j=i+1;j<Math.min(i+31,a.length);j++){
        const ia=a[i][1],ib=a[j][1],v=matched[ia],w=matched[ib];
        const p=prev[ia],q=prev[ib];
        if((p.x-q.x)*(v.x-w.x)+(p.y-q.y)*(v.y-w.y)<0){matched[ia]=w;matched[ib]=v;}
      }
    }
    return matched;
  }
  function reset(d){
    targets=Object.create(null);if(!d?.orders)return;
    const seq=['intro','spend','days','orders','average','largest','busy','high','clock','dish','restaurant','ending'];
    let prev;
    for(const key of seq){
      let raw;
      if(key==='intro')raw=waveformPoints();
      else if(key==='spend')raw=makeExpensePoints(PARTICLE_LIMIT,true);
      else if(key==='clock')raw=makeAnalogPoints(PARTICLE_LIMIT,d.peak.indices[0],true);
      else if(key==='dish')raw=makeTablewarePoints(PARTICLE_LIMIT);
      else if(key==='restaurant')raw=makeStorefrontPoints(PARTICLE_LIMIT);
      else if(key==='ending')raw=dissipate(prev);
      else raw=exact.has(key)?chart(key,d):iconCloud(key);
      // Retain particle identities for the next morph while leaving unavailable measures blank.
      const unavailable=((key==='spend'||key==='average')&&!d.priced)||
        (key==='restaurant'&&!d.restaurant.n)||(key==='dish'&&!d.dish.n)||(key==='days'&&!d.dated);
      if(unavailable)raw=raw.map(point=>({...point,r:0}));
      const shape=prev&&key!=='ending'?pair(prev,raw):raw;
      for(const v of shape)v.pigment=colorOf(v.color);
      targets[key]=shape;prev=shape;
    }
    targets.months=targets.busy;
  }
  function cloudLight(c,x,y,w,h,dark,intensity,edge=false){
    c.save();c.translate(x,y);c.scale(w,h);
    const g=c.createRadialGradient(0,0,0,0,0,1);
    const rgb=[0,1,2].map(i=>Math.round(lerp([117,61,79][i],[255,181,169][i],dark))).join(',');
    const peak=intensity*(edge?.048:.116);
    g.addColorStop(0,'rgba('+rgb+','+peak+')');g.addColorStop(.48,'rgba('+rgb+','+peak*.45+')');g.addColorStop(1,'rgba('+rgb+',0)');
    c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();
  }
  function readableFace(point,key,camera){
    if(camera.faceSide===1)return 1;
    const x=point.x-180,y=point.y-400,r2=x*x+y*y;
    const currency=key==='spend'&&r2<57*57&&point.z>=8;
    const clock=key==='clock'&&r2<56*56&&point.z>9.3;
    return currency||clock?camera.faceSide:1;
  }
  function projectParticle(a,b,v,q,time,free,camera,direction,hands,from,to){
    const arc=Math.sin(Math.PI*q)**2;
    let ax=a.x-180,ay=a.y-400,bx=b.x-180,by=b.y-400;
    if(a.waveU!==undefined)ay=waveformY(a,time);
    if(b.waveU!==undefined)by=waveformY(b,time);
    if(hands&&a.handRole){const r=hands[a.handRole],x=ax;ax=x*r.c-ay*r.s;ay=x*r.s+ay*r.c;}
    if(hands&&b.handRole){const r=hands[b.handRole],x=bx;bx=x*r.c-by*r.s;by=x*r.s+by*r.c;}
    const af=readableFace(a,from,camera),bf=readableFace(b,to,camera);
    ax*=af;bx*=bf;const az=a.z*af,bz=b.z*bf;
    if(a.waveU!==undefined && b.waveU===undefined){
      // A continuous cubic flight in the model's own space. Every wave vertex keeps its destination and light.
      const k=1-q,k2=k*k,q2=q*q;
      const side=(a.waveU-.5)*2;
      const x=k2*k*ax+3*k2*q*(ax+24*side)+3*k*q2*(bx-23*side)+q2*q*bx;
      const y=k2*k*ay+3*k2*q*(ay-24)+3*k*q2*(by+24+11*side)+q2*q*by;
      const z=k2*k*az+3*k2*q*(az+15+12*v.scatter)+3*k*q2*(bz+24+15*Math.cos(v.phase))+q2*q*bz;
      return projectModel(camera,x,y,z);
    }
    let x=lerp(ax,bx,q),y=lerp(ay,by,q),z=lerp(az,bz,q);
    const bank=arc*(.18+.08*Math.sin(v.phase))*direction;
    const cs=Math.cos(bank),sn=Math.sin(bank),rise=y*cs-z*sn,depth=y*sn+z*cs;
    x+=arc*(5+7*v.scatter)*Math.cos(v.drift);
    y=rise+arc*(7+6*v.scatter)*Math.sin(v.drift);
    z=depth+arc*(18+22*Math.sin(v.phase+.76));
    return projectModel(camera,x,y,z);
  }
  function draw(c,from,to,progress,time,alpha=1){
    const src=targets[from],dst=targets[to];if(!src||!dst||alpha<.001)return;
    const tween=from!==to,p=clamp(progress),s=tween?ease(p):0;
    const field=1,free=lerp(exact.has(from)?0:1,exact.has(to)?0:1,s);
    const fade=lerp(from==='ending'?0:1,to==='ending'?0:1,s);
    if(fade*alpha<.001)return;
    const waveX=to==='orders'||to==='restaurant'?-.84:.84,waveY=to==='clock'?.82:-.52;
    const hasClock=from==='clock'||to==='clock';
    const hands=hasClock?clockPose(time).hands:null,pastHands=hasClock?clockPose(time-.063).hands:null;
    const cam=modelCamera(time),past=modelCamera(time-.063);
    const lightX=43*Math.sin(time*.45-.3),lightY=-14+17*Math.cos(time*.39);
    let sumX=0,sumY=0,sumEnergy=0;
    const peakX=180+(data.topCosts.length-1)*79/2;
    const lifting=from==='intro'&&to==='spend';
    function pointEase(value){
      if(!lifting)return ease(value);
      const u=clamp(value);return u*u*(3-2*u);
    }
    for(let i=0;i<PARTICLE_LIMIT;i++){
      const a=src[i],b=dst[i],v=ids[i],front=clamp(.5+((a.x-cx)*waveX+(a.y-cy)*waveY)/235);
      const delay=lifting?.20*(a.waveU*.83+v.scatter*.17):.33*(front*.78+v.scatter*.22);
      const travel=lifting?.78:.67;
      const q=tween?pointEase((p-delay)/travel):0;
      const arc=Math.sin(Math.PI*q)**2;
      const pos=projectParticle(a,b,v,q,time,free,cam,waveX>0?1:-1,hands,from,to);
      const xx=pos.x-180,yy=pos.y-cam.centerY,focus=clamp((pos.z+20)/58);
      const pulse=.5+.5*Math.sin(time*turn/v.period+v.phase);
      const glancing=clamp(1-((xx-lightX)**2/10500+(yy-lightY)**2/6700));
      const hot=v.hot?(.28+.72*pulse*pulse):0,cell=lerp(a.r,b.r,q);
      const radius=cell<=.001?0:Math.min(1.51,Math.max(.49,cell*(lerp(.83,.53,free)+.09*v.scatter)))*pos.scale*(.91+.18*focus)*(1+hot*.46+arc*.07);
      const gain=(.77+.20*focus+.21*glancing+(v.hot?.38*pulse*pulse:.055*(pulse-.5)))*(v.focus<.09?.79:1);
      const k=i*10;points[k]=pos.x;points[k+1]=pos.y;points[k+2]=radius;
      const flightLight=arc*(lifting?.40:.24);
      for(let j=0;j<3;j++){
        const ac=from==='largest'&&Math.abs(a.x-peakX)<29?[1,.69,.65][j]:a.pigment[j];
        const bc=to==='largest'&&Math.abs(b.x-peakX)<29?[1,.69,.65][j]:b.pigment[j];
        points[k+3+j]=lerp(lerp(ac,bc,q),[1,.83,.82][j],flightLight);
      }
      points[k+6]=cell>0?gain:0;points[k+7]=hot;v.z=pos.z;
      points[k+8]=0;points[k+9]=0;
      if(v.hot){
        const beforeQ=tween?pointEase((p-.06-delay)/travel):0;
        const before=projectParticle(a,b,v,beforeQ,time-.063,free,past,waveX>0?1:-1,pastHands,from,to);
        const dx=before.x-pos.x,dy=before.y-pos.y,lim=Math.min(1,(lifting?14:9)/Math.max(.01,Math.hypot(dx,dy)));
        points[k+8]=dx*lim;points[k+9]=dy*lim;
      }
      const energy=.35+glancing*.38+focus*.16+hot*.27;sumX+=pos.x*energy;sumY+=pos.y*energy;sumEnergy+=energy;
    }
    c.save();const opacity=c.globalAlpha*alpha*fade;c.globalAlpha=opacity;
    cloudLight(c,sumX/sumEnergy+lightX*.15,sumY/sumEnergy+lightY*.13,130*cam.scale,85*cam.scale,field,1);
    if(!glAttempted){glAttempted=true;try{gpu=makePointLayer();}catch(_){gpu=null;}}
    if(!gpu||!gpu(c,field)){depthOrder.sort((a,b)=>ids[a].z-ids[b].z);paintSoftware(c,opacity,field);}
    c.restore();
  }
  return {reset,draw,dispose:()=>gpu?.dispose()};
})();
function resetParticles(d){particleIllustrations.reset(d);}
function drawParticles(c,from,to,progress,t,alpha=1){particleIllustrations.draw(c,from,to,progress,t,alpha);}
  const twoHours=d=>!d.peak.indices.length?'Time unavailable':d.peak.indices.length<=2?d.peak.indices.map(hourRange).join(' + '):d.peak.indices.length+' tied hours';
  function wrapped(c,str,x,y,size,width,color,limit=2){
    const src=String(str).split(/\s+/),base=size;
    function split(){
      c.font='650 '+size+'px '+BODY;let current='';const lines=[];
      for(const word of src){const next=current?current+' '+word:word;if(current&&c.measureText(next).width>width){lines.push(current);current=word;}else current=next;}
      if(current)lines.push(current);return lines;
    }
    let lines=split();while(lines.length>limit&&size>18){size--;lines=split();}
    if(lines.length>limit)lines=[...lines.slice(0,limit-1),lines.slice(limit-1).join(' ')];
    lines.forEach((s,i)=>bold(c,s,x,y+i*size*1.06,size,color,width));return y+(lines.length-1)*size*1.06;
  }
  function countValue(c,value,p,x,y,size,color,max=312,cash=false){
    const fraction=ease(p/.56),numValue=fraction>=1?value:Math.round(value*fraction);
    // Measure the settled string once per draw. A growing number keeps the final type scale throughout the reveal.
    const target=cash?money(value):num.format(value);
    c.save();c.font='650 '+size+'px '+BODY;
    if('letterSpacing' in c)c.letterSpacing=(-size*.047)+'px';
    let reservedWidth=c.measureText(target).width;
    if(cash){
      // Reserve the widest glyph in every digit position so an intermediate amount never changes the type size.
      let widest='0',widestWidth=0;
      for(const ch of '0123456789'){
        const w=c.measureText(ch).width;
        if(w>widestWidth){widest=ch;widestWidth=w;}
      }
      reservedWidth=Math.max(reservedWidth,c.measureText(target.replace(/[0-9]/g,widest)).width);
    }
    const fit=Math.min(1,max/Math.max(1,reservedWidth));c.restore();
    const whole=cash?'₹'+num.format(Math.floor(numValue/100)):num.format(numValue);
    const formatted=cash&&value%100?whole+'.'+String(numValue%100).padStart(2,'0'):whole;
    bold(c,formatted,x,y,size*fit,color,max);
  }
  function rankDate(order){
    return order.day?shortDate(order.day)+' '+data.year:'Date unavailable';
  }
  function topOrderFrame(c,d,age){
    const [first,...runners]=d.topOrders;
    if(!first)return;
    const noVenue='Restaurant name unavailable';
    text(c,'Largest order',22,83,18,PAPER,{weight:580,track:-.4});
    countValue(c,first.cost,age,21,144,62,PAPER,303,true);
    const firstBottom=wrapped(c,first.venue||noVenue,22,181,32,316,PAPER,2);
    text(c,rankDate(first),23,firstBottom+24,15,'#edc0bb',{weight:540,max:314});
    let bottom=firstBottom+24;
    for(const [i,order] of runners.entries()){
      const border=bottom+18;
      rule(c,23,border,337,border,'#785762',.75);
      text(c,String(i+2),23,border+27,15,'#ffb4ab',{weight:640});
      const nameBottom=wrapped(c,order.venue||noVenue,46,border+27,23,290,PAPER,2);
      const metaY=nameBottom+21;
      text(c,rankDate(order),46,metaY,14,'#edc0bb',{weight:540,max:136});
      text(c,money(order.cost),337,metaY,18,PAPER,{weight:650,align:'right',track:-.35,max:143});
      bottom=metaY;
    }
    return bottom;
  }
  const subtle=(light)=>light?'#76585e':'#e5c1bd';
  function storyType(c,sc,t,alpha){
    if(alpha<.001||!sc)return;
    const {key,light}=sc,ink=light?INK:PAPER,p=Math.max(0,t-sc.start),d=data;
    const tail=1-ease((p+.25)/.82);
    c.save();c.globalAlpha*=alpha;c.translate(0,tail*9);
    const title=s=>text(c,s,23,111,20,ink,{weight:590,track:-.55});
    const sub=(s,y=249)=>text(c,s,24,y,23,ink,{weight:550,track:-.63,max:311});
    if(key==='spend'){
      title('Total expense');
      if(d.priced===0){
        wrapped(c,'Price unavailable',21,190,45,316,ink);
      }else{
        countValue(c,d.paise,p,22,201,66,ink,294,true);
      }
      if(d.priced>0)text(c,'on '+sources(d),23,242,22,ink,{weight:570,track:-.5,max:314});
      if(d.priced>0&&d.priced<d.orders)text(c,'Prices available for '+d.priced+' of '+d.orders+' orders.',24,267,14,'#e5c1bd',{weight:550});
    } else if(key==='days'){
      title('Order days');
      if(d.dated){
        countValue(c,d.days,p,17,215,115,ink,319);
        if(d.dated<d.orders)sub('With a recorded date.',258);
      }else wrapped(c,'Dates unavailable',21,187,44,315,ink,2);
    } else if(key==='orders'){
      title('Total orders');countValue(c,d.orders,p,17,215,115,ink,319);
    } else if(key==='average'){
      title('Average order');
      if(d.priced){
        countValue(c,d.average,p,18,207,82,ink,322,true);
        if(d.priced<d.orders)sub('Based on '+ordersText(d.priced)+' with prices.');
      }else wrapped(c,'Price unavailable',21,187,44,315,ink,2);
    } else if(key==='largest'){
      if(d.topOrders.length)topOrderFrame(c,d,p);
      else {title('Largest order');wrapped(c,'Price unavailable',21,187,44,315,ink,2);}
    } else if(key==='busy'){
      title(d.busy.indices.length>1?'Busiest months':'Busiest month');
      if(d.busy.indices.length){
        const names=d.busy.indices.length<=2?d.busy.indices.map(i=>MONTHS[i]).join(' + '):d.busy.indices.length+' months';
        const y=wrapped(c,names,21,171,49,319,ink,2);
        sub(ordersText(d.busy.max)+(d.busy.indices.length>1?' in each.':'.'),y+43);
      }else wrapped(c,'Month unavailable',21,187,44,315,ink,2);
    } else if(key==='high'){
      title(d.priced<d.orders?'Highest recorded monthly spend':'Highest-spend month');
      if(d.high.indices.length){
        countValue(c,d.high.max,p,18,207,76,ink,323,true);
        const names=d.high.indices.length<=2?d.high.indices.map(i=>MONTHS[i]).join(' + '):d.high.indices.length+' tied months';
        sub('in '+names+'.');
      }else wrapped(c,'No monthly prices recorded',21,187,42,315,ink,2);
    } else if(key==='clock'){
      title(d.peak.indices.length>1?'Hungry hours':'Hungry hour');
      const y=wrapped(c,twoHours(d),21,188,d.peak.indices.length===1?65:42,320,ink,2);
      if(d.peak.indices.length)sub(ordersText(d.peak.max)+(d.peak.indices.length>1?' in each.':' in that hour.'),y+43);
    } else if(key==='dish'){
      const scope=d.rows.length===1?' on '+d.rows[0].name:'';
      title((d.dish.ties>1?'Top dishes tied':'Most-ordered dish')+scope);
      if(d.dish.ties>1){
        let baseline=153;
        for(const name of d.dish.names.slice(0,2)){
          baseline=wrapped(c,name,22,baseline,26,315,ink,2)+33;
        }
        if(d.dish.ties>2){
          text(c,(d.dish.ties-2)+' more tied',24,baseline,15,ink,{weight:550,max:311});
          baseline+=25;
        }
        sub('Each in '+d.dish.n+' of '+ordersText(d.orders)+'.',baseline+2);
      }else if(d.dish.n){
        const y=wrapped(c,d.dish.names[0],21,163,42,317,ink,3);
        sub('In '+d.dish.n+' of '+ordersText(d.orders)+'.',y+41);
      }else wrapped(c,'No dish names recorded',21,187,42,315,ink,2);
    } else if(key==='restaurant'){
      title(d.restaurant.ties>1?'Top restaurant names tied':'Top restaurant name');
      if(d.restaurant.n){
        const y=wrapped(c,nameLead(d.restaurant),21,179,d.restaurant.ties>2?32:d.restaurant.ties>1?42:60,319,ink,3);
        sub((d.restaurant.ties>1?'Each on ':'On ')+d.restaurant.n+' of '+ordersText(d.orders)+'.',y+44);
      }else wrapped(c,'No restaurant names recorded',21,187,42,315,ink,2);
    }
    c.restore();
  }
  function clockPose(t){
    const hours=data.peak.indices.length?data.peak.indices:[0];
    const index=SCENES.findIndex(s=>s.key==='clock'),start=SCENES[index].start;
    const span=SCENES[index+1].start-start,local=Math.max(0,t-start);
    // A peak tie moves the hour hand on the same clock; its case, dial and minute hand stay put.
    const segment=span/hours.length,i=Math.min(hours.length-1,Math.floor(local/segment));
    const before=hours[Math.max(0,i-1)],after=hours[i];
    const p=i?ease((local-i*segment)/Math.min(.60,segment*.35)):1;
    const step=((after-before+18)%12)-6;
    const h=(before-hours[0]+p*step)*Math.PI/6;
    const second=Math.floor(local)%60*TAU/60;
    return {shown:p<.5?before:after,hands:[null,{c:Math.cos(h),s:Math.sin(h)},{c:Math.cos(second),s:Math.sin(second)}]};
  }
  function detailLayer(c,sc,t,alpha){
    if(!sc||alpha<=.001)return;c.save();c.globalAlpha*=alpha;
    const {key,light,start}=sc,ink=subtle(light),d=data;
    if(key==='orders'){
      const camera=modelCamera(t);
      d.rows.forEach((r,i)=>{
        const base=d.rows.length===1?414:i===0?386:442;
        const center=72+108*r.orders/d.orders;
        providerBillboard(c,camera,r.name+'  '+num.format(r.orders),center-180,base-417,3);
      });
    }
    if(key==='busy'||key==='high')paintMonthLabels(c,key,ink,t);
    c.restore();
  }
  function paintMonthLabels(c,key,ink,t){
    const peak=key==='busy'?data.busy:data.high,cam=modelCamera(t);
    if(!peak.indices.length)return;
    const selected=peak.indices.length<=2?peak.indices:[peak.indices[0]],choices=[...new Set([0,5,11,...selected])].sort((a,b)=>a-b);
    const labels=choices.filter(i=>selected.includes(i)||!selected.some(j=>Math.abs(i-j)===1));
    const at=(i,y)=>projectModel(cam,72.75+19.5*i-180,y-400,0);
    for(const i of labels){const pos=at(i,468);text(c,MONTHS[i].slice(0,3),pos.x,pos.y+6,12,ink,{weight:selected.includes(i)?680:550,align:'center'});}
    if(peak.indices.length<=2)for(const i of selected){const pos=at(i,339);text(c,key==='busy'?num.format(peak.max):money(peak.max),pos.x,pos.y,12,'#ffcfbf',{weight:680,align:'center',max:70});}
    const start=projectModel(cam,-116,56,0),end=projectModel(cam,115,56,0);rule(c,start.x,start.y,end.x,end.y,'#956c79',.8);
  }
  const driftPoints=Array.from({length:22},(_,i)=>({
    x:(i*139.17+71)%360,y:(i*i*39.51+25.14*i+19)%640,
    depth:.43+(i%5)*.13,phase:i*1.34
  }));
  function backdrop(c,t,lightness,ambient=1){
    c.fillStyle=blend(INK,PAPER,lightness);c.fillRect(0,0,360,640);
    c.save();c.globalAlpha=.19*ambient;c.fillStyle=blend('#b88a91','#9b6b73',lightness);
    for(const p of driftPoints){
      const x=p.x+6*p.depth*Math.sin(t*.077+p.phase),y=p.y+4*p.depth*Math.cos(t*.061+p.phase);
      c.beginPath();c.arc(x,y,.63+p.depth*.9,0,TAU);c.fill();
    }
    c.restore();
  }
  function introType(c,t){
    if(t>=4)return;
    const slot=Math.floor(t),phase=t-slot,show=slot===0?1:ease(phase/.16);
    const leave=1-ease((phase-.82)/.18);
    c.save();c.globalAlpha*=show*leave;
    const rise=7*(1-ease(phase/.59));
    if(slot<3)bold(c,String(3-slot),180,303+rise,153,PAPER,293,{align:'center'});
    else bold(c,'Ready?',180,302+rise,48,'#ffb1aa',320,{align:'center'});
    c.restore();
  }
  function closing(c,t,alpha){
    if(alpha<=0)return;
    c.save();c.globalAlpha*=alpha;const delta=7*(1-ease((t-(SCENES.at(-1).start-.33))/.88));
    c.translate(0,delta);
    text(c,'Eat happily.',180,225,23,PAPER,{align:'center',weight:550,track:-.5});
    text(c,'Spend responsibly.',180,256,23,PAPER,{align:'center',weight:550,track:-.5});
    text(c,wrappedTitle(),180,306,37,'#ffb1aa',{face:WORDMARK,weight:750,align:'center',max:301,track:-1.25});
    const x=23,y=339,w=314,h=182;
    c.fillStyle='#48313c';c.shadowColor='#1f101d54';c.shadowBlur=8;c.shadowOffsetY=4;
    c.beginPath();c.moveTo(x,y+3);
    for(let i=0;i<30;i++){c.lineTo(x+(i+.5)*w/30,y);c.lineTo(x+(i+1)*w/30,y+3);}
    c.lineTo(x+w,y+h-3);
    for(let i=30;i>0;i--){c.lineTo(x+(i-.5)*w/30,y+h);c.lineTo(x+(i-1)*w/30,y+h-3);}
    c.closePath();c.fill();c.shadowColor='transparent';c.strokeStyle='#75515f';c.lineWidth=.8;c.stroke();
    let firstRow=y+43,spacing=52;
    if(wrappedName){
      text(c,'Receipt for',39,y+21,12.6,'#f0bdb6',{weight:560});
      const {lines:names,size}=identityLayout(c,wrappedName,282,18,650);
      names.forEach((line,i)=>text(c,line,39,y+43+i*19,size,PAPER,{weight:650,max:282}));
      firstRow=y+(names.length===1?78:93);spacing=names.length===1?40:34;
    }
    const rows=[['Total spend',data.priced===0?'Unavailable':money(data.paise)+(data.priced<data.orders?' · '+data.priced+' priced':'')],['Average spend',data.priced===0?'Unavailable':money(data.average)],['Hungry hour',data.peak.indices.length?twoHours(data):'Unavailable']];
    rows.forEach(([label,value],i)=>{
      const base=firstRow+i*spacing;
      text(c,label,39,base,14.7,'#eac4c1',{weight:570,max:110});
      text(c,value,320,base,19,PAPER,{weight:660,align:'right',track:-.5,max:162});
      if(i<2){c.save();c.setLineDash([2,4]);rule(c,39,base+(wrappedName?11:19),320,base+(wrappedName?11:19),'#98717b',.75);c.restore();}
    });
    text(c,END_CTA,180,550,15.6,'#ffe0da',{align:'center',weight:600,track:-.1,max:316});
    c.restore();
  }
  function frameAt(t){
    if(t<INTRO_SECONDS)return {a:-1,b:-1,p:0};
    const index=Math.min(SCENES.length-1,Math.floor((t-INTRO_SECONDS)/BEAT_SECONDS));
    const local=t-SCENES[index].start,span=sceneTransitionSeconds(index);
    return local<span?{a:index-1,b:index,p:clamp(local/span)}:{a:index,b:index,p:0};
  }
  function paintLabels(c,sc,t,alpha){
    if(!sc){if(alpha>0)introType(c,t);return;}
    if(sc.key==='ending'){closing(c,t,alpha);return;}
    storyType(c,sc,t,alpha);detailLayer(c,sc,t,alpha);
  }
  function filmProgress(c,t,lightness){
    const width=360,height=4,y=640-height,filled=width*clamp(t/DURATION);
    c.save();c.beginPath();c.roundRect(0,y,width,height,height/2);c.clip();
    c.fillStyle=blend('#675f65','#c2bbbb',lightness);c.fillRect(0,y,width,height);
    c.fillStyle='#ff847c';c.fillRect(0,y,filled,height);c.restore();
  }
  function renderFrame(c,t){
    const f=frameAt(t),a=SCENES[f.a],b=SCENES[f.b],steady=f.a===f.b,p=steady?0:ease(f.p);
    const aLight=Number(Boolean(a?.light)),bLight=Number(Boolean(b?.light));
    const light=mix(aLight,bLight,p);
    const artA=a?.key||'intro',artB=b?.key||'intro',current=steady?a:b;
    const final=current?.key==='ending';
    backdrop(c,Math.max(0,t-INTRO_SECONDS),light,final?(steady?0:1-p):1);
    const cloudOpacity=final?(steady?0:1-ease(f.p)):1;
    if(cloudOpacity>0)drawParticles(c,artA,artB,f.p,t,cloudOpacity);
    if(current){
      const local=t-current.start;
      const arrival=ease(local/.28),departure=final?1:1-ease((local-(BEAT_SECONDS-.16))/.16);
      paintLabels(c,current,t,arrival*departure);
    }else introType(c,t);
    if(!final){
      c.save();c.globalAlpha*=ease((SCENES.at(-1).start-t)/.2);
      filmHeader(c,light);c.restore();
    }
    filmProgress(c,t,light);
  }
function paintPoster(ctx, d) {
  const paper = INK, ink = PAPER, muted = '#e9c2be', rule = '#76545f';
  const orange = '#ff742e', red = '#f5474c';
  const display = BODY;
  const sans = BODY;
  const mono = BODY;
  const rows = [...d.rows].sort((a,b) => b.orders - a.orders);
  const colorOf = row => row.name === 'Swiggy' ? orange : red;
  function setType(size, weight = 500, face = sans) {
    ctx.font = weight+' '+size+'px '+face;
  }
  function text(value,x,y,size,weight=500,face=sans,color=ink,align='left') {
    ctx.textAlign=align;ctx.fillStyle=color;setType(size,weight,face);
    ctx.fillText(String(value),x,y);
  }
  function fit(value,x,y,maxWidth,size,weight=700,face=sans,color=ink,align='left') {
    setType(size,weight,face);
    const adjusted=Math.min(size,size*maxWidth/Math.max(1,ctx.measureText(value).width));
    text(value,x,y,adjusted,weight,face,color,align);
  }
  function caps(value,x,y,color=muted) {
    text(value.toUpperCase(),x,y,11,600,mono,color);
  }
  function hair(y) {
    ctx.fillStyle=rule;ctx.fillRect(20,y,320,.8);
  }
  function wrapName(value,maxWidth,size) {
    const words=value.trim().split(/\s+/);
    const lines=[];
    let current='';
    setType(size,700);
    for(const word of words) {
      const candidate=current?current+' '+word:word;
      if(current&&ctx.measureText(candidate).width>maxWidth){lines.push(current);current=word;}
      else current=candidate;
    }
    if(current)lines.push(current);
    return lines;
  }
  function namedFact(label,stat,top) {
    const count=stat.n||0;
    const suffix=(stat.ties>1?'Each on ':'')+count+' of '+ordersText(d.orders);
    const heading=stat.ties>1?label+' · '+stat.ties+' tied':label;
    caps(heading,20,top);
    if(count)text(suffix,340,top,12,600,sans,muted,'right');
    const value=nameLead(stat)||(label==='Restaurant name'?'No restaurant names recorded':'No dish names recorded');
    let size=22,lines=wrapName(value,320,size);
    while(size>14&&lines.length>2){size-=1;lines=wrapName(value,320,size);}
    if(lines.length>2)lines=[lines[0],lines.slice(1).join(' ')];
    const leading=lines.length===1?0:Math.min(21,size);
    lines.forEach((s,i)=>fit(s,20,top+(lines.length===1?26:22)+i*leading,320,size));
  }
  function statistic(label,value,y) {
    text(label,20,y,13,500,sans,muted);
    setType(13,500,sans);
    const available=320-ctx.measureText(label).width-10;
    fit(value,340,y,available,16.3,700,sans,ink,'right');
  }
  function monthSpan(indices) {
    return indices.length>3 ? indices.length+' months' : indices.map(i=>indices.length===1?MONTHS[i]:MONTHS[i].slice(0,3)).join(' + ');
  }
  function peakSpan(indices) {
    return indices.length>2 ? indices.length+' hours' : indices.map(hourRange).join(' + ');
  }
  ctx.save();
  ctx.fillStyle=paper;ctx.fillRect(0,0,360,640);
  ctx.textBaseline='alphabetic';

  if(wrappedName){
    const {lines:titleLines,size}=identityLayout(ctx,wrappedTitle(),312,14,600);
    titleLines.forEach((line,i)=>fit(line,180,24+i*16,312,size,600,sans,ink,'center'));
  }

  const titleY=wrappedName?74:56;
  fit(data.year+' Wrapped',18,titleY,223,34,750,display);
  fit('Year to date',340,titleY,102,13,550,sans,muted,'right');
  caps(d.priced&&d.priced<d.orders?'Recorded expense · '+d.priced+' of '+ordersText(d.orders):'Total expense',20,102);
  fit(d.priced?money(d.paise):'Price unavailable',18,147,322,48,750,display);
  statistic('Average order',d.priced?money(d.average):'Price unavailable',172);
  const col=rows.length===1?320:155;
  rows.forEach((row,i)=>{
    const x=20+i*166;
    ctx.fillStyle=colorOf(row);ctx.fillRect(x,191,7,7);
    fit(row.name,x+12,199,col-12,13,650,sans);
    const price=row.priced?' · '+money(row.paise):'';
    fit(ordersText(row.orders)+price,x,216,col,12.5,500,sans,muted);
  });
  hair(226);
  caps('Largest orders',20,245);
  const top=d.topOrders||[];
  top.forEach((row,i)=>{
    const y=264+i*36;
    text(i+1,20,y,12,650,sans,'#ffb3a8');
    fit(row.venue||'Restaurant name unavailable',37,y,302,17,670);
    fit(rankDate(row),37,y+15,147,12,520,sans,muted);
    fit(money(row.cost),340,y+15,145,14,650,sans,ink,'right');
  });
  if(!top.length)fit('Price unavailable',20,273,320,16,600);
  hair(360);
  statistic('Orders',ordersText(d.orders)+(d.dated?' · '+d.days+(d.dated<d.orders?' known':'')+' order '+(d.days===1?'day':'days'):''),381);
  const busy=d.busy,high=d.high,peak=d.peak;
  statistic(busy.indices.length===1?'Busiest month':'Busiest months',
    busy.indices.length?monthSpan(busy.indices)+' · '+busy.max+(busy.indices.length>1?' each':busy.max===1?' order':' orders'):'Month unavailable',404);
  statistic('Highest monthly spend',high.indices.length?monthSpan(high.indices)+' · '+money(high.max):'Prices unavailable',427);
  statistic(peak.indices.length===1?'Peak hour':'Peak hours',
    peak.indices.length?peakSpan(peak.indices)+' · '+peak.max+(peak.indices.length>1?' each':peak.max===1?' order':' orders'):'Time unavailable',450);
  hair(462);
  namedFact('Most-ordered dish',d.dish,482);
  namedFact('Restaurant name',d.restaurant,542);
  ctx.fillStyle='#3c2933';ctx.fillRect(0,600,360,40);
  fit(END_CTA,180,625,318,15,600,sans,ink,'center');
  ctx.restore();
}
  function draw() {
    ctx.setTransform(canvas.width/360,0,0,canvas.height/640,0,0);
    renderFrame(ctx,elapsed);
    progress.value=Math.round(100*clamp(elapsed/DURATION));
    if(actions)actions.hidden=true;
    const stamp=performance.now();
    if(captureTrack&&recorder?.state==='recording'&&stamp-lastCapturedAt>=1000/30){
      captureTrack.requestFrame();lastCapturedAt=stamp;
    }
  }
  function resize(){const w=Math.round(portrait.clientWidth*Math.min(2.5,Math.max(1.5,devicePixelRatio||1)));if(w>0&&w!==canvas.width){canvas.width=w;canvas.height=Math.round(w*16/9);}draw();}
  // Start the packaged soundtrack only after a trusted play gesture.
  const soundtrack=(()=>{

    const AudioOutput=window.AudioContext||window.webkitAudioContext;
    let context=preparedAudioContext,buffer=preparedAudioBuffer,decoding=preparedAudioPromise,source=null,recordingDestination=null;
    let armed=false,held=true,offset=0,anchor=0,revision=0,guard=0;
    function decode(decoder){
      if(buffer)return Promise.resolve(buffer);
      if(!decoding){
        decoding=fetch(new URL('./soundtrack.mp3',import.meta.url)).then(response=>{if(!response.ok)throw new Error('Audio unavailable');return response.arrayBuffer();}).then(bytes=>decoder.decodeAudioData(bytes)).then(value=>{buffer=value;return value;}).finally(()=>{decoding=null;});
      }
      return decoding;
    }
    function clearSource(){
      if(!source)return;
      try{source.stop();}catch(_){}
      source.disconnect();source=null;
    }
    function position(){
      if(!armed)return null;
      if(!source||context.state!=='running')return offset;
      const stamp=context.getOutputTimestamp?.();
      if(stamp&&!stamp.performanceTime&&context.currentTime-anchor<.4)return offset;
      const output=stamp?.performanceTime?stamp.contextTime+Math.max(0,(performance.now()-stamp.performanceTime)/1000):
        context.currentTime-(context.outputLatency||context.baseLatency||0);
      return Math.min(DURATION,offset+Math.max(0,Math.min(context.currentTime,output)-anchor));
    }
    function cancel(){
      ++revision;clearTimeout(guard);armed=false;held=true;clearSource();offset=0;
    }
    function startSource(){
      if(!armed||held||source||!buffer||!context||offset>=DURATION)return;
      const remaining=Math.min(DURATION,buffer.duration)-offset;
      if(remaining<=0){cancel();return;}
      try{
        source=context.createBufferSource();source.buffer=buffer;source.connect(context.destination);
        if(recordingDestination)source.connect(recordingDestination);
        anchor=context.currentTime;
        source.start(anchor,offset,remaining);
      }catch(_){cancel();}
    }
    function resume(){
      if(!armed||!held)return;
      held=false;
      const run=revision;
      if(context.state!=='running'){
        try{context.resume().catch(()=>{if(revision===run)cancel();});}catch(_){cancel();return;}
      }
      if(buffer)startSource();
      else decode(context).then(()=>{if(revision===run)startSource();}).catch(()=>{if(revision===run)cancel();});
      // Some browser audio policies leave resume pending indefinitely. Keep the silent film available.
      clearTimeout(guard);
      guard=setTimeout(()=>{if(run===revision&&armed&&!held&&(!source||context.state!=='running'))cancel();},2400);
    }
    function begin(event){
      cancel();
      if(!AudioOutput||(!event?.isTrusted&&context?.state!=='running'))return;
      try{
        context=context&&context.state!=='closed'?context:preparedAudioContext||new AudioOutput({latencyHint:'interactive'});
        armed=true;held=true;offset=0;resume();
      }catch(_){cancel();}
    }
    function recordingTrack(){
      if(!AudioOutput)return null;
      try{
        context=context&&context.state!=='closed'?context:preparedAudioContext||new AudioOutput({latencyHint:'interactive'});
        recordingDestination=recordingDestination||context.createMediaStreamDestination();
        if(source)source.connect(recordingDestination);
        return recordingDestination.stream.getAudioTracks()[0]||null;
      }catch(_){return null;}
    }
    function pause(){
      const time=position();
      if(armed&&!held){offset=time;held=true;clearTimeout(guard);clearSource();}
      return time;
    }
    function dispose(){cancel();if(context&&context.state!=='closed')context.close().catch(()=>{});}
    return {begin,pause,resume,cancel,position,recordingTrack,dispose};
  })();

  function startVideoRecording(){
    try{
      if(!canvas.captureStream||!window.MediaRecorder)throw new Error('This browser cannot record the recap video.');
      let videoStream=canvas.captureStream(0);
      const videoTrack=videoStream.getVideoTracks()[0];
      if(videoTrack?.requestFrame)captureTrack=videoTrack;
      else{
        videoStream.getTracks().forEach(track=>track.stop());
        videoStream=canvas.captureStream(30);captureTrack=null;
      }
      const audioTrack=soundtrack.recordingTrack();
      if(audioTrack)videoStream.addTrack(audioTrack);
      const types=[
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        'video/mp4',
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm'
      ];
      const mimeType=types.find(type=>MediaRecorder.isTypeSupported(type));
      if(!mimeType)throw new Error('This browser does not support a downloadable video format.');
      recordedChunks=[];recordingStream=videoStream;
      recorder=new MediaRecorder(videoStream,{mimeType,videoBitsPerSecond:3_500_000,audioBitsPerSecond:128_000});
      recorder.ondataavailable=event=>{if(event.data?.size)recordedChunks.push(event.data);};
      recorder.onerror=()=>videoCallbacks.onVideoError?.('Video recording stopped unexpectedly. Reopen the recap to try again.');
      recorder.onstop=async()=>{
        if(disposed)return;
        const blob=new Blob(recordedChunks,{type:recorder.mimeType||mimeType});
        recordedChunks=[];
        if(!blob.size){videoCallbacks.onVideoError?.('The video could not be created. Reopen the recap to try again.');return;}
        const ext=(recorder.mimeType||mimeType).includes('mp4')?'mp4':'webm';
        const slug=(wrappedName||'recap').normalize('NFKD').replace(/[^a-zA-Z0-9]+/g,'-').replace(/^-|-$/g,'').toLowerCase()||'recap';
        const filename='munchmetrics-'+data.year+'-wrapped-'+slug+'.'+ext;
        let stored=false;
        try{
          await saveWrappedVideo({blob,filename,year:data.year,name:wrappedName,mimeType:blob.type,providers:data.rows.map(row=>row.name)});
          stored=true;
        }catch(_){stored=false;}
        if(disposed){recordingStream?.getTracks().forEach(track=>track.stop());recordingStream=null;captureTrack=null;return;}
        videoCallbacks.onVideoReady?.({url:URL.createObjectURL(blob),filename,stored,year:data.year,name:wrappedName});
        recordingStream?.getTracks().forEach(track=>track.stop());recordingStream=null;captureTrack=null;
      };
      recorder.start(1000);
      lastCapturedAt=0;captureTrack?.requestFrame();
      videoCallbacks.onVideoProgress?.(DURATION);
    }catch(error){videoCallbacks.onVideoError?.(error?.message||'Video recording is unavailable in this browser.');}
  }

  function finishVideoRecording(){
    if(recorder&&recorder.state!=='inactive')recorder.stop();
  }

  function stop(){
    if(frame)cancelAnimationFrame(frame);frame=0;lastTime=null;
    const point=soundtrack.pause();
    if(point!==null&&elapsed<DURATION)elapsed=point;
    if(recorder?.state==='recording')recorder.pause();
  }
  function wake(){
    if(!disposed&&!frame&&elapsed<DURATION&&!document.hidden&&sheet.hidden){
      if(recorder?.state==='paused')recorder.resume();
      soundtrack.resume();
      frame=requestAnimationFrame(tick);
    }
  }
  function tick(now){
    frame=0;if(disposed||document.hidden||!sheet.hidden){lastTime=null;return;}
    const dt=lastTime===null?0:Math.max(0,now-lastTime)/1000;
    const audibleTime=soundtrack.position();
    elapsed=Math.min(DURATION,audibleTime===null?elapsed+dt:audibleTime);
    lastTime=now;
    draw();
    const remaining=Math.max(0,Math.ceil(DURATION-elapsed));
    if(remaining!==lastReportedSecond){lastReportedSecond=remaining;videoCallbacks.onVideoProgress?.(remaining);}
    if(elapsed>=DURATION){status.textContent='The recap video is ready.';stop();finishVideoRecording();}else wake();
  }
  function makePoster(){
    posterBlob=null;poster=null;const id=++posterRevision;if(!data.orders)return;
    poster=document.createElement('canvas');poster.width=1080;poster.height=1920;const c=poster.getContext('2d');c.scale(3,3);paintPoster(c,data);
    poster.toBlob(blob=>{if(!disposed&&id===posterRevision)posterBlob=blob;},'image/png');
  }

  function play(event) {
    stop();elapsed=0;lastReportedSecond=-1;
    soundtrack.begin(event);
    status.textContent='Playing the recap and generating the video.';
    draw();startVideoRecording();wake();
  }
  async function sharePoster() {
    if(!poster)return;
    stop();
    try {
      if(posterBlob&&navigator.canShare&&navigator.share) {
        const files=[new File([posterBlob],'munchmetrics-wrapped-'+data.year+'.png',{type:'image/png'})];
        if(navigator.canShare({files})){await navigator.share({title:wrappedTitle()+' · '+data.year+' Wrapped',files});wake();return;}
      }
    } catch(error){if(error.name==='AbortError'){wake();return;}}
    if(disposed)return;
    const url=poster.toDataURL('image/png');
    sheet.querySelector('img').src=url;
    const download=sheet.querySelector('a');download.href=url;download.download='munchmetrics-wrapped-'+data.year+'.png';
    sheet.hidden=false;actions.hidden=true;done.focus();
  }
  function closeSheet(){sheet.hidden=true;draw();share.focus();wake();}
  share.addEventListener('click',sharePoster,events);done.addEventListener('click',closeSheet,events);
  replay.addEventListener('click',play,events);
  root.closest('dialog').addEventListener('cancel',event=>{if(!sheet.hidden){event.preventDefault();closeSheet();}},events);
  motion.addEventListener('change',()=>{if(motion.matches&&frame)wake();},events);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();else wake();},events);
  const resizeObserver=new ResizeObserver(resize);
  canvas.setAttribute('aria-label',wrappedTitle()+' · '+data.year+' Wrapped');
  get('.wrapped-transcript').textContent=writtenScore(data);
  sheet.querySelector('img').alt=wrappedTitle()+' · '+data.year+' year-to-date order recap.';
  ctx.save();ctx.globalAlpha=0;const rankBottom=topOrderFrame(ctx,data,1)??0;ctx.restore();
  data.rankArtY=Math.max(463,Math.min(542,rankBottom+88));
  resetParticles(data);makePoster();resizeObserver.observe(portrait);resize();play(gesture);
  return ()=>{disposed=true;listeners.abort();resizeObserver.disconnect();stop();soundtrack.dispose();particleIllustrations.dispose();};
}
