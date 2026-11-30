import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

const $ = (id) => document.getElementById(id);
const gameEl = $('game');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x91b9c5);
scene.fog = new THREE.Fog(0x91b9c5, 55, 155);
const camera = new THREE.PerspectiveCamera(76, innerWidth/innerHeight, 0.1, 220);
camera.rotation.order = 'YXZ';
const renderer = new THREE.WebGLRenderer({antialias:true, powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
gameEl.appendChild(renderer.domElement);

const hemi = new THREE.HemisphereLight(0xdff6ff, 0x53624a, 2.0); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0d1, 2.2); sun.position.set(-35,65,25); sun.castShadow=true; sun.shadow.mapSize.set(1024,1024); sun.shadow.camera.left=-90; sun.shadow.camera.right=90; sun.shadow.camera.top=90; sun.shadow.camera.bottom=-90; scene.add(sun);
const mat = (color, roughness=.88) => new THREE.MeshStandardMaterial({color,roughness});
const groundMat = mat(0x6d8665); const ground = new THREE.Mesh(new THREE.PlaneGeometry(150,150),groundMat); ground.rotation.x=-Math.PI/2; ground.receiveShadow=true; scene.add(ground);
const grid = new THREE.GridHelper(150,60,0x809d78,0x809d78); grid.position.y=.012; grid.material.transparent=true; grid.material.opacity=.12; scene.add(grid);

const staticMeshes=[]; const colliders=[]; const bots=[]; const pickups=[]; const tracers=[];
const boxGeo = new THREE.BoxGeometry(1,1,1);
function addBox(x,y,z,sx,sy,sz,color,solid=true){
  const m=new THREE.Mesh(boxGeo,mat(color)); m.position.set(x,y,z); m.scale.set(sx,sy,sz); m.castShadow=true; m.receiveShadow=true; scene.add(m);
  if(solid){staticMeshes.push(m);colliders.push({x,z,hx:sx/2,hz:sz/2,solid:true});} return m;
}
function addTree(x,z,scale=1){
  const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.22*scale,.32*scale,2.2*scale,7),mat(0x6b4930));trunk.position.set(x,1.1*scale,z);trunk.castShadow=true;scene.add(trunk);
  const crown=new THREE.Mesh(new THREE.ConeGeometry(1.25*scale,3.5*scale,7),mat(0x315d45));crown.position.set(x,3.1*scale,z);crown.castShadow=true;scene.add(crown);
  colliders.push({x,z,hx:.6*scale,hz:.6*scale,solid:true});
}
// Low-poly arena: cover, cabins, towers and tree clusters.
for(let i=0;i<11;i++){
  const a=i/11*Math.PI*2, r=43+(i%3)*4; addTree(Math.cos(a)*r,Math.sin(a)*r,.8+(i%3)*.12);
}
addBox(-22,2,-18,13,4,10,0x8b7762); addBox(-22,4.5,-18,14,1,11,0x4c5c62);
addBox(25,2,18,12,4,13,0x9b8062); addBox(25,4.4,18,13,1,14,0x485f67);
addBox(4,1.7,-32,10,3.4,8,0x647c80); addBox(-36,1.8,16,8,3.6,12,0x9b8b70);
addBox(0,1.1,12,7,2.2,3,0x536c71); addBox(14,1.1,-4,3,2.2,8,0x7f6954);
addBox(-10,1.2,2,8,2.4,3,0x827258); addBox(34,1.1,-22,3,2.2,10,0x6c7772);
for(let i=0;i<18;i++){
  const a=i*2.399, r=10+(i%5)*6; const x=Math.cos(a)*r,z=Math.sin(a)*r;
  if(Math.abs(x)<9&&Math.abs(z)<9)continue;
  if(i%3===0)addTree(x,z,.65+(i%2)*.25); else addBox(x,.65,z,1.8+(i%3),1.3,1.8+(i%2),i%2?0x8a7257:0x687a79);
}
// Distant boundary rocks make the island feel enclosed.
for(let i=0;i<42;i++){const a=i/42*Math.PI*2,r=68;const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(1.5+(i%3)*.45,0),mat(0x667879));rock.position.set(Math.cos(a)*r,.8,Math.sin(a)*r);rock.scale.y=.75;rock.castShadow=true;scene.add(rock);}

