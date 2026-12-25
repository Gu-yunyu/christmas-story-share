import { normalizeSettings, SETTINGS_VERSION } from './settingsModel.js';

export const FIXED_SHARE_SCHEMA = 'winter-fixed-share';
export const FIXED_SHARE_VERSION = 1;

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const fail = message => { throw new Error(message); };

function requireObject(value, label) {
  if (!object(value)) fail(label + '格式不正确。');
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) fail(label + '必须是普通数据对象。');
  return value;
}

function requireKeys(value, allowed, required, label) {
  requireObject(value, label);
  const allowedSet = new Set(allowed);
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string' || !allowedSet.has(key)) fail(label + '包含不支持的字段。');
  }
  for (const key of required) {
    if (!Object.hasOwn(value, key)) fail(label + '缺少 ' + key + ' 字段。');
  }
  return value;
}

function validateId(id) {
  if (typeof id !== 'string' || !/^R\d{3,}$/.test(id)) {
    fail('分享版本编号需要使用 R001 格式。');
  }
  return id;
}

function validateCreatedAt(createdAt) {
  if (typeof createdAt !== 'string') fail('快照日期格式不正确。');
  const date = new Date(createdAt);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== createdAt) {
    fail('快照日期必须是完整的 UTC ISO 日期。');
  }
  return createdAt;
}

function validateSourceSettings(settings) {
  requireKeys(settings,
    ['version', 'tone', 'copy', 'photos', 'voice', 'dialogues'],
    ['tone', 'copy', 'photos'], '分享设置');
  requireKeys(settings.copy,
    ['openingTitle', 'openingSubtitle', 'english', 'invitation', 'wish', 'signature', 'secret'],
    [], '祝福文字');
  if (!Array.isArray(settings.photos)) fail('照片列表格式不正确。');
  for (const photo of settings.photos) {
    requireKeys(photo,
      ['id', 'name', 'src', 'caption', 'crop', 'uses', 'original'],
      ['id', 'src'], '照片');
    if (photo.crop !== undefined) {
      requireKeys(photo.crop, ['x', 'y', 'zoom', 'aspect'], [], '照片裁剪');
    }
    if (photo.uses !== undefined) {
      requireKeys(photo.uses, ['portrait', 'tree', 'album'], [], '照片用途');
    }
  }
  if (settings.voice !== undefined) {
    requireKeys(settings.voice,
      ['enabled', 'gesturesEnabled', 'listenSeconds', 'cues', 'name', 'secret', 'letter'],
      [], '语音设置');
    if (settings.voice.cues !== undefined) {
      if (!Array.isArray(settings.voice.cues)) fail('语音暗号列表格式不正确。');
      for (const cue of settings.voice.cues) {
        requireKeys(cue, ['id', 'phrase', 'effect', 'enabled'], [], '语音暗号');
      }
    }
  }
  if (settings.dialogues !== undefined) {
    requireKeys(settings.dialogues, ['enabled', 'showPendantHint', 'rounds'], [], '人偶对话设置');
    if (settings.dialogues.rounds !== undefined) {
      if (!Array.isArray(settings.dialogues.rounds)) fail('对白列表格式不正确。');
      for (const round of settings.dialogues.rounds) {
        requireKeys(round, ['id', 'doria', 'lubu', 'lowerLiBu'], [], '对白轮次');
      }
    }
  }
}

