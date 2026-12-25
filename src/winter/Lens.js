import * as THREE from 'three';
import { cues, smooth } from './score.js';

// Scene shaders paint in display-space values. The intermediate pass stores
// these unchanged and reads camera-space distances from a separate depth buffer.
export function createLens(renderer,mobile) {
  const depth=new THREE.DepthTexture(1,1,THREE.UnsignedIntType);
  const frame=new THREE.WebGLRenderTarget(1,1,{depthTexture:depth,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter});
  const projection=new THREE.Matrix4(), previous=new THREE.Matrix4();
  const uniforms={
    picture:{value:frame.texture}, depth:{value:depth},
    resolution:{value:new THREE.Vector2()}, nearFar:{value:new THREE.Vector2()},
    focus:{value:1}, iris:{value:0}, macro:{value:0}, entry:{value:0},
    exposure:{value:0}, previousClip:{value:new THREE.Matrix4()},
    toneGain:{value:new THREE.Vector3(1,1,1)},
  };
  const shader=new THREE.ShaderMaterial({
    uniforms,depthTest:false,depthWrite:false,
    vertexShader:`
      varying vec2 tex;
      void main(){tex=uv;gl_Position=vec4(position.xy,0.,1.);}
    `,
    fragmentShader:`
      uniform sampler2D picture,depth;
      uniform vec2 resolution, nearFar;
      uniform float focus,iris,macro,entry,exposure;
      uniform vec3 toneGain;
      uniform mat4 previousClip;
      varying vec2 tex;
      const int samples=${mobile?19:34};
      float distanceAt(float d){
        return nearFar.x*nearFar.y/(nearFar.y-(nearFar.y-nearFar.x)*d);
      }
      float radius(float z){
        float defocus=abs(1.-focus/max(.001,z));
        // Retain a small depth of field through the curved pane itself.
        float coc=max(0.,defocus-.028-.064*macro);
        return min(1.,coc*iris*1.65);
      }
      void main(){
        float depthAtCenter=texture2D(depth,tex).x;
        float z=distanceAt(depthAtCenter);
        float blur=radius(z);
        vec3 src=textureLod(picture,tex,0.).rgb;
        vec2 uv=tex;
        vec4 clip=vec4(vec3(uv,depthAtCenter)*2.-1.,1.);
        vec4 old=previousClip*clip;
        vec2 flow=clamp(((old.xy/old.w-clip.xy)*.5)*exposure,vec2(-.012),vec2(.012));
        float radial=length((uv-.5)*resolution/resolution.y);
        // During the final crossing focus shifts to the image behind the glass.
        blur=mix(blur,.44*smoothstep(.18,.59,radial),smoothstep(.2,.8,entry));
        float aperture=resolution.y*(.014+.012*macro);
        vec2 stepSize=blur*aperture/resolution;
        vec3 sum=src;
        float weight=1.;
        if(blur*aperture>.55 || dot(flow,flow)>.000001){
          float lod=max(0.,log2(max(1.,blur*aperture*.212)));
          vec2 dir=vec2(1.,0.);
          mat2 turn=mat2(-.73737,.67549,-.67549,-.73737);
          for(int i=0;i<samples;i++){
            float n=(float(i)+.5)/float(samples);
            dir=turn*dir;
            vec2 tap=uv+sqrt(n)*stepSize*dir+flow*(n-.5);
            float d=distanceAt(texture2D(depth,tap).x);
            vec3 c=textureLod(picture,tap,lod).rgb;
            // Reject a nearer in-focus surface when gathering a distant blur.
            float keep=d<z*.93?smoothstep(.02,.45,radius(d)):.99;
            float light=smoothstep(.73,1.,max(c.r,c.b))*smoothstep(.52,.94,c.g);
            float k=mix(.052,1.,keep)*(1.+2.5*light*blur);
            sum+=c*k*(1.+.19*light*blur);
            weight+=k;
          }
        }
        vec3 col=sum/weight;
        col*=1.-smoothstep(.31,1.15,radial)*(.035+.108*macro);
        col*=toneGain;
        gl_FragColor=vec4(col,1.);
      }`
  });
  const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),shader);
  quad.frustumCulled=false;
  const screen=new THREE.Scene(),flat=new THREE.OrthographicCamera(-1,1,1,-1,0,2);
  screen.add(quad);
  let last=-1,graded=false;
  function render(scene,camera,w,h,lens,t,calm) {
    projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    const dt=t-last;
    const active=(t>=cues.orbit && t<cues.glass+.3) || (t>=cues.end && lens.macro>0);
    if(active || graded){
      frame.setSize(w,h);
      uniforms.resolution.value.set(w,h);
      uniforms.nearFar.value.set(camera.near,camera.far);
      uniforms.focus.value=lens.focus;
      uniforms.iris.value=active?lens.iris:0;
      uniforms.macro.value=active?lens.macro:0;
      uniforms.entry.value=active?lens.crossing:0;
      uniforms.exposure.value=active&&dt>0&&dt<.21&&!calm ? Math.min(.65,.009/dt)*smooth(31,35,t) : 0;
      uniforms.previousClip.value.copy(previous).multiply(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
      renderer.setRenderTarget(frame);
      renderer.render(scene,camera);
      renderer.setRenderTarget(null);
      renderer.render(screen,flat);
    } else renderer.render(scene,camera);
    previous.copy(projection);
    last=t;
  }
  return {render,
    setTone(gain){uniforms.toneGain.value.set(...gain);graded=gain.some(value=>value!==1)},
    dispose(){frame.dispose();quad.geometry.dispose();shader.dispose()},
  };
}
