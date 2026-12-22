/** GLSL shared by several materials. */
export const NOISE = /* glsl */ `
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float vnoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
`;

export const FINAL_FRAG = /* glsl */ `
uniform sampler2D tDiffuse; uniform vec2 uRes; uniform float uTime,uGlitch,uAberration,uVignette,uGrain,uFade,uHurt,uScan,uDistort; uniform vec3 uFadeColor,uHurtColor; uniform int uCvd; uniform float uSaturate;
varying vec2 vUv;
${NOISE}
void main(){
  vec2 uv=vUv; vec2 c=uv-.5;
  float g=uGlitch;
  if(uDistort>0.){ uv+=c*dot(c,c)*uDistort*.25; uv.x+=sin(uv.y*22.+uTime*2.1)*.0025*uDistort; }
  if(g>0.001){
    float t=floor(uTime*14.); float row=floor(uv.y*mix(8.,46.,h11(t)));
    float n=h21(vec2(row,t));
    if(n>1.-g*.35) uv.x+=(h21(vec2(row,t+7.))-.5)*.16*g;
    vec2 blk=floor(uv*vec2(16.,9.)); if(h21(blk+t)>1.-g*.07) uv+=(vec2(h21(blk+t+3.),h21(blk+t+9.))-.5)*.12*g;
  }
  float ab=(uAberration+g*.012)*(.3+dot(c,c)*3.);
  vec3 col=vec3(texture2D(tDiffuse,uv+c*ab).r,texture2D(tDiffuse,uv).g,texture2D(tDiffuse,uv-c*ab).b);
  col=mix(vec3(dot(col,vec3(.2126,.7152,.0722))),col,uSaturate);
  if(uScan>0.) col*=1.-uScan*.12*(.5+.5*sin(vUv.y*uRes.y*1.6));
  col*=1.-uVignette*smoothstep(.18,.85,dot(c,c)*2.2);
  col+= (h21(vUv*uRes+fract(uTime)*91.)-.5)*uGrain;
  col=mix(col,uHurtColor,uHurt*smoothstep(.05,.6,dot(c,c)*2.));
  if(uCvd>0){
    // Shift lost hues into channels the viewer can separate.
    vec3 lms=mat3(17.8824,3.45565,.0299566,43.5161,27.1554,.184309,4.11935,3.86714,1.46709)*col; vec3 s=lms;
    if(uCvd==1) s.x=2.02344*lms.y-2.52581*lms.z; else if(uCvd==2) s.y=.494207*lms.x+1.24827*lms.z; else s.z=-.395913*lms.x+.801109*lms.y;
    vec3 sim=mat3(.0809444479,-.0102485335,-.000365296938,-.130504409,.0540193266,-.00412161469,.116721066,-.113614708,.693511405)*s;
    vec3 er=col-sim; col+=vec3(0.,er.r*.7+er.g,er.r*.7+er.b);
  }
  col=mix(col,uFadeColor,uFade);
  gl_FragColor=vec4(col,1.);
}`;

