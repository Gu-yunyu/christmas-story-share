// The crown of the hair and the centre of the hat sit below the highest
// curl / antler. Offsets below are measured from the centred, 0.78-high GLBs.
export const mounts = [
  {id:'doria', x:-.78, yaw:12, period:3.74, phase:.52, accent:[.22,.76,1],
    socket:[.0005,.3428,.0513]},
  {id:'lubu', x:.78, yaw:-12, period:4.26, phase:2.43, accent:[1,.40,.115],
    socket:[.0118,.3023,.0429]},
];

export const centreY=3.68, centreZ=1.96, hookY=4.46;
export function hookPosition({x,yaw,socket},diameter) {
  const a=yaw*Math.PI/180, [dx,,dz]=socket, k=diameter/.78;
  return [x+k*(dx*Math.cos(a)+dz*Math.sin(a)),hookY,
    centreZ+k*(dz*Math.cos(a)-dx*Math.sin(a))];
}

export function swingAngle({period,phase},t,calm) {
  return calm ? 0 : 2.7*Math.PI/180*Math.sin(t*2*Math.PI/period+phase);
}
