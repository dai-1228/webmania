import * as fflate from 'fflate'

const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp']
const EXT_REGEX = /\.(png|jpe?g|gif|webp|bmp)$/i
const BLANK_REFS = ['_blank', 'none', 'null']
const HIT_LABELS = ['300g', '300', '200', '100', '50', '0']
const JUNK_SEGMENTS = ['backup', 'old', 'origin_saved', 'origin', 'new folder', 'psd', '__macosx', 'mods', 'copy']
const EXT_PRIORITY = { png: 0, gif: 1, webp: 2, jpg: 3, jpeg: 4, bmp: 5 }

// Default note/key column layout from the osu!mania skinning docs.
const DEFAULT_KEY_LAYOUT = {
  1: ['S'],
  2: ['1', '1'],
  3: ['1', 'S', '1'],
  4: ['1', '2', '2', '1'],
  5: ['1', '2', 'S', '2', '1'],
  6: ['1', '2', '1', '1', '2', '1'],
  7: ['1', '2', '1', 'S', '1', '2', '1'],
  8: ['1', '2', '1', '2', '2', '1', '2', '1'],
  9: ['1', '2', '1', '2', 'S', '2', '1', '2', '1'],
  10: ['1', '2', '1', '2', 'S', 'S', '2', '1', '2', '1'],
}

function createError(code, cause) {
  const err = new Error(code)
  err.code = code
  err.cause = cause
  return err
}

function unzipAsync(data, filter) {
  try {
    const options = filter == null ? undefined : { filter }
    return Promise.resolve(fflate.unzipSync(data, options))
  } catch (err) {
    return Promise.reject(err)
  }
}

function normalizeZipPath(path) {
  return String(path)
    .replace(/\\/g, '/')
    .replace(/^\.?\//, '')
    .replace(/\/+/g, '/')
}

function getBaseName(path) {
  const normalized = normalizeZipPath(path)
  const idx = normalized.lastIndexOf('/')
  return idx >= 0 ? normalized.slice(idx + 1) : normalized
}

function decodeText(bytes) {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.subarray(2))
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes.subarray(2))
  }
  let text = new TextDecoder('utf-8').decode(bytes)
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
  return text
}

function parseNumber(value, fallback) {
  if (value == null) return fallback
  const num = Number(String(value).trim())
  return Number.isFinite(num) ? num : fallback
}

function parseNumberList(value) {
  if (value == null) return []
  return String(value)
    .split(',')
    .map((part) => parseNumber(part, null))
    .filter((num) => num != null)
}

function parseIni(text) {
  const sections = []
  let current = { name: '', entries: {} }
  sections.push(current)
  const lines = text.replace(/\r/g, '').split('\n')
  for (const rawLine of lines) {
    let line = rawLine.trim()
    if (!line) continue
    if (line.startsWith('//') || line.startsWith(';') || line.startsWith('#')) continue
    if (line.startsWith('[') && line.indexOf(']') > 0) {
      const end = line.indexOf(']')
      const name = line.slice(1, end).trim().toLowerCase()
      current = { name, entries: {} }
      sections.push(current)
      continue
    }
    const colon = line.indexOf(':')
    if (colon <= 0) continue
    const key = line.slice(0, colon).trim().toLowerCase()
    if (!key) continue
    let value = line.slice(colon + 1)
    const comment = value.indexOf('//')
    if (comment >= 0) value = value.slice(0, comment)
    value = value.trim()
    if (value.length >= 2) {
      const first = value[0]
      const last = value[value.length - 1]
      if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
        value = value.slice(1, -1).trim()
      }
    }
    current.entries[key] = value
  }
  return sections
}

function parseManiaConfig(entries, keys) {
  return {
    keys,
    columnWidths: parseNumberList(entries['columnwidth']),
    columnSpacings: parseNumberList(entries['columnspacing']),
    columnLineWidths: parseNumberList(entries['columnlinewidth']),
    lightingNWidths: parseNumberList(entries['lightingnwidth']),
    lightingLWidths: parseNumberList(entries['lightinglwidth']),
    lightFramePerSecond: parseNumber(entries['lightframepersecond'], null),
    columnStart: parseNumber(entries['columnstart'], null),
    columnRight: parseNumber(entries['columnright'], null),
    hitPosition: parseNumber(entries['hitposition'], null),
    lightPosition: parseNumber(entries['lightposition'], null),
    scorePosition: parseNumber(entries['scoreposition'], null),
    comboPosition: parseNumber(entries['comboposition'], null),
    judgementLine: parseNumber(entries['judgementline'], null),
    specialStyle: parseNumber(entries['specialstyle'], null),
    upsideDown: parseNumber(entries['upsidedown'], null),
    keysUnderNotes: parseNumber(entries['keysundernotes'], null),
    stageHint: Object.prototype.hasOwnProperty.call(entries, 'stagehint') ? entries['stagehint'] : undefined,
    lightingN: Object.prototype.hasOwnProperty.call(entries, 'lightingn') ? entries['lightingn'] : undefined,
    lightingL: Object.prototype.hasOwnProperty.call(entries, 'lightingl') ? entries['lightingl'] : undefined,
  }
}

