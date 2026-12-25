import { cues, mix, range, smooth } from './score.js';
import { skyDirections, flightPaths, skyView, skyFov } from './returnPath.js';

// Sample the same arc as the moving lights, a third of a second behind them.
// This makes a seek or a pause independent of frame rate.
export const FOLLOW_DELAY=.34;
// Blend the actual delayed altitude of the pair with the rail, so one
// meteor can lift above the other without pulling the camera off course.
function follow(t,paths){
  const rail=smooth(cues.detach,cues.fuse-.56,t);
  if(t<=cues.detach || t>=cues.fuse-.56)return {q:rail,lean:0};
  const [silver,rose]=paths.map(path=>path.at(t));
  const midpoint=silver.lerp(rose,.5);
  const weight=Math.sin(Math.PI*rail)**2;
  return {
    q:mix(rail,range(36,5.86,midpoint.y),.23*weight),
    lean:midpoint.x*.28*weight,
  };
}

// Keyframes in world coordinates, in seconds on the recording. Keep the rail
// independent of frame rate, so seeking and portrait rotation can sample it too.
export const shots = [
  [cues.orbit, -6.2, 5.45, 16.7, 38],
  [32, -4.4, 5.05, 15.05, 38],
  [34.3, -2.1, 4.66, 10.47, 37],
  [36, -.64, 4.36, 6.20, 36],
  [37.5, -.18, 4.23, 4.63, 35],
  [39, .12, 4.17, 3.78, 34],
  [40.7, .049, 4.21, 3.514, 32.6],
  [42, 0, 4.2, 3.41, 32],
  [43.12, -.009, 4.207, 3.115, 33],
  [cues.glass, 0, 4.2, 2.365, 42],
];

function slope(i, col) {
  const a=shots[Math.max(0,i-1)], b=shots[Math.min(shots.length-1,i+1)];
  const k=shots[i];
  if(k!==a && k!==b && (k[col]-a[col])*(b[col]-k[col])<=0) return 0;
  return (b[col]-a[col])/(b[0]-a[0]);
}

function rail(t) {
  let index=0;
  while (index<shots.length-2 && shots[index+1][0]<t) index++;
  const a=shots[index], b=shots[index+1], dt=b[0]-a[0];
  const u=range(a[0],b[0],t);
  return [1,2,3,4].map(col=>
    mix(a[col],b[col],u*u*(3-2*u)) +
    dt*u*(1-u)*((1-u)*slope(index,col)-u*slope(index+1,col)));
}

export function lensAt(t,aspect,calm=false,paths) {
  const portrait=smooth(1.02,.46,aspect);
  const boost=Math.min(1.28,Math.max(1,.565/aspect));
  let x,y,z,tx=0,ty,tz=0,fov=38;
  const [start,sx,sy,sz]=shots[0];
  const home=Math.atan2(sx,sz);
  const radius=Math.hypot(sx,sz);
  const approach=t>=start && t<cues.scatter;
  if (t>=cues.scatter) {
    const {q,lean}=follow(t-FOLLOW_DELAY,paths ?? flightPaths(skyDirections(aspect),aspect,calm));
    // A shallow arc keeps both the horizon and the two stars in frame.
    const r=mix(skyView.radius,21.7,q);
    const yaw=(calm?0:.034)*Math.min(1,aspect/1.22)*Math.sin(Math.PI*q)**2;
    const pitch=mix(skyView.pitch,Math.atan2(-1.55,21.7),q);
    x=Math.sin(yaw)*r; z=Math.cos(yaw)*r;
    y=mix(skyView.height,4.43,q);
    if(!calm)tx=lean;
    ty=y+Math.tan(pitch)*r;
    fov=mix(skyFov(calm),38+portrait*1.8,q);
  } else if (!approach) {
    const u=range(cues.tree,start,t);
    const arc=calm?home:Math.PI*2+home;
    const pass=arc*smooth(0,1,u)+.36*u*u*(u-1);
    const r=radius-.68*Math.sin(u*Math.PI)**2;
    x=Math.sin(pass)*r; z=Math.cos(pass)*r;
    y=mix(5.2,sy,smooth(0,1,u))+Math.sin(u*Math.PI)**2*.87;
    ty=3.8+.22*Math.sin(u*Math.PI)**2;
  } else {
    [x,y,z,fov]=rail(t);
    const discovery=smooth(start,35.9,t);
    ty=mix(3.8,4.2,discovery);
    tz=1.96*discovery;
    tx=-.095*Math.sin(Math.PI*discovery);
  }
  // Preserve the opening composition on narrow phones without crossing the bank.
  const wide=1-smooth(32,36,t);
  const extra=wide*portrait*3.35;
  const d=Math.hypot(x,z);
  x+=extra*x/d; z+=extra*z/d;
  fov+=portrait*(7.8+12*(boost-1))*wide;
  if(approach) fov+=portrait*15*smooth(35,40,t)*(1-smooth(42,44,t));
  const distance=Math.hypot(x,y-4.2,z-1.96);
  const macro=smooth(38.1,40.2,t);
  const crossing=smooth(42,cues.glass,t);
  // Focus starts at the silhouette, travels past two light strings, settles on
  // the shell, and follows the photograph through the entrance pupil.
  let focus=Math.hypot(x,y-3.8,z)-.6, iris=.009;
  if(approach) {
    const needle=smooth(35.2,36.2,t)*(1-smooth(36.27,37.12,t));
    const second=smooth(36.65,37.1,t)*(1-smooth(37.11,37.87,t));
    const glass=distance-.316-.057*crossing;
    focus=mix(focus,glass,smooth(30.8,35.7,t));
    focus=mix(focus,Math.max(.83,z-4.78),needle*.79);
    focus=mix(focus,Math.max(.76,z-4.13),second*.78);
    iris+=.31*smooth(31,35.7,t)+.32*smooth(35.8,37,t)+.54*macro;
  }
  return {x,y,z,tx,ty,tz,fov,focus:Math.max(.035,focus),iris,
    macro:approach?macro:0,crossing:approach?crossing:0};
}

export function setCamera(camera,lens,aspect) {
  camera.aspect=aspect;
  camera.fov=lens.fov;
  camera.position.set(lens.x,lens.y,lens.z);
  camera.lookAt(lens.tx,lens.ty,lens.tz);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}
