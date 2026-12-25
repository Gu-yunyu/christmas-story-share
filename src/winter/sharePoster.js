import QRCode from 'qrcode';

const WIDTH = 1080;
const HEIGHT = 1920;
const SAFE_TEXT = Object.freeze({
  title: { fallback: 'To Someone Special', max: 70 },
  greeting: { fallback: 'Merry Christmas', max: 100 },
  invitation: { fallback: '有一场雪，想和你看。', max: 90 },
  signer: { fallback: '稷', max: 30 },
});

function cleanText(value, policy) {
  if (typeof value !== 'string') return policy.fallback;
  const clean = Array.from(value, character => {
    const code = character.codePointAt(0);
    return code === 10 || code === 13 || code === 9 ? ' ' : code < 32 || code === 127 ? '' : character;
  }).join('').replace(/ +/gu, ' ').trim();
  return Array.from(clean).slice(0, policy.max).join('') || policy.fallback;
}

function localAddress(hostname) {
  const host = hostname.replaceAll('[', '').replaceAll(']', '').toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return true;
  if (host.includes(':') || host === '0.0.0.0') return true;
  const octets = host.split('.').map(Number);
  if (octets.length !== 4 || octets.some(value => !Number.isInteger(value) || value < 0 || value > 255)) return false;
  const [a, b] = octets;
  return a === 0 || a === 10 || a === 127 ||
    (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168);
}

export function safeShareUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || url.username || url.password || localAddress(url.hostname)) return '';
    return url.href;
  } catch {
    return '';
  }
}

function roundRect(ctx, x, y, width, height, radius) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function drawCover(ctx, source, x, y, width, height) {
  const sw = Number(source?.naturalWidth || source?.videoWidth || source?.width);
  const sh = Number(source?.naturalHeight || source?.videoHeight || source?.height);
  if (!source || !(sw > 0 && sh > 0)) return false;
  const scale = Math.max(width / sw, height / sh);
  const drawWidth = sw * scale;
  const drawHeight = sh * scale;
  ctx.drawImage(source, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2,
    drawWidth, drawHeight);
  return true;
}

function star(ctx, x, y, outer, inner, colour) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = colour;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + i * Math.PI / 5;
    const radius = i % 2 ? inner : outer;
    const px = Math.cos(angle) * radius;
    const py = Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function textLines(ctx, text, maxWidth, limit = 2) {
  const lines = [];
  let line = '';
  for (const character of text) {
    if (line && ctx.measureText(line + character).width > maxWidth) {
      lines.push(line);
      line = character;
      if (lines.length >= limit) return lines;
    } else line += character;
  }
  if (line) lines.push(line);
  return lines.slice(0, limit);
}

function drawLines(ctx, text, x, y, width, lineHeight, limit = 2) {
  const lines = textLines(ctx, text, width, limit);
  lines.forEach((line, index) => ctx.fillText(line, x, y + index * lineHeight, width));
  return lines.length;
}

async function readyFonts(fonts) {
  if (!fonts?.ready) return;
  await Promise.race([
    fonts.ready,
    new Promise(resolve => setTimeout(resolve, 1600)),
  ]).catch(() => {});
}

/**
 * Render only invitation-safe fields. Secret phrases, letters, wishes and
 * dialogue are deliberately absent from this input contract.
 *
 * @returns {Promise<{canvas: HTMLCanvasElement, status: string, hasQr: boolean, shareUrl: string}>}
 */