const stormMat=new THREE.MeshBasicMaterial({color:0x38bdf8,transparent:true,opacity:.72});
const stormRing=new THREE.Mesh(new THREE.TorusGeometry(60,.16,5,160),stormMat); stormRing.rotation.x=Math.PI/2; stormRing.position.y=.08;scene.add(stormRing);
const stormFloor=new THREE.Mesh(new THREE.CircleGeometry(60,96),new THREE.MeshBasicMaterial({color:0x0ea5e9,transparent:true,opacity:.045,side:THREE.DoubleSide}));stormFloor.rotation.x=-Math.PI/2;stormFloor.position.y=.025;scene.add(stormFloor);

const player={pos:new THREE.Vector3(0,0,0),health:100,shield:50,alive:true,kills:0,ammo:30,reserve:150,reloading:false,fireAt:0};
let yaw=0,pitch=0,started=false,ended=false,elapsed=0,stormRadius=60,stormClock=0,stormStage=0,matchStart=0,lastTime=0,moveX=0,moveZ=0,sprint=false,fireHeld=false;
const raycaster=new THREE.Raycaster(); const center=new THREE.Vector2(0,0);
const tempVec=new THREE.Vector3();
function rand(min,max){return min+Math.random()*(max-min)}
function randomArenaPoint(radius=44){const a=rand(0,Math.PI*2),r=Math.sqrt(Math.random())*radius;return new THREE.Vector3(Math.cos(a)*r,0,Math.sin(a)*r)}
function canMoveTo(x,z,r=.55){
  if(Math.abs(x)>71||Math.abs(z)>71)return false;
  for(const c of colliders){const cx=Math.max(c.x-c.hx,Math.min(x,c.x+c.hx)),cz=Math.max(c.z-c.hz,Math.min(z,c.z+c.hz));const dx=x-cx,dz=z-cz;if(dx*dx+dz*dz<r*r)return false;}
  return true;
}
function moveActor(actor,dx,dz,r=.55){let nx=actor.pos.x+dx,nz=actor.pos.z+dz;if(canMoveTo(nx,nz,r)){actor.pos.x=nx;actor.pos.z=nz;return;}if(canMoveTo(nx,actor.pos.z,r))actor.pos.x=nx;if(canMoveTo(actor.pos.x,nz,r))actor.pos.z=nz;}

function makeBot(index){
  const colors=[0xf97316,0x8b5cf6,0xeab308,0xec4899,0x14b8a6];
  const g=new THREE.Group();
  const body=new THREE.Mesh(new THREE.BoxGeometry(.78,1.05,.42),mat(colors[index]));body.position.y=1.2;body.castShadow=true;g.add(body);
  const vest=new THREE.Mesh(new THREE.BoxGeometry(.82,.46,.45),mat(0x273548));vest.position.set(0,1.23,.015);g.add(vest);
  const head=new THREE.Mesh(new THREE.SphereGeometry(.29,9,7),mat(0xd7aa85));head.position.y=2.02;head.castShadow=true;g.add(head);
  const helmet=new THREE.Mesh(new THREE.SphereGeometry(.31,9,5,0,Math.PI*2,0,Math.PI/2),mat(0x263b46));helmet.position.y=2.12;g.add(helmet);
  const armMat=mat(0xc49a79),legMat=mat(0x334155);
  for(const side of [-1,1]){const arm=new THREE.Mesh(new THREE.BoxGeometry(.22,.78,.25),armMat);arm.position.set(side*.53,1.22,0);g.add(arm);const leg=new THREE.Mesh(new THREE.BoxGeometry(.28,.72,.3),legMat);leg.position.set(side*.2,.43,0);g.add(leg);}
  const gun=new THREE.Mesh(new THREE.BoxGeometry(.16,.16,.72),mat(0x111827));gun.position.set(.37,1.35,.45);g.add(gun);
  scene.add(g);
  let p=randomArenaPoint(48);while(!canMoveTo(p.x,p.z,1))p=randomArenaPoint(48);g.position.set(p.x,0,p.z);
  const bot={id:index+1,name:['Rook','Viper','Ghost','Nova','Mako'][index],group:g,pos:new THREE.Vector3(p.x,0,p.z),health:100,alive:true,target:null,roam:randomArenaPoint(45),think:rand(.1,.8),shoot:rand(.4,1.2),speed:rand(3.0,4.0),accuracy:rand(.58,.78),kills:0};bots.push(bot);return bot;
}
function spawnPickup(type,x,z){
  const color=type==='med'?0x4ade80:type==='shield'?0x38bdf8:0xfacc15;
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(.9,.7,.9),mat(color));mesh.position.set(x,.55,z);mesh.castShadow=true;scene.add(mesh);
  const glow=new THREE.PointLight(color,1.2,4);glow.position.set(x,1.1,z);scene.add(glow);pickups.push({type,mesh,glow,alive:true,phase:rand(0,5)});
}
for(let i=0;i<10;i++){const p=randomArenaPoint(48);spawnPickup(i%3===0?'med':i%3===1?'ammo':'shield',p.x,p.z)}