function collectConfig(sections) {
  const general = {}
  const fonts = {}
  const maniaEntries = {}
  const hitOverrides = {}
  for (const section of sections) {
    if (section.name === 'general') {
      Object.assign(general, section.entries)
    } else if (section.name === 'fonts') {
      Object.assign(fonts, section.entries)
    }
    for (const label of HIT_LABELS) {
      const value = section.entries['hit' + label]
      if (value != null && String(value).trim() !== '' && hitOverrides[label] == null) {
        hitOverrides[label] = String(value).trim()
      }
    }
    if (section.name === 'mania') {
      const keys = parseInt(section.entries['keys'], 10)
      if (!Number.isFinite(keys) || keys <= 0) continue
      if (!maniaEntries[keys]) maniaEntries[keys] = {}
      Object.assign(maniaEntries[keys], section.entries)
    }
  }
  const mania = {}
  for (const key of Object.keys(maniaEntries)) {
    const keys = parseInt(key, 10)
    mania[keys] = parseManiaConfig(maniaEntries[keys], keys)
  }
  return { general, fonts, mania, maniaEntries, hitOverrides }
}

function guessRootPrefix(entryNames) {
  const files = entryNames
    .map((name) => normalizeZipPath(name))
    .filter((name) => name && !name.endsWith('/') && !name.toLowerCase().includes('__macosx/'))
  if (files.length === 0) return ''
  const first = files[0]
  const slash = first.indexOf('/')
  if (slash < 0) return ''
  const firstSegment = first.slice(0, slash)
  const firstSegmentLower = firstSegment.toLowerCase()
  const allInside = files.every((name) => {
    const idx = name.indexOf('/')
    return idx > 0 && name.slice(0, idx).toLowerCase() === firstSegmentLower
  })
  return allInside ? firstSegment + '/' : ''
}

function findRootSkinIni(iniEntries) {
  let bestName = null
  let bestDepth = Infinity
  let bestLength = Infinity
  for (const name of Object.keys(iniEntries)) {
    const normalized = normalizeZipPath(name)
    if (normalized.toLowerCase().includes('__macosx/')) continue
    if (getBaseName(normalized).toLowerCase() !== 'skin.ini') continue
    const depth = normalized.split('/').length
    if (depth < bestDepth || (depth === bestDepth && normalized.length < bestLength)) {
      bestName = name
      bestDepth = depth
      bestLength = normalized.length
    }
  }
  return bestName
}

function compareFiles(a, b) {
  if (a.junk !== b.junk) return a.junk ? 1 : -1
  if (a.depth !== b.depth) return a.depth - b.depth
  const aExt = EXT_PRIORITY[a.ext] == null ? 9 : EXT_PRIORITY[a.ext]
  const bExt = EXT_PRIORITY[b.ext] == null ? 9 : EXT_PRIORITY[b.ext]
  if (aExt !== bExt) return aExt - bExt
  return a.relLower.length - b.relLower.length
}

function buildFileIndex(entryNames, rootPrefix) {
  const files = []
  const byRelLower = new Map()
  const byRelNoExt = new Map()
  const byBaseNoExt = new Map()
  const rootPrefixLower = rootPrefix.toLowerCase()

  for (const entryName of entryNames) {
    const fullLower = normalizeZipPath(entryName).toLowerCase()
    if (fullLower.endsWith('/')) continue
    if (fullLower.includes('__macosx/') || fullLower.endsWith('.ds_store') || fullLower.endsWith('thumbs.db')) continue
    const extMatch = fullLower.match(EXT_REGEX)
    if (!extMatch) continue
    const ext = extMatch[1].toLowerCase()
    if (!IMAGE_EXTS.includes(ext)) continue

    let rel = normalizeZipPath(entryName)
    if (rootPrefix && rel.toLowerCase().startsWith(rootPrefixLower)) {
      rel = rel.slice(rootPrefix.length)
    }
    rel = normalizeZipPath(rel)
    if (!rel) continue
    const relLower = rel.toLowerCase()
    const base = getBaseName(relLower)
    const noExtBase = base.slice(0, -(ext.length + 1))
    const relNoExt = relLower.slice(0, -(ext.length + 1))
    const segments = relLower.split('/')
    const junk = segments.some((segment) => JUNK_SEGMENTS.some((junkPart) => segment.includes(junkPart)))
    const file = {
      key: entryName,
      rel,
      relLower,
      relNoExt,
      base,
      baseNoExt: noExtBase,
      ext,
      depth: segments.length,
      junk,
      score: (junk ? 1000 : 0) + segments.length * 2,
    }
    files.push(file)

    const existing = byRelLower.get(relLower)
    if (!existing || compareFiles(file, existing) < 0) byRelLower.set(relLower, file)

    const existingNoExt = byRelNoExt.get(relNoExt)
    if (!existingNoExt || compareFiles(file, existingNoExt) < 0) byRelNoExt.set(relNoExt, file)

    if (!byBaseNoExt.has(noExtBase)) byBaseNoExt.set(noExtBase, [])
    byBaseNoExt.get(noExtBase).push(file)
  }
  return { files, byRelLower, byRelNoExt, byBaseNoExt }
}