export async function renderInvitationPoster({
  title, greeting, invitation, signer, shareUrl, coverCanvas, coverImage,
  canvasFactory = () => document.createElement('canvas'),
  qrCode = QRCode, fonts = globalThis.document?.fonts,
} = {}) {
  await readyFonts(fonts);
  const copy = Object.fromEntries(Object.entries(SAFE_TEXT)
    .map(([key, policy]) => [key, cleanText(({ title, greeting, invitation, signer })[key], policy)]));
  const url = safeShareUrl(shareUrl);
  const canvas = canvasFactory('poster');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d', { colorSpace: 'srgb' }) || canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建邀请海报画布。');

  const bg = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
  bg.addColorStop(0, '#07112a');
  bg.addColorStop(.48, '#11122f');
  bg.addColorStop(1, '#20152d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const light = ctx.createRadialGradient(WIDTH * .51, 910, 60, WIDTH * .51, 910, 790);
  light.addColorStop(0, 'rgba(209, 137, 189, .24)');
  light.addColorStop(.47, 'rgba(255, 207, 159, .11)');
  light.addColorStop(1, 'rgba(7, 17, 42, 0)');
  ctx.fillStyle = light;
  ctx.fillRect(0, 120, WIDTH, 1490);

  for (let i = 0; i < 112; i++) {
    const x = (Math.sin(i * 91.37 + 1) * 43758.5453 % 1 + 1) % 1 * WIDTH;
    const y = (Math.sin(i * 37.19 + 4) * 29183.123 % 1 + 1) % 1 * HEIGHT;
    ctx.globalAlpha = .23 + (i % 4) * .095;
    ctx.fillStyle = i % 5 === 0 ? '#ffdfae' : '#f8e8ff';
    ctx.beginPath();
    ctx.arc(x, y, 1.1 + (i % 3) * .55, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  ctx.strokeStyle = 'rgba(255, 221, 166, .55)';
  ctx.lineWidth = 2;
  roundRect(ctx, 36, 36, WIDTH - 72, HEIGHT - 72, 34);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(234, 194, 217, .24)';
  ctx.lineWidth = 1;
  roundRect(ctx, 48, 48, WIDTH - 96, HEIGHT - 96, 27);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  star(ctx, WIDTH / 2, 142, 24, 10, '#ffe4ae');
  ctx.fillStyle = '#fff7e9';
  ctx.shadowColor = 'rgba(255, 183, 159, .75)';
  ctx.shadowBlur = 22;
  ctx.font = 'italic 72px Letter, Georgia, serif';
  drawLines(ctx, copy.title, WIDTH / 2, 228, 930, 88, 2);
  ctx.shadowBlur = 0;

  const card = { x: 96, y: 320, width: 888, height: 900 };
  ctx.save();
  roundRect(ctx, card.x, card.y, card.width, card.height, 34);
  ctx.clip();
  ctx.fillStyle = '#0a1024';
  ctx.fillRect(card.x, card.y, card.width, card.height);
  const cover = coverCanvas || coverImage;
  if (!drawCover(ctx, cover, card.x, card.y, card.width, card.height)) {
    const scene = ctx.createLinearGradient(card.x, card.y, card.x + card.width, card.y + card.height);
    scene.addColorStop(0, '#12274a');
    scene.addColorStop(.53, '#26233c');
    scene.addColorStop(1, '#07112a');
    ctx.fillStyle = scene;
    ctx.fillRect(card.x, card.y, card.width, card.height);
    ctx.globalAlpha = .72;
    for (let i = 0; i < 16; i++) {
      const py = card.y + 150 + i * 43;
      ctx.strokeStyle = i % 2 ? '#d79da7' : '#a6c7e9';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(card.x + 70, py + 220);
      ctx.lineTo(card.x + 160 + i * 18, py);
      ctx.lineTo(card.x + 260 + i * 11, py + 210);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 6; i++) {
      const px = WIDTH / 2 + Math.cos(i * Math.PI / 3) * 190;
      star(ctx, px, card.y + 170 + i % 2 * 94, 5 + i % 3, 2, '#ffe7b6');
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255, 235, 214, .86)';
    ctx.font = '22px Snow, Georgia, serif';
    ctx.fillText('✦   PINK GOLD SNOW   ✦', WIDTH / 2, card.y + card.height - 42);
  }
  const top = ctx.createLinearGradient(0, card.y, 0, card.y + 250);
  top.addColorStop(0, 'rgba(4, 10, 27, .69)');
  top.addColorStop(1, 'rgba(4, 10, 27, 0)');
  ctx.fillStyle = top;
  ctx.fillRect(card.x, card.y, card.width, 250);
  const bottom = ctx.createLinearGradient(0, card.y + card.height - 190, 0, card.y + card.height);
  bottom.addColorStop(0, 'rgba(4, 10, 27, 0)');
  bottom.addColorStop(1, 'rgba(4, 10, 27, .78)');
  ctx.fillStyle = bottom;
  ctx.fillRect(card.x, card.y + card.height - 190, card.width, 190);
  ctx.restore();
  ctx.strokeStyle = 'rgba(255, 228, 191, .56)';
  ctx.lineWidth = 2;
  roundRect(ctx, card.x, card.y, card.width, card.height, 34);
  ctx.stroke();

  ctx.fillStyle = '#fff5e4';
  ctx.shadowColor = 'rgba(255, 165, 171, .62)';
  ctx.shadowBlur = 17;
  ctx.font = 'italic 53px Letter, Georgia, serif';
  drawLines(ctx, copy.greeting, WIDTH / 2, 1290, 910, 68, 2);
  ctx.shadowBlur = 0;
  ctx.font = '29px Snow, Georgia, serif';
  ctx.fillStyle = 'rgba(255, 237, 222, .94)';
  drawLines(ctx, copy.invitation, WIDTH / 2, 1405, 870, 43, 2);

  let hasQr = false;
  if (url) {
    const qrCanvas = canvasFactory('qr');
    await qrCode.toCanvas(qrCanvas, url, {
      width: 236, margin: 3, errorCorrectionLevel: 'Q',
      color: { dark: '#09152b', light: '#fffefa' },
    });
    ctx.fillStyle = '#fffefa';
    roundRect(ctx, 396, 1504, 288, 288, 26);
    ctx.fill();
    ctx.drawImage(qrCanvas, 418, 1526, 244, 244);
    hasQr = true;
  } else {
    ctx.fillStyle = 'rgba(255, 224, 175, .1)';
    roundRect(ctx, 270, 1522, 540, 120, 60);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 221, 166, .42)';
    roundRect(ctx, 270, 1522, 540, 120, 60);
    ctx.stroke();
    ctx.fillStyle = '#f6dfbd';
    ctx.font = '24px Snow, Georgia, serif';
    ctx.fillText('本地邀请预览 · 尚未发布', WIDTH / 2, 1582);
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255, 239, 224, .82)';
  ctx.font = '24px Snow, Georgia, serif';
  ctx.fillText(hasQr ? '扫码开启这场雪' : '开启这场雪', WIDTH / 2, hasQr ? 1820 : 1720);
  ctx.fillStyle = '#ffddb1';
  ctx.font = 'italic 31px Letter, Georgia, serif';
  ctx.fillText('From ' + copy.signer, WIDTH / 2, 1850);
  ctx.fillStyle = 'rgba(255, 238, 221, .42)';
  ctx.font = '17px Snow, Georgia, serif';
  ctx.fillText(hasQr ? '每次回望，都有星光作伴' : '一份留在本机的预览', WIDTH / 2, 1890);
  const blob = await posterToBlob(canvas);
  return {
    canvas, blob, status: hasQr ? 'ready' : 'unpublished', hasQr, shareUrl: hasQr ? url : '',
  };
}

export function posterToBlob(canvas, type = 'image/png') {
  return new Promise((resolve, reject) => {
    if (!canvas?.toBlob) return reject(new Error('当前浏览器无法导出邀请海报。'));
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('邀请海报导出失败。')), type);
  });
}

