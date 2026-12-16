// The optional Node window is layered on the same DOM as the embedded VM.
import '../../globals.js';
import { Storage, localStorageArea, sessionStorageArea } from './storage.mjs';
import * as navigation from './location.mjs';
import { indexedDBModule } from './indexeddb.mjs';
import { WorkerClass, SharedWorkerClass } from './worker.mjs';
import { windowFetch, eventSourceClass } from './fetch.mjs';
import { ImageBitmap, createImageBitmap } from './image-bitmap.mjs';

const global = globalThis;
function define(name,value) {
  Object.defineProperty(global,name,{value,configurable:true,writable:true});
}
function lazy(name,make) {
  Object.defineProperty(global,name,{
    configurable:true,
    get() {
      const value=make();
      define(name,value);
      return value;
    },
    set(value) { define(name,value); }
  });
}

const location = new navigation.Location(global.__silkLocation ?? 'http://localhost/',document);
const history = new navigation.History(location,global);
define('location',location);
define('history',history);
define('navigation',new navigation.Navigation(history,location));
for (const [name,value] of Object.entries(navigation)) global[name] ??= value;
global.self ??= global;
global.parent ??= global;
global.top ??= global;
global.frames ??= global;
global.opener ??= null;
global.frameElement ??= null;
global.name ??= '';
global.closed ??= false;
global.Storage ??= Storage;
lazy('localStorage',localStorageArea);
lazy('sessionStorage',sessionStorageArea);
let db;
for (const name of ['indexedDB','IDBFactory','IDBDatabase','IDBTransaction','IDBObjectStore',
  'IDBIndex','IDBRequest','IDBOpenDBRequest','IDBKeyRange','IDBCursor','IDBCursorWithValue','IDBVersionChangeEvent']) {
  lazy(name,()=> (db ??= indexedDBModule())[name]);
}
if (WorkerClass) global.Worker ??= WorkerClass;
if (SharedWorkerClass) global.SharedWorker ??= SharedWorkerClass;
if (global.fetch) {
  define('fetch',windowFetch(global.fetch,location));
  global.EventSource ??= eventSourceClass(global.fetch,location,EventTarget);
}
global.ImageBitmap ??= ImageBitmap;
global.createImageBitmap ??= createImageBitmap;
if (!global.navigator.mediaDevices) {
  const unavailable=()=>Promise.reject(new DOMException('No media devices are available','NotFoundError'));
  global.navigator.mediaDevices=Object.assign(new EventTarget(),{
    ondevicechange:null, enumerateDevices:async()=>[], getUserMedia:unavailable,
    getDisplayMedia:unavailable, getSupportedConstraints:()=>({})
  });
}
