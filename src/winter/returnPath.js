import { Vector3, CubicBezierCurve3 } from 'three';
import { cues, smooth, mix, range } from './score.js';
import { zodiac } from './lines.js';

export const stagger=.29;
export const skyView={height:31, radius:7.75, pitch:6.45*Math.PI/180, depth:38.75};
export const home=new Vector3(0,skyView.height,skyView.radius);
export const skyFov=calm=>calm?32:28.4;
export const crown=new Vector3(0,8.3,0);

// Mount each familiar outline on a tangent plane of the celestial sphere.
// Only a change of display aspect refits the two patches. During a shot each
// ray is constant in world space, just like the background stars.
export function skyDirections(aspect) {
  const narrow=smooth(1.25,.46,aspect);
  const extent=Math.min(2.08,aspect);
  return zodiac.map((paths,i)=>{
    const points=paths.flat(), xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
    const mid=a=>(Math.max(...a)+Math.min(...a))*.5;
    const centre=mid(xs), latitude=mid(ys);
    const horizontal=(i?1:-1)*extent*mix(.157,.148,narrow);
    const vertical=mix(.145,.135,narrow)+(i?.002:0);
    const width=Math.min(i?.253:.223,extent*(i?.159:.144));
    const cos=Math.cos(latitude*Math.PI/180);
    const scale=width/((Math.max(...xs)-Math.min(...xs))*cos);
    const lines=paths.map(path=>path.map(([u,v])=>
      new Vector3(horizontal+(centre-u)*cos*scale,vertical+(v-latitude)*scale,-1).normalize()));
    // One physical star on each outline is both the arrival and release point.
    const source=i?lines[1][1]:lines[0][4];
    return {lines,source};
  });
}

export function projectChart(chart,camera,w,h) {
  const point=new Vector3();
  return chart.map(({lines})=>{
    let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
    for(const path of lines) for(const direction of path){
      point.copy(direction).transformDirection(camera.matrixWorldInverse);
      if(point.z>=0)continue;
      point.applyMatrix4(camera.projectionMatrix);
      const x=w*(.5+point.x*.5),y=h*(.5-point.y*.5);
      left=Math.min(left,x);right=Math.max(right,x);
      top=Math.min(top,y);bottom=Math.max(bottom,y);
    }
    if(right<=0 || left>=w || top>=h || bottom<=0) return null;
    left=Math.max(0,left);right=Math.min(w,right);
    top=Math.max(0,top);bottom=Math.min(h,bottom);
    return {x:(left+right)*.5,y:(top+bottom)*.5,width:right-left,height:bottom-top};
  });
}

// Bezier handles are derived from world-space velocities, not frame numbers.
// Adjacent spans thus share the same position and tangent at each beat.
function track(keys) {
  const spans=[];
  const velocity=keys.map((k,i)=>{
    if(i===0 || i===keys.length-1)return new Vector3();
    const [t0,a]=keys[i-1], [t1,b]=keys[i+1];
    return b.clone().sub(a).multiplyScalar(1/(t1-t0));
  });
  for(let i=1;i<keys.length;i++){
    const [from,a]=keys[i-1], [to,b]=keys[i], handle=(to-from)/3;
    spans.push({from,to,curve:new CubicBezierCurve3(a,
      a.clone().addScaledVector(velocity[i-1],handle),
      b.clone().addScaledVector(velocity[i],-handle),b)});
  }
  return (t,out=new Vector3())=>{
    const span=spans.find(k=>t<=k.to) || spans.at(-1);
    return span.curve.getPoint(range(span.from,span.to,t),out);
  };
}

// The world-space departure ray intersects the initial view at depth 38.75.
// Narrow displays keep the same vertical choreography with closer arcs.
export function flightPaths(chart,aspect,calm=false) {
  const width=mix(.49,1,smooth(.46,1.4,aspect))*Math.min(1,aspect/.42);
  return chart.map(({source},i)=>{
    const start=cues.detach+i*stagger;
    const origin=home.clone().addScaledVector(source,-skyView.depth/source.z);
    const k=(time,x,y,z)=>[time,new Vector3(x*width,y,z)];
    const keys=i===0?[
      [start,origin],
      k(cues.fall,-4.66,29.53,-18.9),
      k(cues.return,-1.89,21.71,-10.1),
      k(cues.horizon,-3.63,13.25,-3.95),
      k(cues.weave,-3.15,5.62,1.05),
      k(cues.weave+.88,.34,6.76,2.63),
      k(cues.fuse,1.86,7.48,-.22),
      k(cues.fuse+.87,-.21,8.55,-1.12),
      k(cues.crown-.46,-.63,8.58,.12),
      [cues.crown,crown],
    ]:[
      [start,origin],
      k(cues.fall+.18,4.93,29.42,-19.6),
      k(cues.return+.11,2.13,21.8,-8.52),
      k(cues.horizon+.07,3.64,13.57,-2.38),
      k(cues.weave,3.48,6.11,-.78),
      k(cues.weave+.95,.03,7.98,-2.72),
      k(cues.fuse,-2.05,7.71,.55),
      k(cues.fuse+.71,.03,8.14,1.51),
      k(cues.crown-.48,.74,8.09,.23),
      [cues.crown,crown],
    ];
    if(calm) keys.splice(6,3);
    return {start,at:track(keys)};
  });
}