export function canSharePoster(file, navigatorRef = globalThis.navigator) {
  if (!file || typeof navigatorRef?.share !== 'function') return false;
  try { return typeof navigatorRef.canShare !== 'function' || navigatorRef.canShare({ files: [file] }); }
  catch { return false; }
}

/**
 * Share if the creator explicitly requested it. An AbortError means the
 * viewer cancelled, so this does not unexpectedly download as a fallback.
 */
export async function saveInvitationPoster({
  canvas, blob: preparedBlob = null, share = false, mobile = false,
  fileName = '寄出这场雪.png',
  navigatorRef = globalThis.navigator, documentRef = globalThis.document,
  urlApi = globalThis.URL,
} = {}) {
  // A generated poster can carry its already-encoded PNG here. In that case
  // navigator.share is called before the first await, retaining user gesture.
  const blob = preparedBlob || await posterToBlob(canvas);
  const file = typeof File === 'function' ? new File([blob], fileName, { type: 'image/png' }) : null;
  if (share && canSharePoster(file, navigatorRef)) {
    try {
      const pendingShare = navigatorRef.share({ files: [file] });
      await pendingShare;
      return { outcome: 'shared', blob, file };
    } catch (error) {
      if (error?.name === 'AbortError') return { outcome: 'cancelled', blob };
    }
  }
  if (share && mobile) {
    return { outcome: 'long-press', blob, message: '请长按海报图片保存到相册。' };
  }
  if (!documentRef?.body || !urlApi?.createObjectURL) {
    return { outcome: 'long-press', blob, message: '请长按海报图片保存到相册。' };
  }
  const href = urlApi.createObjectURL(blob);
  try {
    const link = documentRef.createElement('a');
    link.href = href;
    link.download = fileName;
    documentRef.body.append(link);
    link.click();
    link.remove();
    return { outcome: 'downloaded', blob };
  } finally {
    urlApi.revokeObjectURL?.(href);
  }
}
