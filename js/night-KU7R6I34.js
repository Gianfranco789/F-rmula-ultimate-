import{e as T,f as h,g,h as v,j as M}from"./chunk-KQD6TZOH.js";import{H as p,I as f,M as C,P as u,V as R}from"./chunk-WRTRCTWV.js";var V={baja:8,media:12,alta:16,ultra:24};async function N(P){let{scene:_,track:l,env:t,lab:m,quality:O,def:H}=P;if(!m.lamps.length)return{note:"sin torres de focos en este circuito (hora: "+H.hora+")",enable(){},disable(){},dispose(){},info:()=>({lamps:0})};let o=V[O]||16,y=m.night,s=l.urbano,c=m.lamps.map(a=>{let e=l.pts[a.i],i=new u(e.x-a.x,e.y-a.y,e.z-a.z).normalize();return{pos:new u(a.x,a.y,a.z),aim:i,d:0}}),n={uLabLampOn:{value:0},uLabLampPos:{value:Array.from({length:o},()=>new C)},uLabLampDir:{value:Array.from({length:o},()=>new u(0,-1,0))},uLabLampCol:{value:new R(1,.9,.76)},uLabCone:{value:new f(Math.cos(p.degToRad(s?68:62)),Math.cos(p.degToRad(s?30:26)))},uLabRange:{value:s?60:95},uLabFade:{value:new f(170,240)},uLabCam:T.uLabCam},x=y?s?520:980:520,q=`uniform float uLabLampOn; uniform vec4 uLabLampPos[${o}]; uniform vec3 uLabLampDir[${o}]; uniform vec3 uLabLampCol;
    uniform vec2 uLabCone; uniform float uLabRange; uniform vec2 uLabFade;`+v,F=`
    if (uLabLampOn > 0.) {
      float labNear = uLabLampOn * (1. - smoothstep(uLabFade.x, uLabFade.y, length(vLabWP - uLabCam)));
      if (labNear > 0.) for (int k = 0; k < ${o}; k++) {
        vec4 L = uLabLampPos[k];
        if (L.w <= 0.) continue;
        vec3 lv = L.xyz - vLabWP; float d2 = dot(lv, lv); float d = sqrt(d2); vec3 ldir = lv / d;
        float cone = smoothstep(uLabCone.x, uLabCone.y, dot(-ldir, uLabLampDir[k]));
        float q = d / uLabRange; float win = clamp(1. - q * q * q * q, 0., 1.); win *= win;
        float att = L.w * cone * win / (d2 + 9.);
        if (att < 1e-3) continue;
        IncidentLight labL; labL.color = uLabLampCol * att * labNear; labL.visible = true;
        labL.direction = normalize((viewMatrix * vec4(ldir, 0.)).xyz);
        RE_Direct(labL, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
      }
    }`,L=[],S=a=>{(a.isMeshLambertMaterial||a.isMeshStandardMaterial||a.isMeshPhongMaterial)&&(g(a),h(a,"lamps"+o,e=>{Object.assign(e.uniforms,n),e.fragmentShader=e.fragmentShader.replace("#include <common>",`#include <common>
`+q).replace("#include <lights_fragment_begin>",`#include <lights_fragment_begin>
`+F)}),L.push(a))},b=l.group.getObjectByName("pista_charcos");b&&(g(b.material),h(b.material,"poolfade",a=>{a.uniforms.uLabLampOn=n.uLabLampOn,a.uniforms.uLabFade=n.uLabFade,a.uniforms.uLabCam=n.uLabCam,a.fragmentShader=a.fragmentShader.replace("#include <common>",`#include <common>
uniform float uLabLampOn; uniform vec2 uLabFade;`+v).replace("#include <opaque_fragment>",`gl_FragColor *= 1. - uLabLampOn * (1. - smoothstep(uLabFade.x * .85, uLabFade.y, length(vLabWP - uLabCam)));
#include <opaque_fragment>`)}));let z=()=>M(_,(a,e)=>{!e.isSprite&&!L.includes(a)&&S(a)}),r={sun:t.sun.intensity,hemi:t.hemi.intensity,shadow:t.sun.shadow.intensity},w=y?s?{sun:.55,hemi:.9}:{sun:.32,hemi:.62}:{sun:.85,hemi:.9},d=c.slice(),E=new u;return{note:`${c.length} torres reales \xB7 K=${o} por fragmento`,enable(){z(),n.uLabLampOn.value=1,t.sun.intensity=r.sun*w.sun,t.hemi.intensity=r.hemi*w.hemi,t.sun.shadow.intensity=r.shadow*.8},disable(){n.uLabLampOn.value=0,t.sun.intensity=r.sun,t.hemi.intensity=r.hemi,t.sun.shadow.intensity=r.shadow},update(a){E.copy(a.position);for(let e of d)e.d=e.pos.distanceToSquared(E);d.sort((e,i)=>e.d-i.d);for(let e=0;e<o;e++){let i=d[e];if(!i){n.uLabLampPos.value[e].w=0;continue}n.uLabLampPos.value[e].set(i.pos.x,i.pos.y,i.pos.z,x),n.uLabLampDir.value[e].copy(i.aim)}},dispose(){n.uLabLampOn.value=0},info:()=>({lamps:c.length,K:o,patchedMaterials:L.length})}}export{N as create};
