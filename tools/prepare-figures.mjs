// Build the two static miniatures from their standalone, color-painted GLBs.
// Run from 版本1, with Node.js 22+.
// npm install --prefix .work/reduce --no-audit --no-fund meshoptimizer@1.3.0
// node tools/prepare-figures.mjs [path-to-Doria.glb] [path-to-lubu-character.glb]
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strict as assert } from 'node:assert';
import { MeshoptSimplifier as simplify } from '../.work/reduce/node_modules/meshoptimizer/meshopt_simplifier.js';

const root=dirname(dirname(fileURLToPath(import.meta.url)));
const destination=join(root,'public/winter/figures');
const sources=[
  process.argv[2] ?? join(root,'../朵莉亚精修版/Doria.glb'),
  process.argv[3] ?? join(root,'../吕布·圣诞狂欢/lubu-character.glb'),
];

// Per-primitive targets, in original GLB material order. Face, eyes, hair,
// outer skirt and antlers have a larger budget than broad fabric surfaces.
const targets={
  doria:[
    [1350,2650,400,350,350,330,660,330,250,770,280,800,500,730,470,180,650,235,180,
      5900,2300,400,720,1040,195,380,215,9500,2220,6900],
  ],
  lubu:[
    [5600], // skin
    [660,720,350,110,420,2600,600], // eye layers, brows and hair
    [1350,320,550,3800,185,285], // hat, antlers and holly
    [4100,1600,400,160,5700,1500,400], // coat and fur
    [580,970,1500,740,485,115,120,200,84,80,135], // insignia
    [1000,130,90,450,190,1500,1500,400,170,1680,354], // boots
    [620,540,780,1240,230,110,140,570,210,80,235,75,145], // bracers
    [350,860,1230,290,130], // gloves
  ],
};
const types={5123:Uint16Array,5125:Uint32Array,5126:Float32Array};
const sizes={SCALAR:1,VEC2:2,VEC3:3};
const pad4=length=>(4-length%4)%4;
function asGLB(doc,bytes){
  const json=Buffer.from(JSON.stringify(doc),'utf8');
  const jsonLength=json.length+pad4(json.length);
  const data=Buffer.alloc(28+jsonLength+bytes.length);
  data.write('glTF',0);
  data.writeUInt32LE(2,4);
  data.writeUInt32LE(data.length,8);
  data.writeUInt32LE(jsonLength,12);
  data.write('JSON',16);
  data.fill(0x20,20,20+jsonLength);
  json.copy(data,20);
  data.writeUInt32LE(bytes.length,20+jsonLength);
  data.write('BIN\0',24+jsonLength);
  bytes.copy(data,28+jsonLength);
  return data;
}
function bounds(values){
  const min=[Infinity,Infinity,Infinity],max=min.map(()=>-Infinity);
  for(let i=0;i<values.length;i++){
    const k=i%3;
    if(values[i]<min[k])min[k]=values[i];
    if(values[i]>max[k])max[k]=values[i];
  }
  return {min,max};
}
function extrema(values){
  // Retain the head, foot and silhouette extrema used to match the sphere.
  const fixed=new Uint8Array(values.length/3);
  const {min,max}=bounds(values);
  for(const set of [min,max])for(let axis=0;axis<3;axis++){
    for(let i=axis;i<values.length;i+=3)if(values[i]===set[axis]){
      fixed[Math.floor(i/3)]=1;
      break;
    }
  }
  return fixed;
}
function reduce(indices,attrs,target,fur){
  const {POSITION:position,NORMAL:normal,COLOR_0:color}=attrs;
  const fixed=extrema(position);
  if(fur){
    // Each fur strand in the source is a separate five-vertex ribbon.
    // Keep a uniform sample of *complete* strands and all extremal strands.
    const count=position.length/15;
    assert.equal(indices.length,count*9);
    const keep=new Set();
    for(let k=0;k<fixed.length;k++)if(fixed[k])keep.add(Math.floor(k/5));
    const desired=Math.ceil(target/3);
    for(let i=0;i<desired;i++)keep.add(Math.floor((i+.5)*count/desired));
    const sparse=new Uint32Array(9*keep.size);
    let offset=0;
    for(const strand of keep){
      sparse.set(indices.subarray(strand*9,strand*9+9),offset);
      offset+=9;
    }
    return sparse;
  }
  const weights=color?[.25,.25,.25,.92,.92,.92]:[.25,.25,.25];
  const attributes=new Float32Array(weights.length*fixed.length);
  for(let i=0;i<fixed.length;i++){
    const offset=i*weights.length;
    attributes.set(normal.subarray(i*3,i*3+3),offset);
    if(color)attributes.set(color.subarray(i*3,i*3+3),offset+3);
  }
  // Collapse edges, never resample or regenerate the vertex attributes.
  const [result]=simplify.simplifyWithAttributes(indices,position,3,attributes,weights.length,
    weights,fixed,target*3,1,['Permissive','RegularizeLight']);
  return result;
}
function prepare(file,name){
  const data=readFileSync(file);
  assert.equal(data.toString('ascii',0,4),'glTF');
  assert.equal(data.readUInt32LE(4),2);
  const jsonLength=data.readUInt32LE(12);
  const source=JSON.parse(data.subarray(20,20+jsonLength));
  assert.equal(source.meshes.length,targets[name].length,'Use the standalone character GLB.');
  assert.ok(!source.images && !source.skins && !source.animations);
  const out=structuredClone(source);
  out.accessors=[];out.bufferViews=[];
  out.asset.generator='Winter figurines / meshoptimizer 1.3.0';
  const chunks=[];
  let byteLength=0,before=0,after=0;
  function read(id){
    const item=source.accessors[id],view=source.bufferViews[item.bufferView];
    assert.ok(!view.byteStride&&!item.sparse&&view.buffer===0);
    return new types[item.componentType](data.buffer,
      data.byteOffset+28+jsonLength+(view.byteOffset??0)+(item.byteOffset??0),item.count*sizes[item.type]);
  }
  function save(array,type,attribute){
    const bytes=Buffer.from(array.buffer,array.byteOffset,array.byteLength);
    const componentType=array instanceof Float32Array?5126:array instanceof Uint16Array?5123:5125;
    const view={buffer:0,byteLength:bytes.length,byteOffset:byteLength,target:attribute?34962:34963};
    const item={bufferView:out.bufferViews.length,componentType,count:array.length/sizes[type],type};
    if(attribute==='POSITION')Object.assign(item,bounds(array));
    out.bufferViews.push(view);
    const pad=pad4(bytes.length);
    chunks.push(bytes,Buffer.alloc(pad));byteLength+=bytes.length+pad;
    return out.accessors.push(item)-1;
  }
  for(const [mi,mesh] of source.meshes.entries()){
    assert.equal(mesh.primitives.length,targets[name][mi].length);
    let faces=0;
    for(const [pi,p] of mesh.primitives.entries()){
      const destination=out.meshes[mi].primitives[pi];
      const attrs=Object.fromEntries(Object.entries(p.attributes).map(([key,id])=>[key,read(id)]));
      const indices=new Uint32Array(read(p.indices));
      const target=targets[name][mi][pi];
      const reduced=reduce(indices,attrs,target,name==='lubu'&&p.material===18);
      assert.ok(reduced.length>0);
      const [remap,count]=simplify.compactMesh(reduced);
      for(const [key,values] of Object.entries(attrs)){
        const type=source.accessors[p.attributes[key]].type;
        const size=sizes[type],packed=new Float32Array(count*size);
        for(let i=0;i<remap.length;i++)if(remap[i]<count){
          packed.set(values.subarray(i*size,i*size+size),remap[i]*size);
        }
        destination.attributes[key]=save(packed,type,key);
      }
      destination.indices=save(count<65535?new Uint16Array(reduced):reduced,'SCALAR');
      before+=indices.length/3;after+=reduced.length/3;faces+=reduced.length/3;
      if(process.env.DETAIL)console.log(mi,pi,source.materials[p.material].name,target,reduced.length/3);
    }
    console.log(source.nodes.find(node=>node.mesh===mi).name,faces);
  }
  out.buffers=[{byteLength}];
  const glb=asGLB(out,Buffer.concat(chunks));
  console.log(name,{before,after,bytes:glb.length});
  return {glb,after,path:join(destination,name+'.glb')};
}
await simplify.ready;
const results=[prepare(sources[0],'doria'),prepare(sources[1],'lubu')];
const total=results.reduce((sum,item)=>sum+item.after,0);
console.log('Total triangles:',total);
assert.ok(total<98000,'Adjust primitive budgets before publishing.');
mkdirSync(destination,{recursive:true});
for(const result of results){
  assert.ok(!sources.map(file=>resolve(file)).includes(resolve(result.path)));
  writeFileSync(result.path,result.glb);
}
