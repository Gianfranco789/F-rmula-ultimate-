// uso: node scripts/ver-pista.mjs carpeta/ 'pista@metros@aMetros'  (aNNN = vista aérea en el metro NNN)
import { chromium } from 'playwright'; import { startServer } from '../server.mjs';
const [out,...L]=process.argv.slice(2); const sv=await startServer(0,'127.0.0.1'),b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
for(const it of L){const [t,...ms]=it.split('@');const p=await b.newPage({viewport:{width:900,height:506}});p.on('pageerror',e=>console.log('ERR',e.message));await p.goto(`http://127.0.0.1:${sv.address().port}/index.html?auto=race&autopilot=1&track=${t}&q=media&dynres=0`);await p.waitForFunction(()=>window.__game?.race,null,{timeout:60000});
for(const m of ms){const alto=m.startsWith('a');await p.evaluate(async([m,alto])=>{const g=__game,r=g.race,T=r.track;window.__freeze=true;document.querySelector('#hud').style.display='none';const pl=r.player||r.cars[0].physics||r.cars[0];
 const i=Math.round(m/T.length*T.N)%T.N;const P=T.pts,q=k=>{const a=P[(k+T.N)%T.N];return a.isVector3?[a.x,a.y,a.z]:a};const a=Array.isArray(P)?q(i):[P[i*3],P[i*3+1],P[i*3+2]],c=Array.isArray(P)?q(i+12):[P[(i+12)%T.N*3],P[(i+12)%T.N*3+1],P[(i+12)%T.N*3+2]];
 const cam=g.camera;window.__cam=()=>{if(alto){cam.position.set(a[0]+1,a[1]+95,a[2]+60);cam.lookAt(a[0],a[1],a[2])}else{cam.position.set(a[0],a[1]+2.2,a[2]);cam.lookAt(c[0],c[1]+1,c[2])}cam.fov=60;cam.updateProjectionMatrix();cam.updateMatrixWorld()};
 const R=g.renderer,o=R.render.bind(R);if(!R.__o){R.__o=1;R.render=(s,k)=>{if(k===cam)window.__cam();o(s,k)}}await new Promise(r=>setTimeout(r,700))},[+m.replace('a',''),alto]);await p.screenshot({path:`${out}/${t}-${m}.jpg`,type:'jpeg',quality:85})}await p.close()}
await b.close();process.exit(0)