function normalizeRefPath(ref, rootDirLower) {
  let path = String(ref).trim()
  if (!path) return ''
  path = path.replace(/\\/g, '/').replace(/^\.?\//, '').replace(/\/+/g, '/').toLowerCase()
  if (rootDirLower) {
    if (path.startsWith(rootDirLower + '/')) {
      path = path.slice(rootDirLower.length + 1)
    }
  }
  return path
}

function lookupPath(index, normalizedRef) {
  const out = []
  const seen = new Set()
  const add = (file) => {
    if (file && !seen.has(file.key)) {
      seen.add(file.key)
      out.push(file)
    }
  }
  if (!normalizedRef) return out
  const hasExt = EXT_REGEX.test(normalizedRef)
  if (index.byRelLower.has(normalizedRef)) {
    add(index.byRelLower.get(normalizedRef))
  }
  if (!hasExt) {
    if (index.byRelNoExt.has(normalizedRef)) {
      add(index.byRelNoExt.get(normalizedRef))
    }
  } else {
    const noExt = normalizedRef.replace(EXT_REGEX, '')
    if (out.length === 0 && index.byRelNoExt.has(noExt)) {
      add(index.byRelNoExt.get(noExt))
    }
  }
  if (out.length < 4) {
    const noExt = normalizedRef.replace(EXT_REGEX, '')
    const baseNoExt = noExt.slice(noExt.lastIndexOf('/') + 1)
    const matches = index.byBaseNoExt.get(baseNoExt)
    if (matches) {
      const sorted = matches.filter((file) => !file.junk).sort(compareFiles)
      for (const file of sorted) {
        add(file)
        if (out.length >= 4) break
      }
    }
  }
  return out
}

function isBlankRef(ref) {
  const value = String(ref).trim().toLowerCase()
  return BLANK_REFS.includes(value)
}

function buildCandidates(index, refs, rootDirLower) {
  const out = []
  const seen = new Set()
  const addFile = (file) => {
    if (file && !seen.has(file.key)) {
      seen.add(file.key)
      out.push(file)
    }
  }
  for (const rawRef of refs) {
    const normalized = normalizeRefPath(rawRef, rootDirLower)
    if (!normalized) continue
    const noExt = normalized.replace(EXT_REGEX, '')
    const ext = normalized.slice(noExt.length)
    const hasFrameSuffix = /-0$/.test(noExt)
    const hasAt2x = /@2x$/i.test(noExt)
    const variants = []
    const seenVariant = new Set()
    const addVariant = (variant) => {
      if (variant && !seenVariant.has(variant)) {
        seenVariant.add(variant)
        variants.push(variant)
      }
    }
    addVariant(normalized)
    if (!hasFrameSuffix) addVariant(noExt + '-0' + ext)
    if (!hasAt2x) addVariant(noExt + '@2x' + ext)
    if (!hasFrameSuffix && !hasAt2x) addVariant(noExt + '-0@2x' + ext)
    if (!hasAt2x) addVariant(noExt + '@2x-0' + ext)
    for (const variant of variants) {
      const files = lookupPath(index, variant)
      for (const file of files) addFile(file)
    }
  }
  return out
}

function getImageMeta(bytes) {
  if (!bytes || bytes.length < 12) return null
  // PNG
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
      bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) {
    if (bytes.length < 24) return null
    if (bytes[12] !== 0x49 || bytes[13] !== 0x48 || bytes[14] !== 0x44 || bytes[15] !== 0x52) return null
    const width = ((bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19]) >>> 0
    const height = ((bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23]) >>> 0
    return validImageMeta('image/png', width, height)
  }
  // GIF
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
    const width = bytes[6] | (bytes[7] << 8)
    const height = bytes[8] | (bytes[9] << 8)
    return validImageMeta('image/gif', width, height)
  }
  // JPEG
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let pos = 2
    while (pos + 4 <= bytes.length) {
      if (bytes[pos] !== 0xff) {
        pos++
        continue
      }
      while (pos < bytes.length && bytes[pos] === 0xff) pos++
      if (pos >= bytes.length) break
      const marker = bytes[pos++]
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) continue
      if (pos + 2 > bytes.length) break
      const length = (bytes[pos] << 8) | bytes[pos + 1]
      if (length < 2) break
      const isSof = (marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf)
      if (isSof) {
        if (pos + 7 > bytes.length) return null
        const height = (bytes[pos + 3] << 8) | bytes[pos + 4]
        const width = (bytes[pos + 5] << 8) | bytes[pos + 6]
        return validImageMeta('image/jpeg', width, height)
      }
      pos += length
    }
    return null
  }
  // BMP
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) {
    if (bytes.length < 26) return null
    const width = (bytes[18] | (bytes[19] << 8) | (bytes[20] << 16) | (bytes[21] << 24)) | 0
    const rawHeight = (bytes[22] | (bytes[23] << 8) | (bytes[24] << 16) | (bytes[25] << 24)) | 0
    return validImageMeta('image/bmp', Math.abs(width), Math.abs(rawHeight))
  }
  // WEBP
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[4] === 0x57 && bytes[5] === 0x45 && bytes[6] === 0x42 && bytes[7] === 0x50) {
    if (bytes.length < 30) return null
    const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15])
    if (chunk === 'VP8X') {
      const width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16))
      const height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16))
      return validImageMeta('image/webp', width, height)
    }
    if (chunk === 'VP8 ') {
      const width = (bytes[26] | (bytes[27] << 8)) & 0x3fff
      const height = (bytes[28] | (bytes[29] << 8)) & 0x3fff
      return validImageMeta('image/webp', width, height)
    }
    if (chunk === 'VP8L') {
      const bits = (bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24)) >>> 0
      const width = (bits & 0x3fff) + 1
      const height = ((bits >> 14) & 0x3fff) + 1
      return validImageMeta('image/webp', width, height)
    }
  }
  return null
}

