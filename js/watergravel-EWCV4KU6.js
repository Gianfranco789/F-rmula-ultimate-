import{b as C,c as re,e as O,f as I,g as J,h as K,k as ne}from"./chunk-KQD6TZOH.js";import{I as X,M as Y,V as _,Xa as te,Za as oe,ba as Z,o as q,oa as ee,t as Q,ya as ae}from"./chunk-WRTRCTWV.js";async function ge(le){let{track:r,lab:w,root:se,def:ie}=le,E=new ee;E.name="envLab_water",E.visible=!1,se.add(E);let P=[],F=[],z=r.group.getObjectByName("pista_agua"),H=null;if(z&&w.aguas.length){let e=z.material,o=w.night,m=r.box,v=900,n=m.min.x-v,b=m.max.x+v,L=m.min.z-v,d=m.max.z+v,a=512,g=new Uint8Array(a*a*4);for(let l=0;l<a;l++)for(let t=0;t<a;t++){let u=n+(t+.5)/a*(b-n),s=L+(l+.5)/a*(d-L),x=w.waterD(u,s),D=Math.max(0,Math.min(1,-x/60)),M=(l*a+t)*4;g[M]=D*255,g[M+1]=x>0?255:0,g[M+2]=0,g[M+3]=255}let h=new ae(g,a,a,Q);h.magFilter=q,h.minFilter=q,h.needsUpdate=!0;let c={uLabShore:{value:h},uLabShoreRect:{value:new Y(n,L,1/(b-n),1/(d-L))},uLabTime:{value:0},uLabMaxL:{value:o?.22:1.6},uLabDeep:{value:new _(o?"#06121a":"#14272a")},uLabShallow:{value:new _(o?"#12262a":"#3b5248")},uLabFoam:{value:new _(o?"#5a646a":"#dfe6e2")},uLabCam:O.uLabCam},f=new te({color:"#ffffff",roughness:o?.17:.14,metalness:.02,normalMap:e.normalMap,normalScale:new X(.3,.3),envMap:e.envMap,envMapIntensity:o?.7:.85});J(f),I(f,"water",l=>{Object.assign(l.uniforms,c),l.fragmentShader=l.fragmentShader.replace("#include <common>",`#include <common>
        uniform sampler2D uLabShore; uniform vec4 uLabShoreRect; uniform float uLabTime, uLabMaxL; uniform vec3 uLabDeep, uLabShallow, uLabFoam;${K}
        float labN(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); float a=fract(sin(dot(i,vec2(127.1,311.7)))*43758.5), b=fract(sin(dot(i+vec2(1,0),vec2(127.1,311.7)))*43758.5), c=fract(sin(dot(i+vec2(0,1),vec2(127.1,311.7)))*43758.5), d=fract(sin(dot(i+vec2(1,1),vec2(127.1,311.7)))*43758.5); return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }`).replace("#include <map_fragment>",`
          vec2 suv = (vLabWP.xz - uLabShoreRect.xy) * uLabShoreRect.zw;
          vec4 sh0 = (suv.x > 0. && suv.x < 1. && suv.y > 0. && suv.y < 1.) ? texture2D(uLabShore, suv) : vec4(1., 0., 0., 1.);
          float depth = sh0.r;
          float labDist = length(vLabWP - uLabCam);
          vec3 wcol = mix(uLabShallow, uLabDeep, smoothstep(0., .7, depth));
          // espuma: banda junto a la orilla, rota por ruido y que avanza/retrocede
          float fn = labN(vLabWP.xz * .35 + uLabTime * .15) * .6 + labN(vLabWP.xz * 1.3 - uLabTime * .2) * .4;
          float foam = (1. - smoothstep(.0, .035 + fn * .03, depth)) * smoothstep(.35, .65, fn + .25 * sin(uLabTime * .8 + depth * 40.));
          foam *= (1. - smoothstep(150., 400., labDist)) * ${o?".3":"1."};
          diffuseColor.rgb = mix(wcol, uLabFoam, foam * .85);
          float labFoam = foam;`).replace("#include <normal_fragment_maps>",`
          {
            vec2 uvA = vNormalMapUv, uvB = vLabWP.xz * .045 + vec2(-uLabTime * .011, uLabTime * .007);
            vec3 nA = texture2D(normalMap, uvA).xyz * 2. - 1., nB = texture2D(normalMap, uvB).xyz * 2. - 1.;
            vec3 mapN = normalize(vec3(nA.xy + nB.xy, nA.z * nB.z));
            // aplanado con la distancia: sin centelleo de alta frecuencia en la lejan\xEDa
            mapN.xy *= normalScale * mix(1., .25, smoothstep(40., 420., labDist)) * (1. - labFoam);
            normal = normalize(tbn * mapN);
          }`).replace("#include <roughnessmap_fragment>",`#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, .8, labFoam);`).replace("#include <lights_fragment_end>",`#include <lights_fragment_end>
          { float l = dot(reflectedLight.directSpecular, vec3(.2126, .7152, .0722)); if (l > uLabMaxL) reflectedLight.directSpecular *= uLabMaxL / l; }`)}),H={on(){z.material=f},off(){z.material=e},update(l){c.uLabTime.value=l},dispose(){z.material===f&&(z.material=e),f.dispose(),h.dispose()}},F.push(H),P.push(`agua (${w.aguas.length} l\xE1mina${w.aguas.length>1?"s":""})`)}let G=r.group.getObjectByName("pista_gravel"),A=null,B=0;if(G&&r.surfL&&r.surfR){let{N:e,pts:o,side:m,half:v,wallL:n,wallR:b,ds:L}=r,d=r.apron??3.2,a=new ne,g=re(ie.id.length*31),h=10;for(let c of[-1,1]){let f=c>0?r.surfR:r.surfL,l=c>0?b:n,t=[],u=-1;for(let s=0;s<=e;s++){let x=s<e&&f[s]===1;x&&u<0&&(u=s),!x&&u>=0&&(t.push([u,s-1]),u=-1)}if(t.length>1&&t[0][0]===0&&t[t.length-1][1]===e-1){let s=t.pop();t[0][0]=s[0]-e}for(let[s,x]of t){let D=x-s+1,M=[];for(let p=0;p<(D>30?2:D>12?1:0);p++)M.push({j:s+Math.floor(g()*D*.6),lat:.2+g()*.5,ang:(g()-.5)*.25});let y=null;for(let p=s;p<=x+1;p++){let T=(p%e+e)%e,N=Math.min(l[T]-.3,v+d),U=l[T];if(U-N<.4){y=null;continue}let ce=C(0,6,p-s)*C(0,6,x+1-p),S=[];for(let i=0;i<=h;i++){let R=i/h,W=N+(U-N)*R,V=.03*(1-C(0,.12,R))-.09*Math.sin(Math.min(1,R/.85)*Math.PI)*(R<.85?1:0)+.16*C(.82,1,R);V=.01+V*ce;let ue=o[T].x+m[T].x*c*W,fe=o[T].y+V,me=o[T].z+m[T].z*c*W,$=0;for(let k of M){let j=p-k.j;if(j<0||j>40)continue;let de=k.lat+j*k.ang*.02;for(let pe of[-.11,.11])$=Math.max($,Math.exp(-(((R-de-pe)*(U-N))**2)/.05)*(1-j/40))}S.push(a.v(ue,fe,me,0,1,0,W,p*L,1,$,R))}if(y)for(let i=0;i<h;i++)c<0?a.quad(y[i],S[i],S[i+1],y[i+1]):a.quad(y[i],y[i+1],S[i+1],S[i]);y=S}}}if(a.count){let c=a.build();c.computeVertexNormals(),B=c.index.count/3;let f=new oe({map:w.M.gravel.map,color:new _(.78,.75,.7)});J(f);let l={uLabCam:O.uLabCam};I(f,"gravel",u=>{Object.assign(u.uniforms,l),u.vertexShader=u.vertexShader.replace("#include <common>",`#include <common>
attribute vec3 color; varying vec3 vLabG;`).replace("#include <begin_vertex>",`#include <begin_vertex>
vLabG = color;`),u.fragmentShader=u.fragmentShader.replace("#include <common>",`#include <common>
varying vec3 vLabG;${K}
          vec2 labH2(vec2 p){ p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
          // celdas de Voronoi: distancia al borde (F2-F1) y valor aleatorio por piedra
          vec3 labVor(vec2 p){ vec2 i = floor(p), f = fract(p); float d1 = 8., d2 = 8.; float id = 0.;
            for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), o = labH2(i + g); vec2 rr = g + o - f; float d = dot(rr, rr);
              if (d < d1) { d2 = d1; d1 = d; id = labH2(i + g + 17.).x; } else if (d < d2) d2 = d; }
            return vec3(sqrt(d2) - sqrt(d1), id, d1); }`).replace("#include <map_fragment>",`
            vec2 gp = vLabWP.xz;
            vec4 gt = texture2D(map, gp * .25) * .6 + texture2D(map, mat2(.8,-.6,.6,.8) * gp * .09 + .3) * .4;
            vec3 gcol = gt.rgb;
            float gd = length(vLabWP - uLabCam);
            float near = 1. - smoothstep(25., 90., gd);
            if (near > 0.) {
              vec3 v = labVor(gp * 9.);
              float stone = mix(.78, 1.18, v.y) * (.72 + .28 * smoothstep(0., .18, v.x));
              gcol *= mix(1., stone, near * .9);
            }
            // rastrillado paralelo a la pista (uv.x = distancia lateral en m)
            float rake = .5 + .5 * sin(vMapUv.x * 18.85);
            gcol *= 1. - .08 * rake * (1. - smoothstep(30., 120., gd)) * (1. - vLabG.y);
            // roderas: grava removida, m\xE1s oscura y basta
            gcol *= 1. - .35 * vLabG.y;
            // talud y labio algo m\xE1s limpios; centro de la cubeta m\xE1s sucio
            gcol *= .93 + .1 * smoothstep(.75, 1., vLabG.z) + .05 * (1. - smoothstep(0., .1, vLabG.z));
            diffuseColor.rgb *= gcol;`)});let t=new Z(c,f);t.name="labGravel",t.receiveShadow=!0,t.matrixAutoUpdate=!1,E.add(t),A={on(){G.visible=!1},off(){G.visible=!0},dispose(){G.visible=!0,c.dispose(),f.dispose()}},F.push(A),P.push(`grava (${Math.round(B/1e3)}k tri)`)}}return{note:P.join(" \xB7 ")||"sin agua ni trampas de grava en este circuito",enable(){E.visible=!0;for(let e of F)e.on()},disable(){E.visible=!1;for(let e of F)e.off()},update(e,o){H?.update(o)},dispose(){for(let e of F)e.dispose();E.removeFromParent()},info:()=>{let e=-1,o=1e9,m=-1,v=1;if(H)for(let n=0;n<r.N;n+=2){let b=w.waterD(r.pts[n].x,r.pts[n].z);b<o&&(o=b,e=n)}if(A){let n=0;[r.surfL,r.surfR].forEach((b,L)=>{let d=0;for(let a=0;a<r.N;a++)d=b[a]===1?d+1:0,d>n&&(n=d,m=a-Math.floor(d/2),v=L?1:-1)})}return{water:!!H,waterIdx:e,waterGap:+o.toFixed(1),gravelIdx:m,gravelSide:v,gravelTris:B}}}}export{ge as create};