function addTracer(start,end,color=0xfde68a){const geom=new THREE.BufferGeometry().setFromPoints([start.clone(),end.clone()]);const line=new THREE.Line(geom,new THREE.LineBasicMaterial({color,transparent:true,opacity:.9}));scene.add(line);tracers.push({line,life:.09});}
function feed(msg){const el=document.createElement('div');el.className='feedline';el.textContent=msg;$('feed').prepend(el);while($('feed').children.length>4)$('feed').lastChild.remove();setTimeout(()=>el.remove(),4800);}
let toastTimer;function toast(msg){$('toast').textContent=msg;$('toast').style.opacity='1';clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').style.opacity='0',1500)}
function applyDamage(target,amount,attacker){if(!target.alive)return;let remaining=amount;if(target===player){const absorbed=Math.min(target.shield,remaining);target.shield-=absorbed;remaining-=absorbed;target.health=Math.max(0,target.health-remaining);updateHud();if(target.health<=0){target.alive=false;finish(false,attacker?.name||'the storm');}}else{target.health=Math.max(0,target.health-remaining);if(target.health<=0){target.alive=false;target.group.visible=false;if(attacker===player){player.kills++;feed('YOU eliminated '+target.name);toast('ELIMINATION +1');}else if(attacker){attacker.kills++;feed(attacker.name+' eliminated '+target.name);}else feed(target.name+' was eliminated');updateHud();checkWinner();}}}
function checkWinner(){const alive=bots.filter(b=>b.alive).length;if(player.alive&&alive===0)finish(true);else if(player.alive&&alive===0)finish(true);}
function finish(win,by=''){if(ended)return;ended=true;started=false;$('hud').style.display='none';$('endScreen').style.display='flex';$('endEyebrow').textContent=win?'CHAMPION · LAST PLAYER STANDING':'MATCH OVER';$('endTitle').textContent=win?'VICTORY':'ELIMINATED';$('endTitle').style.color=win?'#a3e635':'#fb7185';$('endStats').innerHTML=`Eliminations: <b>${player.kills}</b><br>Survivors left: <b>${bots.filter(b=>b.alive).length+(player.alive?1:0)}</b><br>${by?`Eliminated by: <b>${by}</b><br>`:''}Survival time: <b>${formatTime(elapsed)}</b>`;document.exitPointerLock?.();}
function formatTime(t){const m=Math.floor(t/60).toString().padStart(2,'0'),s=Math.floor(t%60).toString().padStart(2,'0');return m+':'+s}
function updateHud(){const alive=bots.filter(b=>b.alive).length+(player.alive?1:0);$('playersLeft').textContent=alive;$('kills').textContent=player.kills;$('healthText').textContent=Math.ceil(player.health);$('shieldText').textContent=Math.ceil(player.shield);$('healthFill').style.width=player.health+'%';$('shieldFill').style.width=(player.shield/50*100)+'%';$('ammo').innerHTML=`${player.ammo} <span>/ ${player.reserve}</span>`;$('clock').textContent=formatTime(elapsed);}
function reload(){if(!started||player.reloading||player.ammo===30||player.reserve<=0)return;player.reloading=true;$('reloadHint').textContent='RELOADING…';setTimeout(()=>{if(!started&&ended)return;const n=Math.min(30-player.ammo,player.reserve);player.ammo+=n;player.reserve-=n;player.reloading=false;$('reloadHint').textContent='[R] RELOAD';updateHud();},1350)}

const gun=new THREE.Group();camera.add(gun);scene.add(camera);
const gunBody=new THREE.Mesh(new THREE.BoxGeometry(.22,.2,.78),mat(0x182634));gunBody.position.set(.35,-.35,-.62);gun.add(gunBody);
const barrel=new THREE.Mesh(new THREE.CylinderGeometry(.045,.045,.44,8),mat(0x475569));barrel.rotation.x=Math.PI/2;barrel.position.set(.35,-.31,-1.08);gun.add(barrel);
const grip=new THREE.Mesh(new THREE.BoxGeometry(.12,.26,.16),mat(0x111827));grip.position.set(.35,-.52,-.48);gun.add(grip);
const muzzleLight=new THREE.PointLight(0xffd166,0,3);gun.add(muzzleLight);

function playerShoot(){
  if(!started||player.reloading||player.ammo<=0||performance.now()<player.fireAt)return;
  player.fireAt=performance.now()+145;player.ammo--;updateHud();muzzleLight.intensity=3;setTimeout(()=>muzzleLight.intensity=0,45);
  raycaster.setFromCamera(center,camera);raycaster.far=80;const targets=[];for(const b of bots)if(b.alive){b.group.traverse(o=>{if(o.isMesh)targets.push(o)})}
  const hits=raycaster.intersectObjects(targets,false);const walls=raycaster.intersectObjects(staticMeshes,false);let end=camera.position.clone().add(camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(65));
  if(hits.length&&(!walls.length||hits[0].distance<walls[0].distance)){const hit=hits[0],target=bots.find(b=>b.alive&&b.group===hit.object.parent);
    end.copy(hit.point);if(target){const headshot=hit.object.geometry?.type==='SphereGeometry';applyDamage(target,headshot?48:31,player);$('hitmarker').style.opacity='1';setTimeout(()=>$('hitmarker').style.opacity='0',90);}
  }else if(walls.length){end.copy(raycaster.ray.origin).add(raycaster.ray.direction.multiplyScalar(walls[0].distance));}
  addTracer(camera.position.clone().add(camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(.8)),end,0xfde68a);
  if(player.ammo===0&&player.reserve>0)toast('OUT OF AMMO · RELOAD');
}
function nearestTarget(bot){let best=null,bestD=Infinity;const candidates=[player,...bots.filter(b=>b!==bot&&b.alive)];for(const t of candidates){if(!t.alive)continue;const d=bot.pos.distanceTo(t.pos);if(d<bestD&&d<42){best=t;bestD=d;}}return best;}
function hasSight(from,to){const start=new THREE.Vector3(from.x,1.45,from.z),end=new THREE.Vector3(to.x,1.5,to.z),dir=end.clone().sub(start);const len=dir.length();dir.normalize();raycaster.set(start,dir);raycaster.far=len;return raycaster.intersectObjects(staticMeshes,false).length===0;}
function botShoot(bot,target){const from=new THREE.Vector3(bot.pos.x,1.45,bot.pos.z),to=new THREE.Vector3(target.pos.x,1.45,target.pos.z);addTracer(from,to,0xfb7185);if(target===player)applyDamage(player,rand(5,9),bot);else applyDamage(target,rand(7,12),bot);}
function updateBots(dt){
  for(const bot of bots){if(!bot.alive)continue;bot.think-=dt;bot.shoot-=dt;
    if(bot.think<=0){bot.target=nearestTarget(bot);if(!bot.target||bot.pos.distanceTo(bot.target.pos)>34)bot.roam=randomArenaPoint(47);bot.think=rand(.35,.8);}
    let dx=0,dz=0;const target=bot.target&&bot.target.alive?bot.target:null;let aimPoint=bot.roam;
    if(target){const dist=bot.pos.distanceTo(target.pos);aimPoint=target.pos;if(dist>11){dx=(target.pos.x-bot.pos.x)/Math.max(dist,.01);dz=(target.pos.z-bot.pos.z)/Math.max(dist,.01);}else if(dist<6){dx=(bot.pos.x-target.pos.x)/Math.max(dist,.01);dz=(bot.pos.z-target.pos.z)/Math.max(dist,.01);}else{const sign=bot.id%2?1:-1;dx=-(target.pos.z-bot.pos.z)/Math.max(dist,.01)*.42*sign;dz=(target.pos.x-bot.pos.x)/Math.max(dist,.01)*.42*sign;}
      if(bot.shoot<=0&&dist<31&&hasSight(bot.pos,target.pos)){bot.shoot=rand(.72,1.45);if(Math.random()<bot.accuracy*(dist<18?1:.72))botShoot(bot,target);}
    }else{const d=bot.pos.distanceTo(aimPoint);if(d>2){dx=(aimPoint.x-bot.pos.x)/d;dz=(aimPoint.z-bot.pos.z)/d;}}
    const stormD=Math.hypot(bot.pos.x,bot.pos.z);if(stormD>stormRadius-3){const d=Math.max(stormD,.01);dx+=(-bot.pos.x/d)*1.7;dz+=(-bot.pos.z/d)*1.7;}
    const mag=Math.hypot(dx,dz);if(mag>.01){dx/=mag;dz/=mag;moveActor(bot,dx*bot.speed*dt,dz*bot.speed*dt,.55);bot.group.rotation.y=Math.atan2(dx,dz);}
    bot.group.position.set(bot.pos.x,0,bot.pos.z);
  }
}
function updatePickups(dt){for(const p of pickups){if(!p.alive)continue;p.mesh.rotation.y+=dt*.7;p.mesh.position.y=.55+Math.sin(elapsed*2+p.phase)*.12;const d=Math.hypot(player.pos.x-p.mesh.position.x,player.pos.z-p.mesh.position.z);if(d<1.8){if(p.type==='med'&&player.health<100){player.health=Math.min(100,player.health+35);toast('MED KIT +35');}else if(p.type==='shield'&&player.shield<50){player.shield=Math.min(50,player.shield+25);toast('SHIELD +25');}else if(p.type==='ammo'){player.reserve=Math.min(240,player.reserve+45);toast('AMMO +45');}else continue;p.alive=false;p.mesh.visible=false;p.glow.visible=false;updateHud();}}}
function updateStorm(dt){stormClock+=dt;if(stormClock>55&&stormStage<5){stormStage++;stormClock=0;const sizes=[48,38,29,22,15];stormRadius=sizes[stormStage-1];stormRing.geometry.dispose();stormRing.geometry=new THREE.TorusGeometry(stormRadius,.16,5,160);stormFloor.geometry.dispose();stormFloor.geometry=new THREE.CircleGeometry(stormRadius,96);$('stormNotice').textContent=`ZONE ${stormStage}/5 · SHRINKING`;toast('THE SAFE ZONE IS CLOSING');}
  const d=Math.hypot(player.pos.x,player.pos.z);if(d>stormRadius){player.health=Math.max(0,player.health-dt*7);updateHud();if(player.health<=0){player.alive=false;finish(false,'the storm');}}
  for(const b of bots)if(b.alive&&Math.hypot(b.pos.x,b.pos.z)>stormRadius)b.health-=dt*4.5;
  for(const b of bots)if(b.alive&&b.health<=0){b.alive=false;b.group.visible=false;feed(b.name+' was lost in the storm');checkWinner();}
  $('stormNotice').textContent=stormStage===0?`SAFE ZONE · ${Math.max(0,Math.ceil(55-stormClock))}s UNTIL SHRINK`:`ZONE ${stormStage}/5 · ${Math.max(0,Math.ceil(55-stormClock))}s TO NEXT SHRINK`;
}
function updateMinimap(){const c=$('mapCanvas'),ctx=c.getContext('2d'),w=c.width;ctx.clearRect(0,0,w,w);ctx.fillStyle='rgba(15,35,43,.93)';ctx.fillRect(0,0,w,w);const scale=w/150;ctx.strokeStyle='rgba(148,163,184,.22)';ctx.lineWidth=1;for(let i=0;i<5;i++){ctx.beginPath();ctx.arc(w/2,w/2,(i+1)*w/10,0,Math.PI*2);ctx.stroke();}ctx.strokeStyle='#38bdf8';ctx.lineWidth=3;ctx.beginPath();ctx.arc(w/2,w/2,stormRadius*scale,0,Math.PI*2);ctx.stroke();
  for(const b of bots)if(b.alive){ctx.fillStyle='#fb7185';ctx.beginPath();ctx.arc(w/2+b.pos.x*scale,w/2+b.pos.z*scale,4.5,0,Math.PI*2);ctx.fill();}ctx.fillStyle='#a3e635';ctx.beginPath();ctx.arc(w/2+player.pos.x*scale,w/2+player.pos.z*scale,5.5,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#f0fdf4';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(w/2+player.pos.x*scale,w/2+player.pos.z*scale);ctx.lineTo(w/2+(player.pos.x+Math.sin(yaw)*5)*scale,w/2+(player.pos.z+Math.cos(yaw)*5)*scale);ctx.stroke();}

const keys={};addEventListener('keydown',e=>{keys[e.code]=true;if(e.code==='KeyR')reload();if(e.code==='Space')sprint=true;});addEventListener('keyup',e=>{keys[e.code]=false;if(e.code==='Space')sprint=false;});
renderer.domElement.addEventListener('click',()=>{if(started&&matchStart&&matchStart>0&&matchStart<2e10&&matchStart===1){} if(started&&document.pointerLockElement!==renderer.domElement&&matchStart===-1)renderer.domElement.requestPointerLock?.();});
addEventListener('mousemove',e=>{if(started&&document.pointerLockElement===renderer.domElement){yaw-=e.movementX*.0022;pitch-=e.movementY*.0022;pitch=Math.max(-1.35,Math.min(1.35,pitch));}});
renderer.domElement.addEventListener('mousedown',e=>{if(e.button===0&&started)fireHeld=true;});addEventListener('mouseup',()=>fireHeld=false);

// Touch controls: left stick for movement, right-side drag for camera, buttons for fire/reload/sprint.
const stick=$('stickBase'),knob=$('stickKnob');let stickPointer=null,lookPointer=null,lastLook=null;
stick.addEventListener('pointerdown',e=>{stickPointer=e.pointerId;stick.setPointerCapture(e.pointerId);moveStick(e);});
stick.addEventListener('pointermove',e=>{if(e.pointerId===stickPointer)moveStick(e);});
function moveStick(e){const r=stick.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2,dx=e.clientX-cx,dy=e.clientY-cy,len=Math.min(42,Math.hypot(dx,dy)),a=Math.atan2(dy,dx);const x=Math.cos(a)*len,y=Math.sin(a)*len;knob.style.transform=`translate(${x}px,${y}px)`;moveX=x/42;moveZ=y/42;}
function resetStick(){stickPointer=null;moveX=0;moveZ=0;knob.style.transform='translate(0,0)';}
stick.addEventListener('pointerup',resetStick);stick.addEventListener('pointercancel',resetStick);
$('lookZone').addEventListener('pointerdown',e=>{lookPointer=e.pointerId;lastLook={x:e.clientX,y:e.clientY};e.currentTarget.setPointerCapture(e.pointerId);});
$('lookZone').addEventListener('pointermove',e=>{if(e.pointerId!==lookPointer||!lastLook)return;const dx=e.clientX-lastLook.x,dy=e.clientY-lastLook.y;lastLook={x:e.clientX,y:e.clientY};yaw-=dx*.006;pitch=Math.max(-1.25,Math.min(1.25,pitch-dy*.005));});
function resetLook(){lookPointer=null;lastLook=null;}$('lookZone').addEventListener('pointerup',resetLook);$('lookZone').addEventListener('pointercancel',resetLook);
$('fireBtn').addEventListener('pointerdown',e=>{e.preventDefault();fireHeld=true;});$('fireBtn').addEventListener('pointerup',()=>fireHeld=false);$('fireBtn').addEventListener('pointercancel',()=>fireHeld=false);
$('reloadBtn').addEventListener('pointerdown',e=>{e.preventDefault();reload();});$('sprintBtn').addEventListener('pointerdown',()=>sprint=true);$('sprintBtn').addEventListener('pointerup',()=>sprint=false);$('sprintBtn').addEventListener('pointercancel',()=>sprint=false);

function startGame(){
  if(started)return;for(const b of bots){scene.remove(b.group);}bots.length=0;for(let i=0;i<5;i++)makeBot(i);
  player.pos.set(0,0,0);player.health=100;player.shield=50;player.alive=true;player.kills=0;player.ammo=30;player.reserve=150;player.reloading=false;player.fireAt=0;elapsed=0;stormClock=0;stormStage=0;stormRadius=60;ended=false;started=true;matchStart=-1;yaw=0;pitch=0;
  stormRing.geometry.dispose();stormRing.geometry=new THREE.TorusGeometry(stormRadius,.16,5,160);stormFloor.geometry.dispose();stormFloor.geometry=new THREE.CircleGeometry(stormRadius,96);
  $('startScreen').style.display='none';$('endScreen').style.display='none';$('hud').style.display='block';$('feed').innerHTML='';$('stormNotice').textContent='SAFE ZONE · 55s UNTIL SHRINK';updateHud();updateMinimap();
  const isCoarse=matchMedia('(pointer:coarse)').matches;if(!isCoarse){renderer.domElement.requestPointerLock?.();matchStart=-1;}else{matchStart=0;}
  toast('5 RIVALS DROPPED · GOOD LUCK');
}
$('startBtn').addEventListener('click',startGame);$('againBtn').addEventListener('click',()=>{for(const p of pickups){p.alive=true;p.mesh.visible=true;p.glow.visible=true;}startGame();});

function animate(now){requestAnimationFrame(animate);const dt=Math.min(.04,(now-lastTime)/1000||0);lastTime=now;
  if(started&&!ended){elapsed+=dt;const forward=(keys.KeyW?1:0)-(keys.KeyS?1:0)-moveZ,right=(keys.KeyD?1:0)-(keys.KeyA?1:0)+moveX;const len=Math.hypot(forward,right)||1;const speed=(sprint||keys.ShiftLeft?9:6.2);const sin=Math.sin(yaw),cos=Math.cos(yaw);const dx=(right*cos+forward*sin)/len*speed*dt,dz=(-right*sin+forward*cos)/len*speed*dt;moveActor(player,dx,dz,.48);
    camera.position.set(player.pos.x,1.68,player.pos.z);camera.rotation.set(pitch,yaw,0,'YXZ');
    if(fireHeld)playerShoot();updateBots(dt);updatePickups(dt);updateStorm(dt);updateHud();updateMinimap();
  }else if(!started){camera.position.set(0,18,33);camera.lookAt(0,0,0);camera.rotation.order='YXZ';}
  for(let i=tracers.length-1;i>=0;i--){tracers[i].life-=dt;if(tracers[i].life<=0){scene.remove(tracers[i].line);tracers.splice(i,1);}}
  renderer.render(scene,camera);
}
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
$('startScreen').style.display='flex';requestAnimationFrame(animate);