function validImageMeta(mime, width, height) {
  if (!Number.isFinite(width) || !Number.isFinite(height)) return null
  if (width <= 0 || height <= 0) return null
  if (width > 50000 || height > 50000) return null
  if (width * height > 64000000) return null
  return { mime, width, height }
}

function isUsableImage(meta) {
  // Reject 1x1 and similarly tiny placeholder images (blank.png etc).
  return meta != null && Math.max(meta.width, meta.height) >= 8
}

async function unzipSubset(zipData, names) {
  if (names.size === 0) return {}
  try {
    return await unzipAsync(zipData, (file) => names.has(file.name))
  } catch (err) {
    // Isolate per-entry zip failures so one broken entry cannot discard an entire batch.
    const merged = {}
    for (const name of names) {
      try {
        const single = await unzipAsync(zipData, (file) => file.name === name)
        if (single && single[name]) merged[name] = single[name]
      } catch (entryErr) {
        void entryErr
      }
    }
    return merged
  }
}

async function resolveSlots(zipData, slots, options = {}) {
  const allowTiny = options.allowTiny !== false
  const resolved = new Map()
  const tinyFallback = new Map()
  if (slots.length === 0) return resolved
  let maxCandidates = 0
  for (const slot of slots) {
    if (slot.candidates.length > maxCandidates) maxCandidates = slot.candidates.length
  }
  for (let depth = 0; depth < maxCandidates; depth++) {
    const needed = new Set()
    const batch = []
    for (const slot of slots) {
      if (resolved.has(slot.key)) continue
      const file = slot.candidates[depth]
      if (!file) continue
      batch.push({ slot, file })
      needed.add(file.key)
    }
    if (needed.size === 0) continue
    const unzipped = await unzipSubset(zipData, needed)
    for (const item of batch) {
      if (resolved.has(item.slot.key)) continue
      const bytes = unzipped[item.file.key]
      if (!bytes) continue
      const meta = getImageMeta(bytes)
      if (!meta) continue
      if (isUsableImage(meta)) {
        resolved.set(item.slot.key, { file: item.file, meta, bytes })
      } else if (allowTiny && !tinyFallback.has(item.slot.key)) {
        tinyFallback.set(item.slot.key, { file: item.file, meta, bytes })
      }
    }
  }
  if (allowTiny) {
    for (const [key, entry] of tinyFallback) {
      if (!resolved.has(key)) resolved.set(key, entry)
    }
  }
  return resolved
}

function assetIdForFile(file) {
  return file.relLower
}

function commitResolved(selectedAssets, resolved) {
  for (const entry of resolved.values()) {
    const assetId = assetIdForFile(entry.file)
    if (!selectedAssets.has(assetId)) {
      selectedAssets.set(assetId, {
        id: assetId,
        rel: entry.file.rel,
        meta: entry.meta,
        bytes: entry.bytes,
      })
    }
  }
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function createSkinId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'skin-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10)
}

function buildRefs(rawValue, defaults) {
  if (rawValue !== undefined) {
    if (isBlankRef(rawValue) || String(rawValue).trim() === '') return []
    const refs = [String(rawValue).trim()]
    for (const value of defaults || []) {
      if (value != null && String(value).trim() !== '' && !refs.includes(String(value).trim())) {
        refs.push(String(value).trim())
      }
    }
    return refs
  }
  const refs = []
  for (const value of defaults || []) {
    if (value != null && String(value).trim() !== '' && !refs.includes(String(value).trim())) {
      refs.push(String(value).trim())
    }
  }
  return refs
}

