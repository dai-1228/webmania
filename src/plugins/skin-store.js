import Vue from 'vue'
import parseOsuSkin from './osu-skin-parser'

const DB_NAME = 'webmania-skins'
const DB_VERSION = 1
const SKINS_STORE = 'skins'
const ASSETS_STORE = 'skinAssets'
const ASSET_SKIN_INDEX = 'skinId'

const libraryState = Vue.observable({
  importedSkins: [],
  ready: false,
  loading: false,
})

let dbPromise = null
let initPromise = null
let loadedSkin = null
let pendingLoad = null
let loadGeneration = 0

const memorySkins = new Map()
const memoryAssets = new Map()

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error || new Error('transaction-aborted'))
  })
}

function openDatabase() {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null)
      return
    }
    let request
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION)
    } catch (err) {
      resolve(null)
      return
    }
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(SKINS_STORE)) {
        db.createObjectStore(SKINS_STORE, { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains(ASSETS_STORE)) {
        const store = db.createObjectStore(ASSETS_STORE, { keyPath: 'key' })
        store.createIndex(ASSET_SKIN_INDEX, 'skinId', { unique: false })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => resolve(null)
    request.onblocked = () => resolve(null)
  })
  return dbPromise
}

function createAssetKey(skinId, assetId) {
  return skinId + ':' + assetId
}

function createAssetRows(skinId, assets) {
  const rows = []
  for (const asset of assets) {
    const blob = new Blob([asset.bytes], { type: asset.mime })
    rows.push({
      key: createAssetKey(skinId, asset.id),
      skinId,
      assetId: asset.id,
      rel: asset.rel,
      mime: asset.mime,
      blob,
    })
  }
  return rows
}

async function saveSkin(manifest, assets) {
  const db = await openDatabase()
  if (!db) {
    memorySkins.set(manifest.id, manifest)
    for (const row of createAssetRows(manifest.id, assets)) {
      memoryAssets.set(row.key, row)
    }
    return
  }
  const transaction = db.transaction([SKINS_STORE, ASSETS_STORE], 'readwrite')
  const skinsStore = transaction.objectStore(SKINS_STORE)
  const assetsStore = transaction.objectStore(ASSETS_STORE)
  skinsStore.put(manifest)
  for (const row of createAssetRows(manifest.id, assets)) {
    assetsStore.put(row)
  }
  await transactionDone(transaction)
}

async function readAllManifests() {
  const db = await openDatabase()
  if (!db) return Array.from(memorySkins.values())
  const transaction = db.transaction(SKINS_STORE, 'readonly')
  const store = transaction.objectStore(SKINS_STORE)
  if (typeof store.getAll === 'function') {
    return await requestResult(store.getAll())
  }
  return await new Promise((resolve, reject) => {
    const out = []
    const request = store.openCursor()
    request.onsuccess = () => {
      const cursor = request.result
      if (!cursor) {
        resolve(out)
        return
      }
      out.push(cursor.value)
      cursor.continue()
    }
    request.onerror = () => reject(request.error)
  })
}

async function readSkin(id) {
  const db = await openDatabase()
  if (!db) return memorySkins.get(id) || null
  const transaction = db.transaction(SKINS_STORE, 'readonly')
  const request = transaction.objectStore(SKINS_STORE).get(id)
  const result = await requestResult(request)
  return result || null
}

async function readSkinAssets(skinId) {
  const db = await openDatabase()
  if (!db) {
    const out = []
    for (const row of memoryAssets.values()) {
      if (row.skinId === skinId) out.push(row)
    }
    return out
  }
  const transaction = db.transaction(ASSETS_STORE, 'readonly')
  const store = transaction.objectStore(ASSETS_STORE)
  if (typeof store.index(ASSET_SKIN_INDEX).getAll === 'function') {
    return await requestResult(store.index(ASSET_SKIN_INDEX).getAll(IDBKeyRange.only(skinId)))
  }
  return await new Promise((resolve, reject) => {
    const out = []
    const request = store.index(ASSET_SKIN_INDEX).openCursor(IDBKeyRange.only(skinId))
    request.onsuccess = () => {
      const cursor = request.result
      if (!cursor) {
        resolve(out)
        return
      }
      out.push(cursor.value)
      cursor.continue()
    }
    request.onerror = () => reject(request.error)
  })
}

