// 深度克隆
export function cloneDeep(object, deep = true, cacheMap) {
  if (!cacheMap) cacheMap = new WeakMap()
  if (typeof object === 'object' && object !== null) {
    const newObj = new object.constructor()

    cacheMap.set(object, newObj)
    for (const key of Object.keys(object)) {
      // 防止重复引用导致的死循环
      if (cacheMap.has(object[key])) {
        newObj[key] = cacheMap.get(object[key])
        continue
      }

      newObj[key] = deep ? cloneDeep(object[key], deep, cacheMap) : object[key]
    }

    return newObj
  } else return object // 基本数据类型
}