function getLayout(keys) {
  if (DEFAULT_KEY_LAYOUT[keys]) return DEFAULT_KEY_LAYOUT[keys]
  if (keys <= 0) return []
  const layout = []
  for (let i = 0; i < keys; i++) layout.push('1')
  return layout
}

function planAnimationRef(index, rawRef, rootDirLower) {
  const normalized = normalizeRefPath(rawRef, rootDirLower)
  if (!normalized) return null
  const noExtPath = normalized.replace(EXT_REGEX, '')
  const refBase = getBaseName(noExtPath)
  const exactRegex = new RegExp('^' + escapeRegex(noExtPath) + '(?:-([0-9]+))?(@2x)?$', 'i')
  const baseRegex = new RegExp('^' + escapeRegex(refBase) + '(?:-([0-9]+))?(@2x)?$', 'i')

  const exactMatches = []
  const baseMatches = []
  for (const file of index.files) {
    let match = file.relNoExt.match(exactRegex)
    if (match) {
      exactMatches.push({
        file,
        frame: match[1] != null ? parseInt(match[1], 10) : null,
        at2x: match[2] != null,
      })
      continue
    }
    if (!file.junk) {
      match = file.baseNoExt.match(baseRegex)
      if (match) {
        baseMatches.push({
          file,
          frame: match[1] != null ? parseInt(match[1], 10) : null,
          at2x: match[2] != null,
        })
      }
    }
  }

  const matches = exactMatches.length > 0 ? exactMatches : baseMatches
  if (matches.length === 0) return null

  const normal = new Map()
  const hd = new Map()
  const choose = (map, key, file) => {
    const existing = map.get(key)
    if (!existing || compareFiles(file, existing) < 0) map.set(key, file)
  }
  for (const item of matches) {
    const map = item.at2x ? hd : normal
    choose(map, item.frame == null ? 'base' : item.frame, item.file)
  }

  const frames = new Map()
  const hdFrames = new Map()
  for (const [key, file] of normal) if (key !== 'base') frames.set(key, file)
  for (const [key, file] of hd) if (key !== 'base') hdFrames.set(key, file)

  const makeFramePlan = (frameMap, extraFrameMap, baseFile) => {
    let count = 0
    while (frameMap.has(count)) count++
    if (count === 0) return null
    const slots = []
    for (let i = 0; i < count; i++) {
      let candidates = []
      const add = (file) => {
        if (file && !candidates.some((existing) => existing.key === file.key)) candidates.push(file)
      }
      if (i === 0) add(baseFile)
      add(frameMap.get(i))
      if (i === 0) add(hd.get('base'))
      add(extraFrameMap.get(i))
      slots.push({ name: 'f' + i, candidates })
    }
    return { type: 'frames', slots, baseKey: baseFile ? baseFile.key : null }
  }

  const normalBase = normal.get('base') || null
  const hdBase = hd.get('base') || null

  if (frames.has(0)) {
    const plan = makeFramePlan(frames, hdFrames, normalBase)
    if (plan) return plan
  }
  if (normalBase) {
    const candidates = [normalBase]
    if (hdBase && hdBase.key !== normalBase.key) candidates.push(hdBase)
    return { type: 'single', slots: [{ name: 'single', candidates }], baseKey: null }
  }
  if (hdFrames.has(0)) {
    const plan = makeFramePlan(hdFrames, new Map(), hdBase)
    if (plan) return plan
  }
  if (hdBase) {
    return { type: 'single', slots: [{ name: 'single', candidates: [hdBase] }], baseKey: null }
  }
  return null
}

async function resolveAnimationSpec(zipData, index, refs, rootDirLower, selectedAssets, specKey) {
  for (let refIndex = 0; refIndex < refs.length; refIndex++) {
    const plan = planAnimationRef(index, refs[refIndex], rootDirLower)
    if (!plan) continue
    const slots = plan.slots.map((slot) => ({
      key: specKey + ':' + refIndex + ':' + slot.name,
      candidates: slot.candidates,
    }))
    const resolved = await resolveSlots(zipData, slots, { allowTiny: false })
    const frames = []
    if (plan.type === 'single') {
      const entry = resolved.get(slots[0].key)
      if (!entry) continue
      frames.push(entry)
    } else {
      for (let i = 0; i < slots.length; i++) {
        const entry = resolved.get(slots[i].key)
        if (!entry) break
        frames.push(entry)
        if (i === 0 && plan.baseKey != null && entry.file.key === plan.baseKey) break
      }
      if (frames.length === 0) continue
    }
    const resolvedMap = new Map()
    frames.forEach((entry, i) => resolvedMap.set(specKey + ':frame:' + i, entry))
    commitResolved(selectedAssets, resolvedMap)
    return frames.map((entry) => assetIdForFile(entry.file))
  }
  return []
}

