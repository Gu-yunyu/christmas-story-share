import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Box3, Group, PerspectiveCamera, Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createFigures} from '../src/winter/fir/Figures.js';
import {mounts, centreY, centreZ, hookY, swingAngle} from '../src/winter/fir/FigureLayout.js';
import {crystalBall} from '../src/winter/Passage.js';
import {lensAt,setCamera} from '../src/winter/camera.js';
import {score,cues} from '../src/winter/score.js';

const vec=()=>new Vector3();
const crystal=crystalBall(null,{});
const diameter=crystal.userData.radius*2;
const near=(a,b,eps=1e-5)=>assert.ok(Math.abs(a-b)<eps,`${a} vs ${b}`);
async function load(id){
  const bytes=await readFile(new URL('../public/winter/figures/'+id+'.glb',import.meta.url));
  return (await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'')).scene;
}
async function pair(options={}){
  const result=createFigures({diameter,load,...options});
  await result.ready;
  return result;
}
function projectedHeight(mesh,camera){
  const positions=mesh.geometry.getAttribute('position');
  const v=vec();
  let bottom=Infinity,top=-Infinity;
  for(let i=0;i<positions.count;i++){
    v.fromBufferAttribute(positions,i).applyMatrix4(mesh.matrixWorld).project(camera);
    bottom=Math.min(bottom,v.y);top=Math.max(top,v.y);
  }
  return top-bottom;
}

test('两份独立 GLB 保留顶点色和材质，载入后连金线挂环合计不到十万面',async()=>{
  let count=0;
  for(const mount of mounts){
    const source=await load(mount.id);
    const materials=new Set();
    let painted=0;
    source.traverse(node=>{
      if(!node.isMesh)return;
      materials.add(node.material);
      if(node.geometry.getAttribute('color'))painted++;
      count+=node.geometry.index.count/3;
      assert.ok(node.geometry.getAttribute('normal'));
    });
    assert.ok(painted>0);
    assert.equal(materials.size,mount.id==='doria'?30:29);
  }
  const {group,dispose}=await pair({calm:true});
  let total=0,bodies=0;
  assert.equal(group.children.length,2);
  for(const pivot of group.children){
    assert.equal(pivot.children.length,2);
    for(const mesh of pivot.children){
      total+=mesh.geometry.index.count/3;
      if(mesh.name.endsWith('-figure'))bodies+=mesh.geometry.index.count/3;
      const {position,albedo,finish,glow}=mesh.geometry.attributes;
      for(const attr of [albedo,finish,glow])assert.equal(attr.count,position.count);
    }
  }
  assert.equal(count,bodies);
  assert.ok(total<100000 && total>count);
  dispose();
});

test('人偶按水晶球直径统一缩放，坐标居中、挂针贴合头顶并向内旋转12度',async()=>{
  const {group,update,dispose}=await pair({calm:true});
  update(score(35,12));group.updateMatrixWorld(true);
  for(const mount of mounts){
    const pivot=group.getObjectByName(mount.id);
    const mesh=pivot.getObjectByName(mount.id+'-figure');
    const box=new Box3().setFromObject(mesh,true);
    near(box.max.y-box.min.y,diameter);
    const v=mesh.getWorldPosition(vec());
    near(v.x,mount.x);near(v.y,centreY);near(v.z,centreZ);
    near(pivot.rotation.y,-Math.sign(mount.x)*Math.PI/15);
    near(pivot.position.y,hookY);
    const socket=new Vector3(...mount.socket);
    let gap=Infinity;
    const pos=mesh.geometry.getAttribute('position');
    for(let i=0;i<pos.count;i++)gap=Math.min(gap,v.fromBufferAttribute(pos,i).distanceTo(socket));
    assert.ok(gap<.001);
    const attachment=mesh.localToWorld(socket);
    near(attachment.x,pivot.position.x);near(attachment.z,pivot.position.z);
    const thread=new Box3().setFromObject(pivot.getObjectByName(mount.id+'-bail'),true);
    assert.ok(thread.containsPoint(attachment)&&thread.containsPoint(pivot.position));
  }
  dispose();
});

