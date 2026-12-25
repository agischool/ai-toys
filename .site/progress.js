/* 目录与独立互动页共用。只存篇号、位置、阅读模式、时间和最近答题结果。 */
function createReadingLog(getStorage) {
  'use strict';
  const prefix = 'ai-toys:v1:';
  const key = (id, field) => prefix + id + ':' + field;
  function read(id, field) {
    try { return JSON.parse(getStorage().getItem(key(id, field))); }
    catch (_) { return null; }
  }
  function write(id, field, value) {
    try { getStorage().setItem(key(id, field), JSON.stringify(value)); return true; }
    catch (_) { return false; }
  }
  function position(id, total) {
    const item = read(id, 'position');
    if (!item || !Number.isInteger(item.beat) || item.beat < 2 || item.beat > total ||
        !['stage', 'read'].includes(item.mode) || !Number.isSafeInteger(item.time)) return null;
    return item;
  }
  function result(id) {
    const value = read(id, 'result');
    return ['correct', 'retry'].includes(value) ? value : null;
  }
  function save(id, beat, mode) {
    // 打开封面、从练习入口进入、回到开头都不应抹掉书签。
    return beat > 1 && write(id, 'position', { beat, mode, time: Date.now() });
  }
  function clear(ids) {
    try {
      for (const id of ids) {
        getStorage().removeItem(key(id, 'position'));
        getStorage().removeItem(key(id, 'result'));
      }
      return true;
    } catch (_) { return false; }
  }
  return { position, result, save, clear, prefix, answer: (id, value) => write(id, 'result', value) };
}