function collectDigitGroups(index) {
  const groups = new Map()
  for (const file of index.files) {
    if (file.junk) continue
    const match = /^(.*?)-([0-9])(?:@2x)?$/.exec(file.baseNoExt)
    if (!match) continue
    const prefix = match[1]
    const digit = parseInt(match[2], 10)
    const dirLength = file.relLower.length - file.base.length
    const dir = dirLength > 0 ? file.relLower.slice(0, dirLength) : ''
    const key = dir + '\x1f' + prefix
    let group = groups.get(key)
    if (!group) {
      group = { dir, prefix, digits: new Map(), depth: file.depth, minLength: file.relLower.length }
      groups.set(key, group)
    }
    const existing = group.digits.get(digit)
    if (!existing || compareFiles(file, existing) < 0) group.digits.set(digit, file)
    if (file.relLower.length < group.minLength) group.minLength = file.relLower.length
  }
  const result = []
  for (const group of groups.values()) {
    if (group.digits.size !== 10) continue
    const stemLower = group.prefix.toLowerCase()
    const preferred = stemLower === 'combo' || stemLower === 'score'
    result.push({
      prefix: group.dir + group.prefix,
      depth: group.depth,
      preferred,
      minLength: group.minLength,
    })
  }
  result.sort((a, b) => {
    if (a.preferred !== b.preferred) return a.preferred ? -1 : 1
    if (a.depth !== b.depth) return a.depth - b.depth
    if (a.minLength !== b.minLength) return a.minLength - b.minLength
    return a.prefix.localeCompare(b.prefix)
  })
  return result
}

function buildDigitSlots(index, prefix, rootDirLower) {
  const slots = []
  for (let digit = 0; digit < 10; digit++) {
    const ref = prefix.replace(/\\/g, '/').replace(/\/+$/, '') + '-' + digit
    const candidates = buildCandidates(index, [ref], rootDirLower)
    slots.push({ key: 'combo:' + prefix + ':' + digit, candidates })
  }
  return slots
}

async function tryDigitSet(zipData, index, prefix, rootDirLower) {
  const slots = buildDigitSlots(index, prefix, rootDirLower)
  const resolved = await resolveSlots(zipData, slots, { allowTiny: false })
  if (resolved.size !== 10) return null
  const ordered = new Map()
  for (const slot of slots) {
    const entry = resolved.get(slot.key)
    if (!entry) return null
    ordered.set(slot.key, entry)
  }
  return ordered
}

function getFontValue(sections, fonts, key) {
  if (fonts[key] !== undefined) return fonts[key]
  for (const section of sections) {
    if (section.name === 'mania') continue
    if (section.entries[key] !== undefined) return section.entries[key]
  }
  return undefined
}

