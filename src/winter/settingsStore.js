import { defaultSettings, normalizeSettings } from './settingsModel.js';

const DATABASE='winter-personal-settings';
const STORE='settings';
const KEY='current';
const FALLBACK_KEY='winter-personal-settings-v1';

function openDatabase(){
  return new Promise((resolve,reject)=>{
    if(!globalThis.indexedDB){reject(new Error('此浏览器没有启用本地照片存储。'));return}
    const request=indexedDB.open(DATABASE,1);
    request.onupgradeneeded=()=>{
      if(!request.result.objectStoreNames.contains(STORE))request.result.createObjectStore(STORE);
    };
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error??new Error('无法打开本地照片存储。'));
    request.onblocked=()=>reject(new Error('本地存储正在被其他页面占用，请关闭旧页面后再试。'));
  });
}

async function transaction(mode,action){
  const database=await openDatabase();
  try {
    return await new Promise((resolve,reject)=>{
      const tx=database.transaction(STORE,mode);
      const request=action(tx.objectStore(STORE));
      let value;
      request.onsuccess=()=>{value=request.result};
      tx.oncomplete=()=>resolve(value);
      tx.onerror=tx.onabort=()=>reject(tx.error??request.error??new Error('本地照片存储失败。'));
    });
  } finally {database.close()}
}

// Fall back only if IndexedDB is absent. A quota or permission error is
// surfaced to the caller, preserving both its current draft and old data.
function fallback(){
  try {
    if(!globalThis.localStorage)throw new Error();
    return globalThis.localStorage;
  } catch {throw new Error('浏览器禁止了本地保存。你仍然可以导出设置文件。')}
}

export async function loadSettings(story={}){
  let value;
  if(globalThis.indexedDB)value=await transaction('readonly',store=>store.get(KEY));
  else {
    const json=fallback().getItem(FALLBACK_KEY);
    if(json!==null){
      try {value=JSON.parse(json)}catch {throw new Error('已保存的设置无法读取，请导入备份或恢复默认。')}
    }
  }
  return value===undefined?defaultSettings(story):normalizeSettings(value,{story});
}

export async function saveSettings(settings){
  const value=normalizeSettings(settings);
  try {
    if(globalThis.indexedDB)await transaction('readwrite',store=>store.put(value,KEY));
    else fallback().setItem(FALLBACK_KEY,JSON.stringify(value));
  } catch(error){
    const quota=error?.name==='QuotaExceededError';
    throw new Error(quota?'本地空间不足，设置尚未保存。请导出备份或减少照片后再试。'
      :'设置尚未保存。请检查浏览器的本地存储权限，或导出设置文件。',{cause:error});
  }
  return value;
}

export async function clearSettings(){
  if(globalThis.indexedDB)await transaction('readwrite',store=>store.delete(KEY));
  else fallback().removeItem(FALLBACK_KEY);
}