function validateSnapshotSettings(settings) {
  requireKeys(settings,
    ['version', 'tone', 'copy', 'photos', 'voice', 'dialogues'],
    ['version', 'tone', 'copy', 'photos', 'voice', 'dialogues'], '分享设置');
  requireKeys(settings.copy,
    ['openingTitle', 'openingSubtitle', 'english', 'invitation', 'wish', 'signature', 'secret'],
    ['openingTitle', 'openingSubtitle', 'english', 'invitation', 'wish', 'signature', 'secret'], '祝福文字');
  if (!Array.isArray(settings.photos)) fail('照片列表格式不正确。');
  for (const photo of settings.photos) {
    requireKeys(photo,
      ['id', 'name', 'src', 'caption', 'crop', 'uses'],
      ['id', 'name', 'src', 'caption', 'crop', 'uses'], '分享照片');
    requireKeys(photo.crop, ['x', 'y', 'zoom', 'aspect'], ['x', 'y', 'zoom', 'aspect'], '照片裁剪');
    requireKeys(photo.uses, ['portrait', 'tree', 'album'], ['portrait', 'tree', 'album'], '照片用途');
  }
  requireKeys(settings.voice, ['enabled', 'gesturesEnabled'], ['enabled', 'gesturesEnabled'], '语音设置');
  requireKeys(settings.dialogues, ['enabled', 'showPendantHint'], ['enabled', 'showPendantHint'], '对白设置');
}

function fixedSettings(settings) {
  const normalized = normalizeSettings(settings);
  return {
    version: SETTINGS_VERSION,
    tone: normalized.tone,
    copy: { ...normalized.copy },
    photos: normalized.photos.map(photo => ({
      id: photo.id,
      name: photo.name,
      src: photo.src,
      caption: photo.caption,
      crop: { ...photo.crop },
      uses: { ...photo.uses },
    })),
    voice: { enabled: false, gesturesEnabled: false },
    dialogues: { enabled: false, showPendantHint: false },
  };
}

/**
 * Create a JSON-safe immutable-version payload for a fixed share.
 * Only the selected, normalized photo renditions are copied. Original photo
 * files and all voice/dialogue secrets are deliberately omitted.
 */
export function createFixedShareSnapshot(settings, { id, createdAt = new Date().toISOString() } = {}) {
  validateId(id);
  validateCreatedAt(createdAt);
  validateSourceSettings(settings);

  return {
    schema: FIXED_SHARE_SCHEMA,
    version: FIXED_SHARE_VERSION,
    id,
    createdAt,
    settings: fixedSettings(settings),
  };
}

/** Validate an untrusted serialized snapshot and return app-ready settings. */
export function readFixedShareSnapshot(snapshot) {
  requireKeys(snapshot,
    ['schema', 'version', 'id', 'createdAt', 'settings'],
    ['schema', 'version', 'id', 'createdAt', 'settings'], '分享快照');
  if (snapshot.schema !== FIXED_SHARE_SCHEMA) fail('分享快照类型不受支持。');
  if (snapshot.version !== FIXED_SHARE_VERSION) fail('分享快照版本不受支持。');
  validateId(snapshot.id);
  validateCreatedAt(snapshot.createdAt);

  validateSnapshotSettings(snapshot.settings);
  if (snapshot.settings.version !== SETTINGS_VERSION) fail('分享设置版本不受支持。');

  if (snapshot.settings.voice?.enabled !== false || snapshot.settings.voice?.gesturesEnabled !== false) {
    fail('分享快照必须关闭语音和手势互动。');
  }
  if (snapshot.settings.dialogues?.enabled !== false) fail('分享快照必须关闭人偶对白。');
  if (snapshot.settings.voice?.name || snapshot.settings.voice?.secret || snapshot.settings.voice?.letter) {
    fail('分享快照不能包含语音暗号或隐藏信件。');
  }
  if (snapshot.settings.photos.some(photo => Object.hasOwn(photo, 'original'))) {
    fail('分享快照不能包含照片原图。');
  }

  // Re-normalization validates every text, image payload, crop, and usage flag,
  // and returns detached objects safe to hand to the application.
  const value = normalizeSettings(snapshot.settings);
  value.voice.enabled = false;
  value.voice.gesturesEnabled = false;
  value.voice.name = '';
  value.voice.secret = '';
  value.voice.letter = '';
  value.dialogues.enabled = false;
  value.dialogues.showPendantHint = false;
  return value;
}