async function parseOsuSkin(input, options = {}) {
  let zipData
  if (input instanceof Uint8Array) zipData = input
  else if (input instanceof ArrayBuffer) zipData = new Uint8Array(input)
  else if (ArrayBuffer.isView(input)) zipData = new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
  else throw createError('invalidskin')

  const entryNames = []
  let iniEntries
  try {
    iniEntries = await unzipAsync(zipData, (file) => {
      const normalized = normalizeZipPath(file.name)
      if (!normalized || normalized.endsWith('/')) return false
      entryNames.push(normalized)
      const lower = normalized.toLowerCase()
      if (lower.includes('__macosx/') || lower.endsWith('.ds_store')) return false
      return lower.endsWith('.ini')
    })
  } catch (err) {
    throw createError('corruptosk', err)
  }
  if (entryNames.length === 0) throw createError('invalidosk')

  const rootIniKey = findRootSkinIni(iniEntries)
  let sections
  if (rootIniKey != null) {
    sections = parseIni(decodeText(iniEntries[rootIniKey]))
  } else {
    sections = parseIni('')
  }
  const collected = collectConfig(sections)
  const rootPrefix = rootIniKey != null
    ? normalizeZipPath(rootIniKey).replace(/[^/]*$/, '')
    : guessRootPrefix(entryNames)
  const rootDirLower = rootPrefix.replace(/\/+$/, '').toLowerCase()
  const index = buildFileIndex(entryNames, rootPrefix)

  const selectedAssets = new Map()
  const slots = []
  const addSlot = (key, rawValue, defaults) => {
    const refs = buildRefs(rawValue, defaults)
    if (refs.length === 0) return null
    const candidates = buildCandidates(index, refs, rootDirLower)
    if (candidates.length === 0) return null
    slots.push({ key, candidates })
    return key
  }

  const modeKeys = []
  for (let keys = 1; keys <= 10; keys++) modeKeys.push(keys)
  for (const key of Object.keys(collected.mania)) {
    const keys = parseInt(key, 10)
    if (Number.isFinite(keys) && keys > 0 && !modeKeys.includes(keys)) modeKeys.push(keys)
  }
  modeKeys.sort((a, b) => a - b)

  const modeSlotKeys = {}
  const lightingSpecs = {}
  const lightingSpecKeys = new Set()

  const registerLightingSpec = (type, rawValue) => {
    if (rawValue !== undefined && isBlankRef(rawValue)) {
      return { key: null, disabled: true }
    }
    const defaults = type === 'N' ? ['lightingN', 'lighting'] : ['lightingL', 'lighting']
    const isEmpty = rawValue !== undefined && String(rawValue).trim() === ''
    const refs = buildRefs(isEmpty ? undefined : rawValue, defaults)
    if (refs.length === 0) return { key: null, disabled: false }
    const specKey = type + ':' + refs.join('\x1f')
    lightingSpecs[specKey] = refs
    lightingSpecKeys.add(specKey)
    return { key: specKey, disabled: false }
  }

  for (const keys of modeKeys) {
    const raw = collected.maniaEntries[keys] || {}
    const layout = getLayout(keys)
    const info = {
      notes: [],
      noteHeads: [],
      lnBodies: [],
      lnTails: [],
      receptors: [],
      receptorDowns: [],
      stageHint: null,
      stageLeft: null,
      stageRight: null,
      stageBottom: null,
      stageLight: null,
    }
    for (let i = 0; i < keys; i++) {
      const type = layout[i] || '1'
      info.notes.push(addSlot('m' + keys + '.n' + i, raw['noteimage' + i], ['mania-note' + type]))
      info.noteHeads.push(addSlot('m' + keys + '.h' + i, raw['noteimage' + i + 'h'], ['mania-note' + type + 'H']))
      info.lnBodies.push(addSlot('m' + keys + '.l' + i, raw['noteimage' + i + 'l'], ['mania-note' + type + 'L']))
      info.lnTails.push(addSlot('m' + keys + '.t' + i, raw['noteimage' + i + 't'], ['mania-note' + type + 'T']))
      info.receptors.push(addSlot('m' + keys + '.k' + i, raw['keyimage' + i], ['mania-key' + type]))
      info.receptorDowns.push(addSlot('m' + keys + '.kd' + i, raw['keyimage' + i + 'd'], ['mania-key' + type + 'D']))
    }
    info.stageHint = addSlot('m' + keys + '.stagehint', raw['stagehint'], ['mania-stage-hint'])
    info.stageLeft = addSlot('m' + keys + '.stageleft', raw['stageleft'], ['mania-stage-left'])
    info.stageRight = addSlot('m' + keys + '.stageright', raw['stageright'], ['mania-stage-right'])
    info.stageBottom = addSlot('m' + keys + '.stagebottom', raw['stagebottom'], ['mania-stage-bottom'])
    info.stageLight = addSlot('m' + keys + '.stagelight', raw['stagelight'], ['mania-stage-light'])
    info.lightingN = registerLightingSpec('N', raw['lightingn'])
    info.lightingL = registerLightingSpec('L', raw['lightingl'])
    modeSlotKeys[keys] = info
  }

  const judgeSlotKeys = {}
  for (const label of HIT_LABELS) {
    judgeSlotKeys[label] = addSlot(
      'judge.' + label,
      collected.hitOverrides[label],
      ['mania-hit' + label, 'hit' + label]
    )
  }

  const resolvedSingles = await resolveSlots(zipData, slots)
  commitResolved(selectedAssets, resolvedSingles)

  const lightingFrames = {}
  for (const specKey of lightingSpecKeys) {
    const refs = lightingSpecs[specKey]
    const frames = await resolveAnimationSpec(zipData, index, refs, rootDirLower, selectedAssets, specKey)
    lightingFrames[specKey] = frames
  }

  const assetFromSlot = (slotKey) => {
    if (!slotKey) return null
    const entry = resolvedSingles.get(slotKey)
    return entry ? assetIdForFile(entry.file) : null
  }
  const assetFromLighting = (specKey) => {
    if (!specKey) return []
    return lightingFrames[specKey] || []
  }

  let comboResult = null
  const comboOverlap = parseNumber(getFontValue(sections, collected.fonts, 'combooverlap'), 0)
  const prefixCandidates = []
  const addPrefixCandidate = (value) => {
    if (value === undefined || value === null) return
    if (isBlankRef(value)) return
    const trimmed = String(value).trim()
    if (!trimmed) return
    if (prefixCandidates.some((existing) => existing.toLowerCase() === trimmed.toLowerCase())) return
    prefixCandidates.push(trimmed)
  }
  addPrefixCandidate(getFontValue(sections, collected.fonts, 'comboprefix'))
  addPrefixCandidate('combo')
  addPrefixCandidate(getFontValue(sections, collected.fonts, 'scoreprefix'))
  addPrefixCandidate('score')

  for (const prefix of prefixCandidates) {
    const entries = await tryDigitSet(zipData, index, prefix, rootDirLower)
    if (entries) {
      const ids = []
      const commitMap = new Map()
      for (let digit = 0; digit < 10; digit++) {
        const entry = null
        void entry
        const slotKey = 'combo:' + prefix + ':' + digit
        const resolved = entries.get(slotKey)
        if (!resolved) break
        ids.push(assetIdForFile(resolved.file))
        commitMap.set(slotKey, resolved)
      }
      if (ids.length === 10) {
        commitResolved(selectedAssets, commitMap)
        comboResult = { prefix, digits: ids, overlap: comboOverlap }
        break
      }
    }
  }
  if (!comboResult) {
    const groups = collectDigitGroups(index)
    for (const group of groups) {
      const entries = await tryDigitSet(zipData, index, group.prefix, rootDirLower)
      if (!entries) continue
      const ids = []
      const commitMap = new Map()
      for (let digit = 0; digit < 10; digit++) {
        const slotKey = 'combo:' + group.prefix + ':' + digit
        const resolved = entries.get(slotKey)
        if (!resolved) break
        ids.push(assetIdForFile(resolved.file))
        commitMap.set(slotKey, resolved)
      }
      if (ids.length === 10) {
        commitResolved(selectedAssets, commitMap)
        comboResult = { prefix: group.prefix, digits: ids, overlap: comboOverlap }
        break
      }
    }
  }

  const modes = {}
  for (const keys of modeKeys) {
    const parseConfig = collected.mania[keys] || parseManiaConfig({}, keys)
    const info = modeSlotKeys[keys]
    const lightingNFrames = assetFromLighting(info.lightingN.key)
    const lightingLFrames = assetFromLighting(info.lightingL.key)
    const noteIds = info.notes.map(assetFromSlot)
    const headIds = info.noteHeads.map(assetFromSlot)
    const bodyIds = info.lnBodies.map(assetFromSlot)
    const tailIds = info.lnTails.map(assetFromSlot)
    const receptorIds = info.receptors.map(assetFromSlot)
    const receptorDownIds = info.receptorDowns.map(assetFromSlot)
    modes[keys] = {
      keys,
      config: {
        columnWidths: parseConfig.columnWidths,
        columnSpacings: parseConfig.columnSpacings,
        columnLineWidths: parseConfig.columnLineWidths,
        lightingNWidths: parseConfig.lightingNWidths,
        lightingLWidths: parseConfig.lightingLWidths,
        lightFramePerSecond: parseConfig.lightFramePerSecond,
        columnStart: parseConfig.columnStart,
        columnRight: parseConfig.columnRight,
        hitPosition: parseConfig.hitPosition,
        lightPosition: parseConfig.lightPosition,
        scorePosition: parseConfig.scorePosition,
        comboPosition: parseConfig.comboPosition,
        judgementLine: parseConfig.judgementLine,
        specialStyle: parseConfig.specialStyle,
        upsideDown: parseConfig.upsideDown,
        keysUnderNotes: parseConfig.keysUnderNotes,
      },
      assets: {
        notes: noteIds,
        noteHeads: headIds,
        lnBodies: bodyIds,
        lnTails: tailIds,
        receptors: receptorIds,
        receptorDowns: receptorDownIds,
        lightingN: {
          frames: lightingNFrames,
          widths: parseConfig.lightingNWidths,
          disabled: !!(info.lightingN && info.lightingN.disabled),
        },
        lightingL: {
          frames: lightingLFrames,
          widths: parseConfig.lightingLWidths,
          disabled: !!(info.lightingL && info.lightingL.disabled),
        },
        stageHint: assetFromSlot(info.stageHint),
        stageLeft: assetFromSlot(info.stageLeft),
        stageRight: assetFromSlot(info.stageRight),
        stageBottom: assetFromSlot(info.stageBottom),
        stageLight: assetFromSlot(info.stageLight),
      },
    }
  }

  const judgements = {}
  for (const label of HIT_LABELS) judgements[label] = assetFromSlot(judgeSlotKeys[label])

  const assets = {}
  const outputAssets = []
  for (const [id, asset] of selectedAssets) {
    assets[id] = {
      id,
      rel: asset.rel,
      mime: asset.meta.mime,
      width: asset.meta.width,
      height: asset.meta.height,
    }
    outputAssets.push({
      id,
      rel: asset.rel,
      mime: asset.meta.mime,
      width: asset.meta.width,
      height: asset.meta.height,
      bytes: asset.bytes,
    })
  }

  const generalName = collected.general.name != null ? String(collected.general.name).trim() : ''
  let fallbackName = options.fileName ? String(options.fileName).replace(/\.osk$/i, '') : ''
  fallbackName = fallbackName.trim()
  const name = generalName || fallbackName || 'Imported Skin'
  const author = collected.general.author != null ? String(collected.general.author).trim() : ''

  const manifest = {
    id: options.id || createSkinId(),
    name,
    author,
    version: collected.general.version != null ? String(collected.general.version).trim() : '',
    fileName: options.fileName || '',
    importedAt: Date.now(),
    combo: comboResult || { prefix: null, digits: [], overlap: comboOverlap },
    judgements,
    modes,
    assets,
  }

  return { manifest, assets: outputAssets }
}

export default parseOsuSkin