async function removeSkin(id) {
  const db = await openDatabase()
  if (!db) {
    memorySkins.delete(id)
    for (const [key, row] of memoryAssets) {
      if (row.skinId === id) memoryAssets.delete(key)
    }
    return
  }
  const transaction = db.transaction([SKINS_STORE, ASSETS_STORE], 'readwrite')
  const skinsStore = transaction.objectStore(SKINS_STORE)
  const assetsStore = transaction.objectStore(ASSETS_STORE)
  skinsStore.delete(id)
  await new Promise((resolve, reject) => {
    const index = assetsStore.index(ASSET_SKIN_INDEX)
    const request = index.openCursor(IDBKeyRange.only(id))
    request.onsuccess = () => {
      const cursor = request.result
      if (!cursor) {
        resolve()
        return
      }
      cursor.delete()
      cursor.continue()
    }
    request.onerror = () => reject(request.error)
  })
  await transactionDone(transaction)
}

function summarize(manifest) {
  return {
    id: manifest.id,
    name: manifest.name,
    author: manifest.author || '',
    fileName: manifest.fileName || '',
    importedAt: manifest.importedAt || 0,
  }
}

let refreshSequence = 0

async function refreshLibrary() {
  const sequence = ++refreshSequence
  const manifests = await readAllManifests()
  // A newer import/delete may have refreshed the library while this read was in flight.
  if (sequence !== refreshSequence) return
  manifests.sort((a, b) => (b.importedAt || 0) - (a.importedAt || 0))
  libraryState.importedSkins = manifests.map(summarize)
  libraryState.ready = true
}

export function getSkinLibraryState() {
  return libraryState
}

export function initSkinLibrary() {
  if (!initPromise) {
    libraryState.loading = true
    initPromise = refreshLibrary()
      .catch(() => {
        libraryState.importedSkins = []
        libraryState.ready = true
      })
      .finally(() => {
        libraryState.loading = false
      })
  }
  return initPromise
}

function readFileArrayBuffer(file) {
  if (file && typeof file.arrayBuffer === 'function') {
    return file.arrayBuffer()
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error || new Error('read-failed'))
    reader.readAsArrayBuffer(file)
  })
}

export async function importOsuSkinFile(file) {
  if (!file) throw new Error('invalidfile')
  const buffer = await readFileArrayBuffer(file)
  const result = await parseOsuSkin(buffer, { fileName: file.name || 'skin.osk' })
  await saveSkin(result.manifest, result.assets)
  await refreshLibrary()
  return result.manifest
}

export async function deleteImportedSkin(id) {
  if (!id) return
  if (loadedSkin && loadedSkin.id === id) {
    releaseLoadedImportedSkin()
  }
  if (pendingLoad && pendingLoad.id === id) {
    releaseLoadedImportedSkin()
  }
  await removeSkin(id)
  await refreshLibrary()
}

function loadImageFromUrl(url) {
  return new Promise((resolve) => {
    const image = new Image()
    let settled = false
    const finish = (result) => {
      if (settled) return
      settled = true
      resolve(result)
    }
    image.onload = () => finish(image)
    image.onerror = () => finish(null)
    image.src = url
    if (image.complete && image.naturalWidth > 0) {
      finish(image)
    }
  })
}

function computeGlyphCrop(image) {
  const width = image.naturalWidth || image.width
  const height = image.naturalHeight || image.height
  const fallback = { x: 0, y: 0, w: width, h: height }
  if (!width || !height) return fallback
  if (width > 2048 || height > 2048) return fallback
  try {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d', { willReadFrequently: true }) || canvas.getContext('2d')
    if (!context) return fallback
    context.drawImage(image, 0, 0)
    const data = context.getImageData(0, 0, width, height).data
    let minX = width
    let minY = height
    let maxX = -1
    let maxY = -1
    for (let y = 0; y < height; y++) {
      const rowOffset = y * width * 4
      for (let x = 0; x < width; x++) {
        if (data[rowOffset + x * 4 + 3] > 8) {
          if (x < minX) minX = x
          if (x > maxX) maxX = x
          if (y < minY) minY = y
          if (y > maxY) maxY = y
        }
      }
    }
    if (maxX < minX || maxY < minY) return fallback
    return {
      x: minX,
      y: minY,
      w: maxX - minX + 1,
      h: maxY - minY + 1,
    }
  } catch (err) {
    return fallback
  }
}