test('正面展示、推镜发现与结尾时，实际人物投影高度和球径偏差在5%内',async()=>{
  const {group,update,dispose}=await pair();
  const camera=new PerspectiveCamera(38,1,.007,190);
  for(const aspect of [16/9,844/390,390/844]){
    for(const t of [15.5,30.8,34.5,35,35.15,35.6,148.5,cues.end]){
      setCamera(camera,lensAt(t,aspect),aspect);
      update(score(t,12));group.updateMatrixWorld(true);
      crystal.position.y=4.2+.019*Math.sin(.8*t);
      crystal.updateMatrixWorld(true);
      const sphere=projectedHeight(crystal.children[0],camera);
      for(const {id} of mounts){
        const mesh=group.getObjectByName(id+'-figure');
        const ratio=projectedHeight(mesh,camera)/sphere;
        assert.ok(Math.abs(ratio-1)<.05,`${id} at ${t}, aspect ${aspect}, ratio ${ratio}`);
      }
    }
  }
  dispose();
});

test('树枝生长时显现，摆幅受限且错开，暂停和重播不积累偏移，减少动态时静止',async()=>{
  const {group,update,dispose}=await pair();
  update(score(0,12));assert.equal(group.visible,false);
  update(score(9.75,12));assert.equal(group.visible,true);
  assert.ok(group.children.every(p=>p.scale.x>0&&p.scale.x<1));
  const pose=t=>{update(score(t,12));return group.children.map(p=>p.rotation.z)};
  assert.notEqual(mounts[0].period,mounts[1].period);
  for(let t=0;t<180;t+=.063)for(const mount of mounts){
    assert.ok(Math.abs(swingAngle(mount,t,false))<=Math.PI/60);
    assert.equal(swingAngle(mount,t,true),0);
  }
  const first=pose(19.3);
  assert.deepEqual(pose(19.3),first);
  pose(0);assert.deepEqual(pose(19.3),first);
  const lamps=group.children.map(p=>p.children[0].material.uniforms);
  pose(144);
  for(const light of lamps)assert.equal(light.relight.value,0);
  pose((cues.crown+cues.lit)/2);
  for(const light of lamps)near(light.relight.value,.5);
  pose(cues.end);
  for(const light of lamps)assert.equal(light.relight.value,1);
  dispose();
});

test('重建时只换父节点，销毁时四份几何、两份材质各释放一次',async()=>{
  const {group,dispose}=await pair();
  const first=new Group(),second=new Group();
  first.add(group);
  let geometries=0,materials=0;
  for(const pivot of group.children){
    for(const mesh of pivot.children)mesh.geometry.addEventListener('dispose',()=>geometries++);
    pivot.children[0].material.addEventListener('dispose',()=>materials++);
  }
  second.add(group);
  assert.equal(first.children.length,0);
  assert.equal(second.children[0],group);
  assert.equal(geometries+materials,0);
  dispose();dispose();
  assert.equal(geometries,4);assert.equal(materials,2);
  assert.equal(second.children.length,0);
});

test('单个挂件失败互不影响，提前销毁不会让迟到的资源重新挂载',async t=>{
  const warn=t.mock.method(console,'warn',()=>{});
  const result=await pair({load:id=>id==='lubu'?Promise.reject(new Error('missing')):load(id)});
  assert.equal(warn.mock.callCount(),1);
  assert.deepEqual(result.group.children.map(p=>p.name),['doria']);
  result.dispose();
  let released=0;
  const pending=createFigures({diameter,load:async(id,signal)=>{
    const source=await load(id);
    assert.equal(signal.aborted,true);
    let first;
    source.traverse(o=>{if(o.isMesh)first??=o});
    first.geometry.addEventListener('dispose',()=>released++);
    return source;
  }});
  pending.dispose();await pending.ready;
  assert.equal(pending.group.children.length,0);assert.equal(released,2);
});
