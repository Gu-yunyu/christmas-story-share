import test from 'node:test';
import assert from 'node:assert/strict';
import { createFixedShareSnapshot, readFixedShareSnapshot } from '../src/winter/fixedShare.js';
import { defaultSettings } from '../src/winter/settingsModel.js';

// settingsModel checks the actual file signature. The fixture uses a complete
// one-pixel PNG so the test exercises the same validation path as user photos.
const validPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/FioAAAAASUVORK5CYII=';

function sampleSettings() {
  const settings = defaultSettings();
  settings.copy.wish = '愿你每个冬天都被温柔照亮。';
  settings.voice.name = '专属名字';
  settings.voice.secret = '私人暗号';
  settings.voice.letter = '这是一封隐藏信。';
  settings.photos = [{
    id: 'photo-1', name: '冬夜', src: validPng, original: validPng,
    caption: '湖边的星光', crop: { x: .2, y: .7, zoom: 1.5, aspect: 4 / 3 },
    uses: { portrait: true, tree: false, album: true },
  }];
  return settings;
}

test('快照固定文案和照片，移除原图与语音秘密并关闭互动', () => {
  const input = sampleSettings();
  const snapshot = createFixedShareSnapshot(input, {
    id: 'R001', createdAt: '2026-12-23T10:20:30.000Z',
  });
  input.copy.wish = '后续改过的文案';
  input.photos[0].caption = '后续改过的配文';
  input.photos[0].crop.x = .9;

  assert.equal(snapshot.schema, 'winter-fixed-share');
  assert.equal(snapshot.version, 1);
  assert.equal(snapshot.settings.copy.wish, '愿你每个冬天都被温柔照亮。');
  assert.equal(snapshot.settings.photos[0].caption, '湖边的星光');
  assert.equal(snapshot.settings.photos[0].crop.x, .2);
  assert.equal(Object.hasOwn(snapshot.settings.photos[0], 'original'), false);
  assert.deepEqual(snapshot.settings.voice, { enabled: false, gesturesEnabled: false });
  assert.deepEqual(snapshot.settings.dialogues, { enabled: false, showPendantHint: false });
  assert.equal(JSON.stringify(snapshot).includes('私人暗号'), false);
  assert.equal(JSON.stringify(snapshot).includes('隐藏信'), false);

  const loaded = readFixedShareSnapshot(snapshot);
  assert.equal(loaded.copy.wish, snapshot.settings.copy.wish);
  assert.equal(loaded.photos[0].src, validPng);
  assert.equal(loaded.voice.enabled, false);
  assert.equal(loaded.voice.gesturesEnabled, false);
  assert.equal(loaded.voice.name, '');
  assert.equal(loaded.voice.secret, '');
  assert.equal(loaded.voice.letter, '');
  assert.equal(loaded.dialogues.enabled, false);
});

test('快照读写均返回深拷贝', () => {
  const input = sampleSettings();
  const snapshot = createFixedShareSnapshot(input, {
    id: 'R002', createdAt: '2026-12-23T10:20:30.000Z',
  });
  snapshot.settings.copy.wish = '改快照对象';
  snapshot.settings.photos[0].uses.album = false;
  assert.equal(input.copy.wish, '愿你每个冬天都被温柔照亮。');
  assert.equal(input.photos[0].uses.album, true);

  const original = createFixedShareSnapshot(input, {
    id: 'R003', createdAt: '2026-12-23T10:20:30.000Z',
  });
  const first = readFixedShareSnapshot(original);
  const second = readFixedShareSnapshot(original);
  first.copy.wish = '只修改第一次读取';
  first.photos[0].uses.album = false;
  assert.equal(second.copy.wish, original.settings.copy.wish);
  assert.equal(second.photos[0].uses.album, true);
});

test('拒绝非法编号、日期、schema 和快照版本', () => {
  const valid = createFixedShareSnapshot(sampleSettings(), {
    id: 'R004', createdAt: '2026-12-23T10:20:30.000Z',
  });
  for (const id of ['r004', 'R04', 'R-004', '../R004']) {
    assert.throws(() => createFixedShareSnapshot(sampleSettings(), {
      id, createdAt: valid.createdAt,
    }), /编号/);
  }
  assert.throws(() => createFixedShareSnapshot(sampleSettings(), {
    id: 'R005', createdAt: 'yesterday',
  }), /日期/);
  assert.throws(() => readFixedShareSnapshot({ ...valid, schema: 'other' }), /类型/);
  assert.throws(() => readFixedShareSnapshot({ ...valid, version: 2 }), /版本/);
  assert.throws(() => readFixedShareSnapshot({ ...valid, id: 'bad' }), /编号/);
  assert.throws(() => readFixedShareSnapshot({ ...valid, createdAt: '2026-02-30T00:00:00.000Z' }), /日期/);
});

test('拒绝附加脚本、HTML 或 URL 字段以及远程图片', () => {
  const valid = createFixedShareSnapshot(sampleSettings(), {
    id: 'R006', createdAt: '2026-12-23T10:20:30.000Z',
  });
  assert.throws(() => readFixedShareSnapshot({ ...valid, html: '<script>alert(1)</script>' }), /不支持的字段/);
  assert.throws(() => readFixedShareSnapshot({ ...valid, settings: { ...valid.settings, url: 'https://example.test' } }), /不支持的字段/);
  assert.throws(() => readFixedShareSnapshot({
    ...valid,
    settings: {
      ...valid.settings,
      photos: [{ ...valid.settings.photos[0], src: 'https://example.test/photo.png' }],
    },
  }), /图片数据/);
  assert.throws(() => createFixedShareSnapshot({ ...sampleSettings(), html: '<b>x</b>' }, {
    id: 'R007', createdAt: '2026-12-23T10:20:30.000Z',
  }), /不支持的字段/);
});

test('拒绝带有打开的互动设置或重新加入私密语音内容的快照', () => {
  const valid = createFixedShareSnapshot(sampleSettings(), {
    id: 'R008', createdAt: '2026-12-23T10:20:30.000Z',
  });
  assert.throws(() => readFixedShareSnapshot({
    ...valid, settings: { ...valid.settings, voice: { enabled: true, gesturesEnabled: false } },
  }), /关闭语音/);
  assert.throws(() => readFixedShareSnapshot({
    ...valid, settings: { ...valid.settings, dialogues: { enabled: true, showPendantHint: false } },
  }), /关闭人偶对白/);
  assert.throws(() => readFixedShareSnapshot({
    ...valid, settings: { ...valid.settings, voice: { enabled: false, gesturesEnabled: false, secret: '暗号' } },
  }), /不支持的字段/);
});