export const FULL_VERT = /* glsl */ `varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;

export const SCREEN_VERT = /* glsl */ `
varying vec2 vUv; varying float vSeed; attribute float aSeed;
#include <fog_pars_vertex>
void main(){ vUv=uv; vSeed=aSeed; 
#ifdef USE_INSTANCING
 vec4 mvPosition=modelViewMatrix*instanceMatrix*vec4(position,1.);
#else
 vec4 mvPosition=modelViewMatrix*vec4(position,1.);
#endif
 vec4 w=modelMatrix*vec4(0.,0.,0.,1.); vSeed+=fract(w.x*.37+w.z*.71)*17.;
 gl_Position=projectionMatrix*mvPosition;
 #include <fog_vertex>
}`;

/** Animated displays: graphs, text rows, waveforms and grids, chosen by seed. */
export const SCREEN_FRAG = /* glsl */ `
uniform float uTime,uCorrupt,uPower,uMsg; uniform sampler2D uMsgTex; varying vec2 vUv; varying float vSeed;
#include <fog_pars_fragment>
${NOISE}
void main(){
  vec2 uv=vUv; float t=uTime; float s=vSeed; vec3 blue=vec3(0.,.66,1.),vio=vec3(.26,.1,.92),grn=vec3(0.,1.,.37),red=vec3(1.,.01,.06);
  if(uCorrupt>.05){ float r=floor(uv.y*14.); if(h21(vec2(r,floor(t*7.+s)))>1.-uCorrupt*.35) uv.x=fract(uv.x+h21(vec2(r,s))*.5); }
  vec3 c=vec3(.004,.012,.03); float k=mod(floor(s*3.7),4.);
  if(k<1.){ float x=uv.x*6.+t*.25; float y=.25+.4*vnoise(vec3(x,s,0.))+.15*vnoise(vec3(x*3.,s,2.)); c+=blue*smoothstep(.02,.0,abs(uv.y-y))*1.6; c+=blue*.14*step(uv.y,y); c+=blue*.06*step(.96,max(fract(uv.x*8.),fract(uv.y*5.))); }
  else if(k<2.){ vec2 g=vec2(uv.x*1.05,uv.y*11.+floor(t*1.6)); float row=floor(g.y); float len=.2+.7*h11(row+s*13.); float on=step(.04,uv.x)*step(uv.x,len)*step(.35,fract(g.y))*step(.12,h21(vec2(floor(uv.x*34.),row+s))); c+=mix(blue,grn,step(.75,h11(row*3.1+s)))*on*.75; }
  else if(k<3.){ float b=floor(uv.x*14.); float h=.15+.7*vnoise(vec3(b*.6,t*.8+s,1.)); c+=mix(vio,blue,uv.y)*step(uv.y,h)*step(.18,fract(uv.x*14.))*.95; }
  else { vec2 q=uv-.5; float r=length(q*vec2(1.6,1.)); c+=blue*smoothstep(.02,0.,abs(r-.32-.04*sin(atan(q.y,q.x)*6.+t*2.)))*1.3; c+=vio*smoothstep(.012,0.,abs(r-.2))*1.2; c+=grn*smoothstep(.03,0.,abs(fract((atan(q.y,q.x)+t*.7)/6.283)-.5)-.0)*step(r,.32)*.4; }
  c=mix(c,c.r*vec3(1.,.1,.2)+c.g*red+c.b*mix(vio,red,.4),clamp(uCorrupt*1.1-.2,0.,.85));
  if(uMsg>.01){ vec4 m=texture2D(uMsgTex,vUv); vec3 mc=vec3(.02,0.,.004)+vec3(1.,.93,.93)*m.r*1.5; c=mix(c,mc,uMsg); }
  float pw=max(uPower,uMsg);
  c*=.82+.18*sin(uv.y*260.); vec2 e=abs(vUv-.5)*2.; c*=1.-smoothstep(.9,1.,max(e.x,e.y))*.7;
  gl_FragColor=vec4(c*pw*1.35,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export const HOLO_VERT = /* glsl */ `
varying vec3 vN,vV,vW; varying vec3 vC; attribute vec3 aCol; uniform float uTime,uGlitch;
void main(){ vC=aCol; vec3 p=position;
#ifdef USE_INSTANCING
 vec4 w=modelMatrix*instanceMatrix*vec4(p,1.); vN=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*normal);
#else
 vec4 w=modelMatrix*vec4(p,1.); vN=normalize(mat3(modelMatrix)*normal);
#endif
 w.x+=step(.94-uGlitch*.4,fract(sin(floor(w.y*9.)+floor(uTime*9.))*43758.5))*.05*(1.+uGlitch*4.);
 vW=w.xyz; vV=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }`;
export const HOLO_FRAG = /* glsl */ `
varying vec3 vN,vV,vW,vC; uniform float uTime,uPower,uAlpha,uCorrupt;
void main(){ float f=pow(1.-abs(dot(normalize(vN),normalize(vV))),1.6); float s=.72+.28*sin(vW.y*70.-uTime*5.); 
 vec3 c=mix(vC,vec3(1.,.05,.25),clamp(uCorrupt*1.2-.35,0.,.8)); float a=(.16+f*.85)*s*uAlpha*uPower; gl_FragColor=vec4(c*a*1.5,a); 
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;

export const CABLE_VERT = /* glsl */ `attribute vec3 aCol; varying vec3 vC; varying float vD; varying float vDepth; void main(){vD=uv.x;vC=aCol;vec4 m=modelViewMatrix*vec4(position,1.);vDepth=-m.z;gl_Position=projectionMatrix*m;}`;
export const CABLE_FRAG = /* glsl */ `varying vec3 vC; varying float vD,vDepth; uniform float uTime,uPower,uCorrupt; ${NOISE}
void main(){ float p=fract(vD*.16-uTime*.55); float b=smoothstep(.0,.12,p)*smoothstep(.3,.12,p); float d=step(.5,fract(vD*3.))*.12;
 vec3 c=mix(vC,vec3(1.,.02,.1),step(1.-uCorrupt*.6,h11(floor(vD*.3)+floor(uTime*.7)))); gl_FragColor=vec4(c*(.1+d+b*2.6)*uPower*exp(-vDepth*.012)+vec3(.008,.011,.018),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
