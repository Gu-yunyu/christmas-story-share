import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GESTURE_HOLD_MS,
  GESTURE_SESSION_MS,
  classifyGesture,
  createGestureController,
  createGestureTracker,
} from '../src/winter/voice/gestures.js';

function hand({open = true, offset = 0} = {}) {
  const points = Array.from({length:21}, () => ({x: .5 + offset, y: .5}));
  points[0] = {x:.5+offset,y:.8};
  points[9] = {x:.5+offset,y:.3};
  for (const [tip, joint] of [[8,6],[12,10],[16,14],[20,18]]) {
    points[joint] = {x:.5+offset,y:open?.1:.52};
    points[tip] = {x:.5+offset,y:open?-.12:.59};
  }
  return points;
}

test('单手张掌、握拳和离开画面分类与左右手方向无关',()=>{
  assert.equal(classifyGesture(hand()),'open_palm');
  assert.equal(classifyGesture(hand({open:false})),'fist');
  assert.equal(classifyGesture(null),'none');
  assert.equal(classifyGesture([{x:0,y:0}]),'none');
  assert.equal(classifyGesture(hand({offset:.32})),'open_palm');
});

test('手势稳定700毫秒触发一次，松开/离画后重新布防',()=>{
  assert.equal(GESTURE_HOLD_MS,700);
  const tracker=createGestureTracker();
  assert.equal(tracker.update('open_palm',100).progress,0);
  assert.equal(tracker.update('open_palm',799).gesture,null);
  assert.equal(tracker.update('open_palm',800).gesture,'open_palm');
  assert.equal(tracker.update('open_palm',1600).gesture,null);
  assert.equal(tracker.armed,false);
  assert.equal(tracker.update('none',1700).armed,false);
  assert.equal(tracker.update('none',1820).armed,true);
  assert.equal(tracker.update('fist',1900).gesture,null);
  assert.equal(tracker.update('fist',2600).gesture,'fist');
  tracker.reset();
  assert.equal(tracker.armed,true);
});

function fixture({holdMs=700,durationMs=GESTURE_SESSION_MS,detectorDeferred=null}={}) {
  let time=0, nextFrame=1, requests=0;
  const frames=new Map(), videos=[];
  const tracks=[];
  const detections=[];
  const timeouts=[];
  const controller=createGestureController({
    baseUrl:'https://example.test/r001/mediapipe/wasm/',
    modelUrl:'https://example.test/r001/mediapipe/hand_landmarker.task',
    durationMs,holdMs,now:()=>time,
    onTimeout:()=>timeouts.push('timeout'),
    requestFrame:fn=>{const id=nextFrame++;frames.set(id,fn);return id;},
    cancelFrame:id=>frames.delete(id),
    getUserMedia:async()=>{
      requests++;
      const track={readyState:'live',stop(){this.readyState='ended';this.stopped=true},onended:null};
      tracks.push(track);
      return {getTracks:()=>[track],getVideoTracks:()=>[track]};
    },
    createDetector:async ({baseUrl,modelUrl})=>{
      assert.match(baseUrl,/^https:\/\/example\.test\/r001\/mediapipe\/wasm\/$/);
      assert.match(modelUrl,/^https:\/\/example\.test\/r001\/mediapipe\/hand_landmarker\.task$/);
      if(detectorDeferred) return detectorDeferred;
      const detector={closed:false,detectForVideo(){return {landmarks:[]}},close(){this.closed=true}};
      videos.push(detector);return detector;
    },
    onGesture:gesture=>detections.push(gesture),
  });
  return {
    controller, frames, tracks, videos, detections, timeouts,
    setTime:value=>{time=value},
    requests:()=>requests,
    tick(id=1){const callback=frames.get(id);assert.ok(callback,'pending video frame');frames.delete(id);callback(time);},
  };
}

test('摄像头请求只使用麦克风为假的本地视频流，stop释放全部轨道',async()=>{
  const f=fixture();
  assert.equal(await f.controller.start(),true);
  assert.equal(f.requests(),1);
  assert.equal(f.tracks[0].stopped,undefined);
  assert.equal(f.controller.active,true);
  f.controller.stop();
  assert.equal(f.tracks[0].stopped,true);
  assert.equal(f.controller.active,false);
  assert.equal(f.videos[0].closed,true);
});

test('暂停保留剩余时长，恢复后计时并在20秒超时关闭摄像头',async()=>{
  const f=fixture({durationMs:20_000});
  let timeout=0;
  f.controller.stop();
  assert.equal(GESTURE_SESSION_MS,20_000);
  assert.equal(await f.controller.start(),true);
  f.setTime(7_000);
  assert.equal(f.controller.pause(),13_000);
  f.setTime(42_000);
  assert.equal(f.controller.remaining,13_000);
  assert.equal(f.controller.resume(),true);
  f.setTime(54_999);
  f.tick(2);
  assert.equal(f.controller.active,true);
  f.setTime(55_000);
  f.tick(3);
  assert.equal(f.controller.active,false);
  assert.equal(f.tracks[0].stopped,true);
  assert.deepEqual(f.timeouts,['timeout']);
});

test('停止期间权限弹窗才返回时立即释放迟到摄像头轨道',async()=>{
  let grant;
  const media=new Promise(resolve=>{grant=resolve});
  const track={readyState:'live',stop(){this.readyState='ended';this.stopped=true},onended:null};
  const f=createGestureController({
    baseUrl:'https://example.test/r002/mediapipe/wasm/',
    modelUrl:'https://example.test/r002/mediapipe/hand_landmarker.task',
    getUserMedia:()=>media,
    createDetector:async()=>({close(){}}),
    requestFrame:()=>1,cancelFrame(){},now:()=>0,
  });
  const pending=f.start();
  f.stop('settings');
  grant({getTracks:()=>[track],getVideoTracks:()=>[track]});
  assert.equal(await pending,false);
  assert.equal(track.stopped,true);
  assert.equal(f.active,false);
});

test('停止期间模型才载入时释放迟到检测器并且不会复活会话',async()=>{
  let releaseDetector;
  const detectorPromise=new Promise(resolve=>{releaseDetector=resolve});
  const f=fixture({detectorDeferred:detectorPromise});
  const pending=f.controller.start();
  await Promise.resolve();
  f.controller.stop();
  const late={closed:false,close(){this.closed=true}};
  releaseDetector(late);
  assert.equal(await pending,false);
  assert.equal(f.controller.active,false);
  assert.equal(late.closed,true);
  assert.equal(f.tracks[0].stopped,true);
});

test('识别出错或摄像头轨道中断会停止视频并释放模型',async()=>{
  const f=fixture();
  await f.controller.start();
  f.videos[0].detectForVideo=()=>{throw new Error('bad inference')};
  f.setTime(1);
  f.tick(1);
  assert.equal(f.controller.active,false);
  assert.equal(f.tracks[0].stopped,true);
  assert.equal(f.videos[0].closed,true);
  const g=fixture();
  await g.controller.start();
  g.tracks[0].onended();
  assert.equal(g.controller.active,false);
  assert.equal(g.tracks[0].stopped,true);
});

test('重复 start 不重复请求设备，dispose 可重复调用',async()=>{
  const f=fixture();
  assert.equal(await f.controller.start(),true);
  assert.equal(await f.controller.start(),true);
  assert.equal(f.requests(),1);
  f.controller.dispose();
  f.controller.dispose();
  assert.equal(f.controller.active,false);
  assert.equal(f.tracks[0].stopped,true);
});

