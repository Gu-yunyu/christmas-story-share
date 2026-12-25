// World-space lighting is shared by every part of the fir, including the
// crystal and loose sparks. A reflected view must see the same wavefront.
export const relightGLSL = `
  uniform float relight, cometPower;
  uniform vec3 silverStar, roseStar;

  // RGB is incident light, alpha is the fraction of normal illumination.
  vec4 returnLight(vec3 p) {
    if (relight >= 1.) return vec4(0., 0., 0., 1.);
    vec3 light=vec3(0.);
    if (cometPower > 0.) {
      vec3 a=p-silverStar, b=p-roseStar;
      vec2 intensity=exp2(-.425*vec2(dot(a,a),dot(b,b)));
      light=cometPower*(intensity.x*vec3(.67,.84,1.)+intensity.y*vec3(1.,.43,.29));
    }
    // A round wave wraps each tier from the trunk to the tips. Small lobes
    // let the warm edge roll over branches rather than wipe across a plane.
    float height=p.y-.089*dot(p.xz,p.xz)+.13*sin(2.5*p.x+1.8*p.z);
    float front=height-mix(8.49,-1.86,relight);
    float on=smoothstep(-.23,.46,front);
    float crest=exp2(-4.1*(front-.15)*(front-.15));
    crest*=smoothstep(0.,.047,relight)*(1.-smoothstep(.94,1.,relight));
    light+=vec3(1.,.58,.2)*crest;
    return vec4(light,on);
  }

  vec3 relitSurface(vec3 source, vec3 p) {
    vec4 light=returnLight(p);
    // Preserve moonlit blue silhouettes when the lamps are nearly off.
    vec3 night=min(source,vec3(1.))*vec3(.17,.24,.39)+vec3(.019,.028,.062);
    vec3 lit=mix(night,source,light.a);
    return lit+light.rgb*(.2+.74*min(source,vec3(1.)));
  }
`;