function buildComboMetrics(manifest, assetImages) {
  const digits = manifest.combo && Array.isArray(manifest.combo.digits)
    ? manifest.combo.digits
    : []
  if (digits.length !== 10) return null
  const glyphs = []
  let commonHeight = 0
  for (const assetId of digits) {
    const image = assetId ? assetImages[assetId] : null
    if (!image) return null
    const crop = computeGlyphCrop(image)
    if (!crop.w || !crop.h) return null
    const displayScale = image._wmDisplayScale || 1
    const displayHeight = crop.h * displayScale
    if (displayHeight > commonHeight) commonHeight = displayHeight
    glyphs.push({ image, crop, displayScale })
  }
  return { glyphs, commonHeight }
}

function revokeRuntime(runtimeState) {
  if (!runtimeState) return
  if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    for (const url of runtimeState.objectUrls) {
      try {
        URL.revokeObjectURL(url)
      } catch (err) {
        // ignore revoked URL errors
      }
    }
  }
  for (const image of runtimeState.images) {
    try {
      image.src = ''
    } catch (err) {
      // ignore
    }
  }
}

export function releaseLoadedImportedSkin() {
  loadGeneration++
  pendingLoad = null
  if (loadedSkin) {
    revokeRuntime(loadedSkin)
    loadedSkin = null
  }
}

export function getLoadedImportedSkin(id) {
  if (loadedSkin && loadedSkin.id === id) return loadedSkin.runtime
  return null
}

export function loadImportedSkinRuntime(id) {
  if (!id) {
    releaseLoadedImportedSkin()
    return Promise.resolve(null)
  }
  if (loadedSkin && loadedSkin.id === id) {
    return Promise.resolve(loadedSkin.runtime)
  }
  if (pendingLoad && pendingLoad.id === id) {
    return pendingLoad.promise
  }
  releaseLoadedImportedSkin()
  const generation = loadGeneration
  const promise = (async () => {
    const manifest = await readSkin(id)
    if (!manifest) return null
    if (generation !== loadGeneration) return null
    const rows = await readSkinAssets(id)
    if (generation !== loadGeneration) return null

    const objectUrls = []
    const images = []
    const assetToUrl = {}
    const assetRel = {}
    for (const row of rows) {
      if (!row || !row.blob) continue
      assetRel[row.assetId] = row.rel || ''
      if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') continue
      const url = URL.createObjectURL(row.blob)
      objectUrls.push(url)
      assetToUrl[row.assetId] = url
    }

    const assetIds = Object.keys(manifest.assets || {})
    const loadPromises = []
    const assetImages = {}
    for (const assetId of assetIds) {
      const url = assetToUrl[assetId]
      if (!url) {
        assetImages[assetId] = null
        continue
      }
      loadPromises.push(
        loadImageFromUrl(url).then((image) => {
          if (image) {
            const rel = assetRel[assetId] || (manifest.assets[assetId] && manifest.assets[assetId].rel) || assetId
            image._wmDisplayScale = /@2x\.[a-z0-9]+$/i.test(rel) ? 0.5 : 1
          }
          assetImages[assetId] = image
          if (image) images.push(image)
        })
      )
    }
    await Promise.all(loadPromises)
    if (generation !== loadGeneration) {
      revokeRuntime({ objectUrls, images })
      return null
    }

    const combo = buildComboMetrics(manifest, assetImages)
    const runtime = {
      id,
      manifest,
      assets: assetImages,
      objectUrls,
      comboGlyphs: combo ? combo.glyphs : null,
      comboCommonHeight: combo ? combo.commonHeight : 0,
    }
    loadedSkin = {
      id,
      runtime,
      objectUrls,
      images,
    }
    return runtime
  })()
  const wrapped = promise.catch((err) => {
    void err
    return null
  })
  pendingLoad = { id, promise: wrapped }
  wrapped.then(() => {
    if (pendingLoad && pendingLoad.promise === wrapped) pendingLoad = null
  })
  return wrapped
}

export default {
  state: libraryState,
  initSkinLibrary,
  importOsuSkinFile,
  deleteImportedSkin,
  loadImportedSkinRuntime,
  getLoadedImportedSkin,
  releaseLoadedImportedSkin,
  getSkinLibraryState,
}
