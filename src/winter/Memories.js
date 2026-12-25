import { cues } from './score.js';
import { albumPlan } from './settingsModel.js';
import { collage, albumFrame, photoRegions } from './albumLayout.js';

// All times come from the music clock. Nothing is advanced by frame count.
const TAU = Math.PI * 2;
const clamp = v => Math.max(0, Math.min(1, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, value) => {
  const t = clamp((value - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function noise(seed) {
  const n = Math.sin(seed * 76.45 + 7.8) * 3432.937;
  return n - Math.floor(n);
}

function canvas(width, height) {
  const result = document.createElement('canvas');
  result.width = Math.max(1, Math.round(width));
  result.height = Math.max(1, Math.round(height));
  return result;
}

async function loadImage(url) {
  if (!url) return null;
  const image = new Image();
  image.decoding = 'async';
  return new Promise(resolve => {
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

async function photo(url, index, custom = false) {
  const provided = await loadImage(url);
  if (provided) return provided;
  if (custom) return null;
  const filename = String(index).padStart(2, '0');
  const sample = await loadImage((import.meta.env?.BASE_URL || './') + 'memories/' + filename + '.webp');
  if (sample) return sample;
  // Usable even if preview images were omitted from a deployment.
  const fallback = canvas(660, 510);
  const ctx = fallback.getContext('2d');
  const sky = ctx.createRadialGradient(330, 290, 0, 330, 290, 390);
  sky.addColorStop(0, '#ffd4c1');
  sky.addColorStop(0.45, '#be5a84');
  sky.addColorStop(1, '#1d1037');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 660, 510);
  ctx.fillStyle = '#fff5da';
  for (let i = 0; i < 250; i++) {
    ctx.fillRect(660 * noise(i + index), 510 * noise(311 + i), 1.7, 1.7);
  }
  return fallback;
}

function sprite(tone, spike = false) {
  const stamp = canvas(80, 80);
  const ctx = stamp.getContext('2d');
  const shine = ctx.createRadialGradient(40, 40, 0, 40, 40, 40);
  shine.addColorStop(0, '#fffbec');
  shine.addColorStop(0.07, tone);
  shine.addColorStop(0.24, tone + '6b');
  shine.addColorStop(1, tone + '00');
  ctx.fillStyle = shine;
  ctx.fillRect(0, 0, 80, 80);
  if (spike) {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const theta = i * TAU / 8;
      const length = i % 2 ? 2.2 : 39;
      ctx.lineTo(40 + Math.cos(theta) * length * 0.7, 40 + Math.sin(theta) * length);
    }
    ctx.fillStyle = '#fffaee';
    ctx.fill();
  }
  return stamp;
}

function stamp(ctx, sprite, x, y, radius) {
  ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
}

function cover(ctx, image, x, y, w, h) {
  const scale = Math.max(w / image.width, h / image.height);
  const sw = w / scale, sh = h / scale;
  ctx.drawImage(image, (image.width - sw) / 2, (image.height - sh) / 2, sw, sh, x, y, w, h);
}

function place(ctx, image, tile, alpha = 1) {
  ctx.save();
  ctx.beginPath();
  for (const [x, y] of tile.points) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.clip();
  ctx.globalAlpha *= alpha;
  cover(ctx, image, tile.x, tile.y, tile.w, tile.h);
  ctx.strokeStyle = 'rgba(255,227,211,.94)';
  ctx.lineWidth = Math.max(1.3, Math.min(ctx.canvas.width, ctx.canvas.height) * 0.0036);
  ctx.stroke();
  ctx.restore();
}

// The threshold field is small on purpose: it gives the revealing stardust
// a soft edge while keeping all full-resolution photographs on the GPU.
function maskField(gather) {
  const mask = canvas(242, 178);
  const ctx = mask.getContext('2d');
  const pixels = ctx.createImageData(mask.width, mask.height);
  const order = new Float32Array(mask.width * mask.height);
  for (let i = 0; i < order.length; i++) {
    const x = (i % mask.width) / (mask.width - 1) * 2 - 1;
    const y = Math.floor(i / mask.width) / (mask.height - 1) * 2 - 1;
    const mist = 0.028 * Math.sin(23 * x + 37 * y) + 0.019 * Math.cos(51 * x + y * 17)
      + 0.029 * Math.sin(17 * y - 8 * x) + 0.095 * (noise(i) - 0.5);
    order[i] = gather
      ? 0.72 * Math.hypot(x, y) + mist * 1.65
      : Math.pow(x ** 4 + y ** 4, 0.25) * 0.98 + mist;
  }
  let last = -1;
  return threshold => {
    if (threshold !== last) {
      for (let i = 0; i < order.length; i++) {
        pixels.data[4 * i + 3] = 255 * smooth(-0.12, 0.105, threshold - order[i]);
      }
      ctx.putImageData(pixels, 0, 0);
      last = threshold;
    }
    return mask;
  };
}

function createPainter(portrait, photos, dust, captions = [], portraitCaption = '') {
  const plan=albumPlan(photos.length);
  const lights = [sprite('#ffb183'), sprite('#ff719a'), sprite('#f7b9da'), sprite('#ffd289', true)];
  const appear = maskField(false);
  const disappear = maskField(true);
  const picture = canvas(1, 1), grid = canvas(1, 1);
  const pictureCtx = picture.getContext('2d');
  const gridCtx = grid.getContext('2d');
  let w, h, unit, layout, placed, barrier, stored;
  function resize(width, height) {
    if (width === w && height === h) return;
    w = width;
    h = height;
    unit = Math.min(w, h);
    layout = collage(w, h, photos.length);
    grid.width = w;
    grid.height = h;
    placed = 0;
    barrier = -1;
    stored = null;
  }

  const stars = Array.from({ length: 630 }, (_, i) => ({
    x: noise(i * 1.9), y: noise(i + 2045), phase: TAU * noise(i + 537),
    speed: 0.013 + 0.017 * noise(i + 194), r: 0.002 + 0.01 * noise(390 + i) ** 4,
  }));
  function cosmos(ctx, time, pulse, alpha) {
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.fillStyle = '#140b26';
    ctx.fillRect(0, 0, w, h);
    if (dust) {
      const scale = 1.14 + 0.05 * Math.cos(time * 0.085);
      cover(ctx, dust, w * (0.5 - scale / 2 + 0.03 * Math.sin(time * 0.11)), h * (0.5 - scale / 2), w * scale, h * scale);
    }
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < stars.length; i++) {
      const { x, y, phase, speed, r } = stars[i];
      const xx = w * (x + 0.024 * Math.sin(phase + time * 0.22));
      const yy = h * (1 - (y + speed * time) % 1);
      const blink = 0.66 + 0.34 * Math.sin(phase + time * 2.5);
      stamp(ctx, lights[i % 19 ? i % 3 : 3], xx, yy, Math.max(1, unit * r * (blink + 0.21 * pulse)));
    }
    ctx.restore();
  }

  // Shape assembly and glints both follow a superellipse. Each shard arrives
  // from beyond the frame, settles near its own pixel and turns into the print.
  const shards = Array.from({ length: 1650 }, (_, i) => {
    const angle = i * 2.39996323;
    const x = Math.cos(angle), y = Math.sin(angle);
    const norm = Math.pow(x ** 4 + y ** 4, -0.25);
    return {
      x: x * norm, y: y * norm, angle, phase: noise(i + 81),
      radius: Math.sqrt(noise(i)) * 0.91, size: 0.001 + noise(i + 733) ** 3 * 0.009,
    };
  });

  function centerpiece(ctx, image, time, revealed, pulse, zoom, alpha, area = {x:0,y:0,w,h}) {
    if (!alpha || !image) return;
    const aw=area.w, ah=area.h, localUnit=Math.min(aw,ah);
    const aspect = Math.max(0.48, Math.min(2.15, image.width / image.height));
    const base = Math.min(aw * (aw > ah ? 0.8 : 1.01), ah * 0.96 * aspect);
    const pw = Math.round(base), ph = Math.round(base / aspect);
    const limit = mix(-0.1, 0.916, revealed);
    if (stored !== image || barrier !== limit) {
      if (picture.width !== pw || picture.height !== ph) {
        picture.width = pw;
        picture.height = ph;
      }
      pictureCtx.clearRect(0, 0, pw, ph);
      cover(pictureCtx, image, 0, 0, pw, ph);
      pictureCtx.globalCompositeOperation = 'destination-in';
      pictureCtx.drawImage(appear(limit), 0, 0, pw, ph);
      pictureCtx.globalCompositeOperation = 'source-over';
      stored = image;
      barrier = limit;
    }
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(area.x + aw / 2, area.y + ah * (0.501 + 0.008 * Math.sin(time * 0.47)));
    ctx.rotate(0.009 * Math.sin(time * 0.33));
    ctx.scale(zoom, zoom);
    ctx.drawImage(picture, -pw * 0.5, -ph * 0.5);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < shards.length; i++) {
      const { x, y, angle, radius, size, phase } = shards[i];
      const blink = 0.67 + 0.33 * Math.sin(angle + time * 2);
      const ahead = radius - limit;
      const drift = 0.03 * Math.sin(time * 0.44 + angle) + 0.09 * phase;
      let px, py, strength;
      if (i % 3 === 0) {
        px = x * pw * 0.5 * (limit + drift);
        py = y * ph * 0.5 * (limit + drift);
        strength = smooth(-0.06, 0.16, limit) * (1.4 + pulse * 0.46);
      } else if (ahead > -0.12 && ahead < 0.45) {
        const travel = smooth(0, 0.47, ahead);
        px = x * pw * 0.5 * radius + aw * travel * Math.cos(angle + travel);
        py = y * ph * 0.5 * radius + ah * travel * Math.sin(angle + travel);
        strength = (1 - travel) * smooth(-0.12, -0.02, ahead) * 1.8;
      } else continue;
      const r = localUnit * size * strength * blink;
      if (r > 0.52) stamp(ctx, lights[i % 21 ? i % 3 : 3], px, py, r);
    }
    ctx.restore();
  }

  function fillGrid(count) {
    if (count < placed) {
      gridCtx.clearRect(0, 0, w, h);
      placed = 0;
    }
    for (; placed < count; placed++) place(gridCtx, photos[placed], layout[placed]);
  }

  const sparks = Array.from({ length: 4700 }, (_, i) => {
    const x = noise(i + 653.75) - 0.5, y = noise(i + 173) - 0.5;
    const sine = Math.sin(TAU * noise(i + 147));
    return {
      x, y, side: x + 0.15 * sine > 0 ? 1 : -1, phase: noise(i * 7),
      delay: 0.08 + 0.41 * (1 - 1.41 * Math.hypot(x, y)) + 0.09 * sine,
      speed: 0.35 + noise(i) * 0.11, drift: 0.11 + 0.28 * noise(i * 1.4),
    };
  });

  function gatherLights(ctx, time, pulse, t) {
    if (t < 0.6) {
      // Use the scratch canvas, keeping the completed mosaic intact for replay.
      if (picture.width !== w || picture.height !== h) {
        picture.width = w;
        picture.height = h;
      }
      stored = null;
      pictureCtx.clearRect(0, 0, w, h);
      pictureCtx.drawImage(grid, 0, 0);
      pictureCtx.globalCompositeOperation = 'destination-in';
      pictureCtx.drawImage(disappear(mix(1.38, -0.26, t / 0.6)), 0, 0, w, h);
      pictureCtx.globalCompositeOperation = 'source-over';
      ctx.drawImage(picture, 0, 0);
    }
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (t < 1) {
      const count = unit < 700 ? 2550 : sparks.length;
      for (let i = 0; i < count; i++) {
        const { x, y, side, delay, speed, drift, phase } = sparks[i];
        const age = (t - delay) / speed;
        if (age < -0.18 || age > 1) continue;
        const spin = smooth(0, 1, age);
        const scatter = Math.sin(spin * Math.PI) * drift;
        const theta = 2.9 * (spin + phase * 0.4) * side + Math.atan2(y, x);
        const px = (0.5 + mix(x, 0.08 * side, spin)) * w + Math.cos(theta) * scatter * unit;
        const py = (0.5 + y * (1 - spin)) * h + Math.sin(theta) * scatter * unit;
        const scale = smooth(-0.18, 0.08, age) * (1 - smooth(0.6, 1, age));
        const size = unit * (0.002 + 0.01 * phase ** 3) * scale;
        if (size > 0.6) stamp(ctx, lights[i % 21 ? i % 3 : 3], px, py, size);
      }
    }
    const strength = smooth(0.44, 0.91, t);
    for (const x of [0.42, 0.58]) {
      if (strength === 0) break;
      const radius = unit * 0.057 * strength * (1 + 0.11 * pulse + 0.04 * Math.sin(time * 3));
      stamp(ctx, lights[1], w * x, h * 0.5, radius * 1.64);
      stamp(ctx, lights[3], w * x, h * 0.5, radius);
      stamp(ctx, lights[0], w * x, h * 0.5, radius * 0.42);
    }
    ctx.restore();
  }

  const captionCache=new Map();
  function caption(ctx,text,area,alpha) {
    if(!text || alpha<=.001)return;
    ctx.save();
    const maxWidth=area.w*.86,maxHeight=area.h*.42;
    const preferred=Math.max(13,Math.min(area.w*.034,area.h*.035,unit*.029));
    const key=[text,maxWidth,maxHeight,preferred].join('|');
    let typeset=captionCache.get(key);
    if(!typeset){
      // Preserve every character. Long captions use more lines and a smaller
      // size within their own photograph's region, never an omitted tail.
      const wrap=font=>{
        ctx.font=font+'px Snow,"Songti SC",SimSun,serif';
        const lines=[];
        const paragraphs=String(text).trim().split(/\r?\n/);
        for(const [index,paragraph] of paragraphs.entries()){
          if(!paragraph&&index>0&&!paragraphs[index-1])continue;
          let line='';
          for(const char of Array.from(paragraph)){
            if(ctx.measureText(line+char).width>maxWidth&&line){lines.push(line);line=''}
            line+=char;
          }
          lines.push(line);
        }
        return lines;
      };
      let font=preferred,lines=wrap(font);
      if(lines.length*font*1.6>maxHeight){
        let low=.1,high=preferred;
        for(let i=0;i<13;i++){
          const mid=(low+high)/2,wrapped=wrap(mid);
          if(wrapped.length*mid*1.6<=maxHeight)low=mid;else high=mid;
        }
        font=low;lines=wrap(font);
      }
      typeset={font,lines};
      if(captionCache.size>60)captionCache.clear();
      captionCache.set(key,typeset);
    }
    const {font,lines}=typeset;
    ctx.font=font+'px Snow,"Songti SC",SimSun,serif';
    ctx.textAlign='center';ctx.textBaseline='middle';
    const spacing=font*1.6;
    const bottom=area.y+area.h*.922;
    const top=bottom-spacing*(lines.length-1);
    const shade=ctx.createLinearGradient(0,top-font*1.2,0,bottom+font*1.5);
    shade.addColorStop(0,'#090b2000');shade.addColorStop(.4,'#090b20c2');shade.addColorStop(1,'#090b2000');
    ctx.globalAlpha*=alpha;ctx.fillStyle=shade;
    ctx.fillRect(area.x,top-font*1.2,area.w,spacing*lines.length+font*1.5);
    ctx.fillStyle='#fff0e2';ctx.shadowColor='#080a20';ctx.shadowBlur=6;
    lines.forEach((line,i)=>ctx.fillText(line,area.x+area.w*.5,top+i*spacing,maxWidth));
    ctx.restore();
  }

  return (ctx, width, height, { t = 0, time = 0, pulse = 0, single = 0, montage = 0, gather = 0 }) => {
    if (!width || !height) return;
    resize(width, height);
    if (gather > 0) {
      fillGrid(photos.length);
      cosmos(ctx, time, pulse, 1 - smooth(0.32, 0.94, gather));
      gatherLights(ctx, time, pulse, gather);
      return;
    }
    if (t<cues.album && montage<=0) {
      cosmos(ctx, time, pulse, 1);
      const travel = smooth(0.79, 1, single);
      centerpiece(ctx, portrait, time, smooth(0, 0.31, single), pulse,
        0.85 + single * 0.21 + 1.8 * travel, 1 - travel);
      caption(ctx,portraitCaption,{x:0,y:0,w,h},smooth(.18,.33,single)*(1-travel));
      return;
    }
    if(!photos.length){cosmos(ctx,time,pulse,1);return}
    const frame=albumFrame(plan,t);
    const {indices,fraction,enter,leave,done}=frame;
    const first=done?photos.length:indices[0];
    fillGrid(first);
    const focus=done?0:Math.min(enter,1-leave);
    if(!done)cosmos(ctx,time,pulse,1);
    ctx.save();ctx.globalAlpha*=1-focus*.7;ctx.drawImage(grid,0,0);ctx.restore();
    if(done)return;
    const areas=photoRegions(w,h,indices.length);
    indices.forEach((index,member)=>{
      const tile=layout[index],area=areas[member];
      const tx=tile.x+tile.w/2-(area.x+area.w/2);
      const ty=tile.y+tile.h/2-(area.y+area.h/2);
      const close=plan.mode==='intimate',large=plan.mode==='large';
      const liveZoom=close?.91+.19*fraction:large?.91+.12*fraction:.895+.14*fraction;
      const zoom=mix(liveZoom,Math.max(tile.w/area.w,tile.h/area.h)*1.5,leave);
      ctx.save();
      // Paired photographs each retain their own space until they settle
      // into their unique collage tile. Their captions share that space.
      if(indices.length===2&&leave<.01){
        ctx.beginPath();ctx.rect(area.x,area.y,area.w,area.h);ctx.clip();
      }
      ctx.translate(tx*leave,ty*leave);
      if(close || large){
        const drift=(close?.019:.01)*(1-leave)*Math.sin(fraction*Math.PI*2);
        ctx.translate(area.w*drift,area.h*drift*.48);
      }
      centerpiece(ctx,photos[index],time,enter,pulse,zoom,1-smooth(.6,1,leave),area);
      ctx.restore();
      if(leave>.22)place(ctx,photos[index],tile,smooth(.22,1,leave));
      caption(ctx,captions[index],area,enter*(1-smooth(0,.64,leave)));
    });
  };
}

export async function loadMemories({ portrait = '', photos = [], treePhotos, portraitCaption = '', customPhotos = false } = {}) {
  const warnings=[];
  const record=entry=>typeof entry==='string'?{src:entry,caption:''}:entry||{src:'',caption:''};
  const defaults=!customPhotos&&(!Array.isArray(photos)||!photos.length);
  const urls=defaults?Array(12).fill(''):Array.isArray(photos)?photos.slice(0,24):[];
  const load=async(entry,index,role)=>{
    const item=record(entry),image=await photo(item.src,index,customPhotos);
    if(!image){if(item.src)warnings.push('有一张'+role+'照片未能载入，请在设置中替换。');return null}
    return {image,caption:typeof item.caption==='string'?item.caption:'',id:item.id};
  };
  const [main,loaded,dust]=await Promise.all([
    load(portrait,0,'水晶球'),
    Promise.all(urls.map((entry,i)=>load(entry,i%12+1,'相册'))),
    loadImage((import.meta.env?.BASE_URL||'./')+'memories/dust.webp'),
  ]);
  const successful=loaded.filter(Boolean),images=successful.map(p=>p.image);
  let treeImages;
  if(Array.isArray(treePhotos)){
    treeImages=(await Promise.all(treePhotos.slice(0,6).map((entry,i)=>load(entry,i+1,'挂件')))).filter(Boolean).map(p=>p.image);
  }else treeImages=images.slice(0,6);
  const coverPhoto=main?.image||null;
  const coverCaption=portraitCaption||main?.caption||'';
  return {portrait:coverPhoto,photos:images,treePhotos:treeImages,
    captions:successful.map(p=>p.caption),portraitCaption:coverCaption,warnings,
    mode:albumPlan(images.length).mode,
    draw:createPainter(coverPhoto,images,dust,successful.map(p=>p.caption),coverCaption)};
}
