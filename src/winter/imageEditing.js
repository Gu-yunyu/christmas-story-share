const MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_FILE_BYTES = 40 * 1024 * 1024;
const EDGE = 2048;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function imageFrom(source) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('图片无法读取，请使用 JPG、PNG 或 WebP 文件。'));
    image.src = source;
  });
}

export async function imageDimensions(source) {
  const image = await imageFrom(source);
  return { width: image.naturalWidth || image.width, height: image.naturalHeight || image.height };
}

function jpeg(image, sx, sy, sw, sh, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('浏览器暂时无法处理图片，请刷新后重试。');
  ctx.fillStyle = '#101630';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', .88);
}

// Store a bounded local source so future crops do not repeatedly degrade
// the already-cropped photograph or keep a full camera-resolution image.
export async function readLocalPhoto(file) {
  if (!file || !MIME_TYPES.has(file.type)) {
    throw new Error('请选择 JPG、PNG 或 WebP 图片。');
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('这张图片超过 40 MB，请先缩小后再添加。');
  }
  const url = URL.createObjectURL(file);
  try {
    const image = await imageFrom(url);
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    if (!width || !height) throw new Error('图片没有可读取的尺寸，请更换图片。');
    const scale = Math.min(1, EDGE / Math.max(width, height));
    const original = jpeg(image, 0, 0, width, height, width * scale, height * scale);
    return { original, src: original, width: Math.round(width * scale), height: Math.round(height * scale) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

// x and y describe the position within the available crop travel, so the
// slider's endpoints can reach both image edges at every zoom level.
export async function renderCrop(source, crop = {}, maxEdge = EDGE) {
  const image = await imageFrom(source);
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  const aspect = Math.max(.001, Number(crop.aspect) || 4 / 3);
  const zoom = clamp(Number(crop.zoom) || 1, 1, 8);
  const x = clamp(Number.isFinite(Number(crop.x)) ? Number(crop.x) : .5, 0, 1);
  const y = clamp(Number.isFinite(Number(crop.y)) ? Number(crop.y) : .5, 0, 1);
  let sw = Math.min(width, height * aspect) / zoom;
  let sh = sw / aspect;
  const sx = (width - sw) * x;
  const sy = (height - sh) * y;
  const scale = Math.min(1, maxEdge / Math.max(sw, sh));
  return jpeg(image, sx, sy, sw, sh, sw * scale, sh * scale);
}
