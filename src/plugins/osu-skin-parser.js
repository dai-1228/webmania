import * as fflate from 'fflate'

const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp']
const EXT_REGEX = /\.(png|jpe?g|gif|webp|bmp)$/i
const BLANK_REFS = ['_blank', 'none', 'null']
const HIT_LABELS = ['300g', '300', '200', '100', '50', '0']
const JUNK_SEGMENTS = ['backup', 'old', 'origin_saved', 'origin', 'new folder', 'psd', '__macosx', 'mods', 'copy']
const EXT_PRIORITY = { png: 0, gif: 1, webp: 2, jpg: 3, jpeg: 4, bmp: 5 }

const STABLE_MAGIC_SCALE_FACTOR = 1.6
const DEFAULT_COLUMN_SIZE = 48 // 30 * 1.6
const LATEST_SKIN_VERSION = 2.7
const DEFAULT_HIT_POSITION = 124.8 // (480 - 402) * 1.6
const DEFAULT_LIGHT_POSITION = 107.2 // (480 - 413) * 1.6
const DEFAULT_COMBO_POSITION = 177.6 // 111 * 1.6
const DEFAULT_SCORE_POSITION = 480 // 300 * 1.6

const KNOWN_SECTIONS = {
  General: 'General',
  Editor: 'Editor',
  Metadata: 'Metadata',
  Difficulty: 'Difficulty',
  Events: 'Events',
  TimingPoints: 'TimingPoints',
  Colours: 'Colours',
  HitObjects: 'HitObjects',
  Variables: 'Variables',
  Fonts: 'Fonts',
  CatchTheBeat: 'CatchTheBeat',
  Mania: 'Mania',
}

const NOTE_BODY_STYLE_ENUM = {
  Stretch: 0,
  RepeatTop: 2,
  RepeatBottom: 3,
  RepeatTopAndBottom: 4,
}

const SPECIAL_STYLE_ENUM = {
  None: 0,
  Left: 1,
  Right: 2,
}

const COMBO_BURST_STYLE_ENUM = {
  Left: 0,
  Right: 1,
  Both: 2,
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

function cleanFloat(value) {
  if (!Number.isFinite(value)) return 0
  const cleaned = Number(value.toPrecision(12))
  return Object.is(cleaned, -0) ? 0 : cleaned
}

// Matches .NET float.Parse / TryParse with NumberStyles.Float and invariant culture.
function parseFloatStrict(value) {
  if (value == null) return null
  const text = String(value).trim()
  if (!text) return null
  if (!/^[+-]?(?:(?:\d+(?:\.\d*)?)|(?:\.\d+))(?:[eE][+-]?\d+)?$/.test(text)) {
    return null
  }
  const num = Number(text)
  return Number.isFinite(num) ? cleanFloat(num) : null
}

// Matches .NET int.Parse / TryParse with invariant culture.
function parseIntStrict(value) {
  if (value == null) return null
  const text = String(value).trim()
  if (!/^[+-]?\d+$/.test(text)) return null
  const num = Number(text)
  if (!Number.isSafeInteger(num) || num < -2147483648 || num > 2147483647) return null
  return num
}

function parseByteStrict(value) {
  if (value == null) return null
  const text = String(value).trim()
  if (!/^[+-]?\d+$/.test(text)) return null
  const num = Number(text)
  if (!Number.isInteger(num) || num < 0 || num > 255) return null
  return num
}

function parseColourValue(value, allowAlpha) {
  const parts = String(value).split(',')
  if (parts.length !== 3 && parts.length !== 4) return null
  const r = parseByteStrict(parts[0])
  const g = parseByteStrict(parts[1])
  const b = parseByteStrict(parts[2])
  if (r == null || g == null || b == null) return null
  let a = 255
  if (allowAlpha && parts.length === 4) {
    a = parseByteStrict(parts[3])
    if (a == null) return null
  }
  return [r, g, b, a]
}

function isComboColourKey(key) {
  if (!key.startsWith('Combo')) return false
  const index = parseIntStrict(key.slice(5))
  return index != null && index >= 1 && index <= 8
}

function parseEnumValue(value, enumMap) {
  if (Object.prototype.hasOwnProperty.call(enumMap, value)) return enumMap[value]
  if (/^[+-]?\d+$/.test(value)) {
    const num = parseIntStrict(value)
    if (num != null) return num
  }
  return null
}

function splitKeyVal(line) {
  const text = String(line)
  const index = text.indexOf(':')
  let key = index >= 0 ? text.slice(0, index).trim() : text.trim()
  let value = index >= 0 ? text.slice(index + 1).trim() : ''
  if (value.length >= 2) {
    const first = value[0]
    const last = value[value.length - 1]
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      value = value.slice(1, -1).trim()
    }
  }
  if (!key) key = ''
  return { key, value }
}

function isDisabledImageRef(value) {
  if (value === undefined || value === null) return false
  const trimmed = String(value).trim()
  if (!trimmed) return true
  return BLANK_REFS.includes(trimmed.toLowerCase())
}

function createManiaConfig(keys) {
  return {
    keys,
    columnWidths: new Array(keys).fill(DEFAULT_COLUMN_SIZE),
    columnSpacings: new Array(Math.max(0, keys - 1)).fill(0),
    columnLineWidths: new Array(keys + 1).fill(2),
    explosionWidths: new Array(keys).fill(0),
    holdNoteLightWidths: new Array(keys).fill(0),
    widthForNoteHeightScale: 0,
    hitPosition: DEFAULT_HIT_POSITION,
    lightPosition: DEFAULT_LIGHT_POSITION,
    comboPosition: DEFAULT_COMBO_POSITION,
    scorePosition: DEFAULT_SCORE_POSITION,
    barlineHeight: 1.2,
    showJudgementLine: true,
    keysUnderNotes: false,
    lightFramePerSecond: 60,
    noteBodyStyle: null,
    specialStyle: null,
    columnStart: 136,
    columnRight: 19,
    upsideDown: false,
    separateScore: true,
    splitStages: false,
    stageSeparation: 40,
    comboBurstStyle: null,
    imageLookups: {},
    customColours: {},
    flipSettings: {},
  }
}

function parseArrayValue(value, output, applyScaleFactor = true) {
  const values = String(value).split(',')
  for (let i = 0; i < values.length; i++) {
    if (i >= output.length) break
    let parsed = parseFloatStrict(values[i])
    if (parsed == null) parsed = 0
    if (applyScaleFactor) parsed *= STABLE_MAGIC_SCALE_FACTOR
    output[i] = cleanFloat(parsed)
  }
}

function applyManiaLine(config, line) {
  const pair = splitKeyVal(line)
  const key = pair.key
  const value = pair.value

  if (key === 'ColumnLineWidth') {
    parseArrayValue(value, config.columnLineWidths, false)
    return
  }
  if (key === 'ColumnSpacing') {
    parseArrayValue(value, config.columnSpacings, true)
    return
  }
  if (key === 'ColumnWidth') {
    parseArrayValue(value, config.columnWidths, true)
    return
  }
  if (key === 'LightingNWidth') {
    parseArrayValue(value, config.explosionWidths, true)
    return
  }
  if (key === 'LightingLWidth') {
    parseArrayValue(value, config.holdNoteLightWidths, true)
    return
  }
  if (key === 'BarlineHeight') {
    const parsed = parseFloatStrict(value)
    if (parsed == null) return
    config.barlineHeight = parsed
    return
  }
  if (key === 'HitPosition') {
    const parsed = parseFloatStrict(value)
    if (parsed == null) return
    config.hitPosition = cleanFloat((480 - Math.min(480, Math.max(240, parsed))) * STABLE_MAGIC_SCALE_FACTOR)
    return
  }
  if (key === 'LightPosition') {
    const parsed = parseFloatStrict(value)
    if (parsed == null) return
    config.lightPosition = cleanFloat((480 - parsed) * STABLE_MAGIC_SCALE_FACTOR)
    return
  }
  if (key === 'ComboPosition') {
    const parsed = parseFloatStrict(value)
    if (parsed == null) return
    config.comboPosition = cleanFloat(parsed * STABLE_MAGIC_SCALE_FACTOR)
    return
  }
  if (key === 'ScorePosition') {
    const parsed = parseFloatStrict(value)
    if (parsed == null) return
    config.scorePosition = cleanFloat(parsed * STABLE_MAGIC_SCALE_FACTOR)
    return
  }
  if (key === 'JudgementLine') {
    config.showJudgementLine = value === '1'
    return
  }
  if (key === 'KeysUnderNotes') {
    config.keysUnderNotes = value === '1'
    return
  }
  if (key === 'NoteBodyStyle') {
    const parsed = parseEnumValue(value, NOTE_BODY_STYLE_ENUM)
    if (parsed != null) config.noteBodyStyle = parsed
    return
  }
  if (key === 'WidthForNoteHeightScale') {
    const parsed = parseFloatStrict(value)
    if (parsed == null) return
    config.widthForNoteHeightScale = cleanFloat(parsed * STABLE_MAGIC_SCALE_FACTOR)
    return
  }
  if (key === 'LightFramePerSecond') {
    const parsed = parseIntStrict(value)
    if (parsed == null) return
    config.lightFramePerSecond = parsed > 0 ? parsed : 24
    return
  }
  if (key === 'SpecialStyle') {
    const parsed = parseEnumValue(value, SPECIAL_STYLE_ENUM)
    if (parsed != null) config.specialStyle = parsed
    return
  }
  if (key === 'ColumnStart') {
    const parsed = parseFloatStrict(value)
    if (parsed == null) return
    config.columnStart = parsed
    return
  }
  if (key === 'ColumnRight') {
    const parsed = parseFloatStrict(value)
    if (parsed == null) return
    config.columnRight = parsed
    return
  }
  if (key === 'UpsideDown') {
    config.upsideDown = value === '1'
    return
  }
  if (key === 'SeparateScore') {
    config.separateScore = value === '1'
    return
  }
  if (key === 'SplitStages') {
    config.splitStages = value === '1'
    return
  }
  if (key === 'StageSeparation') {
    const parsed = parseFloatStrict(value)
    if (parsed == null) return
    config.stageSeparation = parsed
    return
  }
  if (key === 'ComboBurstStyle') {
    const parsed = parseEnumValue(value, COMBO_BURST_STYLE_ENUM)
    if (parsed != null) config.comboBurstStyle = parsed
    return
  }
  if (key.startsWith('Colour')) {
    const colour = parseColourValue(value, true)
    if (!colour) return
    if (isComboColourKey(key)) return
    config.customColours[key] = colour
    return
  }
  if (
    key.startsWith('NoteImage') ||
    key.startsWith('KeyImage') ||
    key.startsWith('Hit') ||
    key.startsWith('Stage') ||
    key.startsWith('Lighting') ||
    key === 'WarningArrow'
  ) {
    config.imageLookups[key] = value
    return
  }
  if (key.startsWith('KeyFlipWhenUpsideDown') || key.startsWith('NoteFlipWhenUpsideDown')) {
    config.flipSettings[key] = value
  }
}

function parseSkinIni(text) {
  const general = {
    name: null,
    author: null,
    versionRaw: '',
    version: LATEST_SKIN_VERSION,
  }
  const configDictionary = {}
  const globalColours = {}
  const comboColours = []
  const maniaConfigs = []
  const maniaByKeys = new Map()
  const addedKeys = new Set()
  let pendingLines = []
  let currentConfig = null

  const handleGlobalColour = (line, allowAlpha) => {
    const pair = splitKeyVal(line)
    const colour = parseColourValue(pair.value, allowAlpha)
    if (!colour) return
    if (isComboColourKey(pair.key)) {
      comboColours.push(colour)
    } else {
      globalColours[pair.key] = colour
    }
  }

  const flushPendingLines = () => {
    if (!currentConfig) {
      pendingLines = []
      return
    }
    const lines = pendingLines
    pendingLines = []
    for (const pendingLine of lines) {
      try {
        applyManiaLine(currentConfig, pendingLine)
      } catch (err) {
        void err
      }
    }
  }

  const lines = String(text).split(/\r\n|\n|\r/)
  let section = 'General'
  for (const rawLine of lines) {
    if (/^\s*$/.test(rawLine)) continue
    if (rawLine.trimStart().startsWith('//')) continue
    let line = rawLine
    if (section !== 'Metadata') {
      const commentIndex = line.indexOf('//')
      if (commentIndex > 0) line = line.slice(0, commentIndex)
    }
    line = line.replace(/\s+$/, '')
    if (line.startsWith('[') && line.endsWith(']')) {
      const sectionName = line.slice(1, -1).trim()
      section = KNOWN_SECTIONS[sectionName] || 'General'
      pendingLines = []
      currentConfig = null
      continue
    }

    const pair = splitKeyVal(line)
    // LegacySkinDecoder handling (general, fonts, colours and config dictionary).
    if (section !== 'Colours') {
      let handled = false
      if (section === 'General') {
        if (pair.key === 'Name') {
          general.name = pair.value
          handled = true
        } else if (pair.key === 'Author') {
          general.author = pair.value
          handled = true
        } else if (pair.key === 'Version') {
          if (pair.value === 'latest') {
            general.version = LATEST_SKIN_VERSION
            general.versionRaw = 'latest'
          } else if (/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(pair.value)) {
            const parsed = Number(pair.value)
            if (Number.isFinite(parsed)) {
              general.version = cleanFloat(parsed)
              general.versionRaw = pair.value
            }
          }
          handled = true
        }
      } else if (section === 'CatchTheBeat') {
        handleGlobalColour(line, true)
        handled = true
      }
      if (!handled && pair.key) {
        configDictionary[pair.key] = pair.value
      }
    } else {
      handleGlobalColour(line, false)
    }

    // LegacyManiaSkinDecoder handling.
    if (section === 'Mania') {
      if (pair.key === 'Keys') {
        const keys = parseIntStrict(pair.value)
        if (keys == null || keys < 1 || keys > 1000) continue
        const config = createManiaConfig(keys)
        currentConfig = config
        if (!addedKeys.has(keys)) {
          addedKeys.add(keys)
          maniaConfigs.push(config)
          maniaByKeys.set(keys, config)
        }
        flushPendingLines()
      } else {
        pendingLines.push(line)
        if (currentConfig) flushPendingLines()
      }
    }
  }

  return {
    general,
    configDictionary,
    globalColours,
    comboColours,
    maniaConfigs,
    maniaByKeys,
  }
}

function serializeManiaConfig(config, version) {
  const keys = config.keys
  const minimumColumnWidth = config.columnWidths.length > 0 ? Math.min(...config.columnWidths) : DEFAULT_COLUMN_SIZE
  const effectiveWidthForNoteHeightScale = config.widthForNoteHeightScale > 0
    ? config.widthForNoteHeightScale
    : minimumColumnWidth
  const noteBodyStyle = config.noteBodyStyle != null
    ? config.noteBodyStyle
    : (version < 2.5 ? 0 : 3)
  const explosionScales = []
  const holdNoteLightScales = []
  for (let i = 0; i < keys; i++) {
    if (version < 2.5) {
      explosionScales.push(1)
      holdNoteLightScales.push(1)
    } else {
      const explosionWidth = config.explosionWidths[i] || 0
      const holdLightWidth = config.holdNoteLightWidths[i] || 0
      explosionScales.push(explosionWidth !== 0 ? cleanFloat(explosionWidth / DEFAULT_COLUMN_SIZE) : cleanFloat(config.columnWidths[i] / DEFAULT_COLUMN_SIZE))
      holdNoteLightScales.push(holdLightWidth !== 0 ? cleanFloat(holdLightWidth / DEFAULT_COLUMN_SIZE) : cleanFloat(config.columnWidths[i] / DEFAULT_COLUMN_SIZE))
    }
  }
  const leftColumnSpacings = []
  const rightColumnSpacings = []
  for (let i = 0; i < keys; i++) {
    leftColumnSpacings.push(i === 0 ? 0 : cleanFloat((config.columnSpacings[i - 1] || 0) / 2))
    rightColumnSpacings.push(i === keys - 1 ? 0 : cleanFloat((config.columnSpacings[i] || 0) / 2))
  }
  const colours = {}
  for (const colourKey of Object.keys(config.customColours)) {
    colours[colourKey] = config.customColours[colourKey].slice()
  }
  return {
    version,
    keys,
    columnWidths: config.columnWidths.slice(),
    columnSpacings: config.columnSpacings.slice(),
    columnLineWidths: config.columnLineWidths.slice(),
    leftColumnSpacings,
    rightColumnSpacings,
    minimumColumnWidth,
    widthForNoteHeightScale: config.widthForNoteHeightScale,
    effectiveWidthForNoteHeightScale,
    lightingNWidths: config.explosionWidths.slice(),
    lightingLWidths: config.holdNoteLightWidths.slice(),
    explosionWidths: config.explosionWidths.slice(),
    holdNoteLightWidths: config.holdNoteLightWidths.slice(),
    explosionScales,
    holdNoteLightScales,
    lightFramePerSecond: config.lightFramePerSecond,
    columnStart: config.columnStart,
    columnRight: config.columnRight,
    hitPosition: config.hitPosition,
    lightPosition: config.lightPosition,
    scorePosition: config.scorePosition,
    comboPosition: config.comboPosition,
    judgementLine: config.showJudgementLine,
    showJudgementLine: config.showJudgementLine,
    noteBodyStyle,
    configuredNoteBodyStyle: config.noteBodyStyle,
    specialStyle: config.specialStyle,
    upsideDown: config.upsideDown,
    keysUnderNotes: config.keysUnderNotes,
    separateScore: config.separateScore,
    splitStages: config.splitStages,
    stageSeparation: config.stageSeparation,
    barlineHeight: config.barlineHeight,
    comboBurstStyle: config.comboBurstStyle,
    colours,
    imageLookups: Object.assign({}, config.imageLookups),
  }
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

async function resolveSlots(zipData, slots) {
  const resolved = new Map()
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
      }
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
    if (isDisabledImageRef(rawValue)) return []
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

function getFallbackColumnIndex(keys, column) {
  if (keys % 2 === 1 && column === Math.floor(keys / 2)) return 'S'
  const distanceToEdge = Math.min(column, keys - 1 - column)
  return distanceToEdge % 2 === 0 ? '1' : '2'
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

  const makeFramePlan = (frameMap, extraFrameMap) => {
    let count = 0
    while (frameMap.has(count) || extraFrameMap.has(count)) count++
    if (count === 0) return null
    const slots = []
    for (let i = 0; i < count; i++) {
      const candidates = []
      const add = (file) => {
        if (file && !candidates.some((existing) => existing.key === file.key)) candidates.push(file)
      }
      add(frameMap.get(i))
      add(extraFrameMap.get(i))
      slots.push({ name: 'f' + i, candidates })
    }
    return { type: 'frames', slots, baseKey: null }
  }

  const normalBase = normal.get('base') || null
  const hdBase = hd.get('base') || null

  if (frames.has(0) || hdFrames.has(0)) {
    const plan = makeFramePlan(frames, hdFrames)
    if (plan) return plan
  }
  if (normalBase) {
    const candidates = [normalBase]
    if (hdBase && hdBase.key !== normalBase.key) candidates.push(hdBase)
    return { type: 'single', slots: [{ name: 'single', candidates }], baseKey: null }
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
    const resolved = await resolveSlots(zipData, slots)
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
  const resolved = await resolveSlots(zipData, slots)
  if (resolved.size !== 10) return null
  const ordered = new Map()
  for (const slot of slots) {
    const entry = resolved.get(slot.key)
    if (!entry) return null
    ordered.set(slot.key, entry)
  }
  return ordered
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
  const collected = parseSkinIni(rootIniKey != null ? decodeText(iniEntries[rootIniKey]) : '')
  const version = collected.general.version
  const rootPrefix = rootIniKey != null
    ? normalizeZipPath(rootIniKey).replace(/[^/]*$/, '')
    : guessRootPrefix(entryNames)
  const rootDirLower = rootPrefix.replace(/\/+$/, '').toLowerCase()
  const index = buildFileIndex(entryNames, rootPrefix)

  const selectedAssets = new Map()
  const slots = []
  const animationSpecs = new Map()
  const animationSpecKeys = new Set()

  const planImageSlot = (key, rawValue, defaults) => {
    const explicit = rawValue !== undefined
    const disabled = explicit && isDisabledImageRef(rawValue)
    if (disabled) return { slotKey: null, disabled: true, explicit }
    const refs = buildRefs(rawValue, defaults)
    if (refs.length === 0) return { slotKey: null, disabled: false, explicit }
    const candidates = buildCandidates(index, refs, rootDirLower)
    if (candidates.length === 0) return { slotKey: null, disabled: false, explicit }
    slots.push({ key, candidates })
    return { slotKey: key, disabled: false, explicit }
  }

  const planAnimation = (kind, rawValue, defaults) => {
    const explicit = rawValue !== undefined
    const disabled = explicit && isDisabledImageRef(rawValue)
    if (disabled) return { specKey: null, disabled: true, explicit }
    const refs = buildRefs(rawValue, defaults)
    if (refs.length === 0) return { specKey: null, disabled: false, explicit }
    const specKey = kind + ':' + refs.join('\x1f')
    if (!animationSpecs.has(specKey)) {
      animationSpecs.set(specKey, refs)
      animationSpecKeys.add(specKey)
    }
    return { specKey, disabled: false, explicit }
  }

  const modeKeys = []
  for (let keys = 1; keys <= 10; keys++) modeKeys.push(keys)
  for (const config of collected.maniaConfigs) {
    if (config.keys > 0 && !modeKeys.includes(config.keys)) modeKeys.push(config.keys)
  }
  modeKeys.sort((a, b) => a - b)

  const modeSlotInfo = {}
  const modeConfigs = {}
  for (const keys of modeKeys) {
    const rawConfig = collected.maniaByKeys.get(keys) || createManiaConfig(keys)
    modeConfigs[keys] = rawConfig
    const getLookup = (lookupKey) => (
      Object.prototype.hasOwnProperty.call(rawConfig.imageLookups, lookupKey)
        ? rawConfig.imageLookups[lookupKey]
        : undefined
    )
    const info = {
      notes: [],
      noteHeads: [],
      lnBodies: [],
      lnTails: [],
      receptors: [],
      receptorDowns: [],
      judgements: {},
      stageHint: null,
      stageLeft: null,
      stageRight: null,
      stageBottom: null,
      stageLight: null,
      lightingN: null,
      lightingL: null,
    }
    for (let i = 0; i < keys; i++) {
      const fallback = getFallbackColumnIndex(keys, i)
      info.notes.push(planImageSlot('m' + keys + '.n' + i, getLookup('NoteImage' + i), ['mania-note' + fallback]))
      info.noteHeads.push(planImageSlot('m' + keys + '.h' + i, getLookup('NoteImage' + i + 'H'), ['mania-note' + fallback + 'H']))
      info.lnBodies.push(planImageSlot('m' + keys + '.l' + i, getLookup('NoteImage' + i + 'L'), ['mania-note' + fallback + 'L']))
      info.lnTails.push(planImageSlot('m' + keys + '.t' + i, getLookup('NoteImage' + i + 'T'), ['mania-note' + fallback + 'T']))
      info.receptors.push(planImageSlot('m' + keys + '.k' + i, getLookup('KeyImage' + i), ['mania-key' + fallback]))
      info.receptorDowns.push(planImageSlot('m' + keys + '.kd' + i, getLookup('KeyImage' + i + 'D'), ['mania-key' + fallback + 'D']))
    }
    info.stageHint = planImageSlot('m' + keys + '.stagehint', getLookup('StageHint'), ['mania-stage-hint'])
    info.stageLeft = planImageSlot('m' + keys + '.stageleft', getLookup('StageLeft'), ['mania-stage-left'])
    info.stageRight = planImageSlot('m' + keys + '.stageright', getLookup('StageRight'), ['mania-stage-right'])
    info.stageBottom = planAnimation('stageBottom', getLookup('StageBottom'), ['mania-stage-bottom'])
    info.stageLight = planAnimation('stageLight', getLookup('StageLight'), ['mania-stage-light'])
    info.lightingN = planAnimation('lightingN', getLookup('LightingN'), ['lightingN'])
    info.lightingL = planAnimation('lightingL', getLookup('LightingL'), ['lightingL'])
    for (const label of HIT_LABELS) {
      info.judgements[label] = planImageSlot(
        'm' + keys + '.judge.' + label,
        getLookup('Hit' + label),
        ['mania-hit' + label, 'hit' + label]
      )
    }
    modeSlotInfo[keys] = info
  }

  const globalJudgeRaw = {}
  const globalJudgeDisabled = {}
  for (const label of HIT_LABELS) {
    let rawValue
    for (const config of collected.maniaConfigs) {
      const key = 'Hit' + label
      if (Object.prototype.hasOwnProperty.call(config.imageLookups, key)) {
        rawValue = config.imageLookups[key]
        break
      }
    }
    globalJudgeRaw[label] = rawValue
    globalJudgeDisabled[label] = rawValue !== undefined && isDisabledImageRef(rawValue)
  }
  const judgeSlotKeys = {}
  for (const label of HIT_LABELS) {
    judgeSlotKeys[label] = planImageSlot(
      'judge.' + label,
      globalJudgeRaw[label],
      ['mania-hit' + label, 'hit' + label]
    ).slotKey
  }

  const resolvedSingles = await resolveSlots(zipData, slots)
  commitResolved(selectedAssets, resolvedSingles)

  const animationFrames = {}
  for (const specKey of animationSpecKeys) {
    const refs = animationSpecs.get(specKey)
    animationFrames[specKey] = await resolveAnimationSpec(zipData, index, refs, rootDirLower, selectedAssets, specKey)
  }

  const assetFromSlot = (slotKey) => {
    if (!slotKey) return null
    const entry = resolvedSingles.get(slotKey)
    return entry ? assetIdForFile(entry.file) : null
  }
  const framesFromSpec = (specKey) => {
    if (!specKey) return []
    return animationFrames[specKey] || []
  }
  const slotPlanAsset = (plan) => assetFromSlot(plan && plan.slotKey)

  const getConfigValue = (key) => (
    Object.prototype.hasOwnProperty.call(collected.configDictionary, key)
      ? collected.configDictionary[key]
      : undefined
  )
  const comboOverlap = parseFloatStrict(getConfigValue('ComboOverlap')) ?? 0
  const prefixCandidates = []
  const addPrefixCandidate = (value) => {
    if (value === undefined || value === null) return
    if (isDisabledImageRef(value)) return
    const trimmed = String(value).trim()
    if (!trimmed) return
    if (prefixCandidates.some((existing) => existing.toLowerCase() === trimmed.toLowerCase())) return
    prefixCandidates.push(trimmed)
  }
  const configuredComboPrefix = getConfigValue('ComboPrefix')
  addPrefixCandidate(
    configuredComboPrefix !== undefined && !isDisabledImageRef(configuredComboPrefix)
      ? configuredComboPrefix
      : 'score'
  )
  addPrefixCandidate('combo')
  addPrefixCandidate(getConfigValue('ScorePrefix'))
  addPrefixCandidate('score')

  let comboResult = null
  for (const prefix of prefixCandidates) {
    const entries = await tryDigitSet(zipData, index, prefix, rootDirLower)
    if (entries) {
      const ids = []
      const commitMap = new Map()
      for (let digit = 0; digit < 10; digit++) {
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
    const rawConfig = modeConfigs[keys]
    const config = serializeManiaConfig(rawConfig, version)
    const info = modeSlotInfo[keys]
    const stageBottomFrames = framesFromSpec(info.stageBottom.specKey)
    const stageLightFrames = framesFromSpec(info.stageLight.specKey)
    const lightingNFrames = framesFromSpec(info.lightingN.specKey)
    const lightingLFrames = framesFromSpec(info.lightingL.specKey)
    const modeJudgements = {}
    const modeJudgementsDisabled = {}
    for (const label of HIT_LABELS) {
      modeJudgements[label] = slotPlanAsset(info.judgements[label])
      modeJudgementsDisabled[label] = !!(info.judgements[label] && info.judgements[label].disabled)
    }
    const lightingNFps = config.lightFramePerSecond
    const lightingNObject = {
      frames: lightingNFrames,
      widths: config.lightingNWidths,
      scales: config.explosionScales,
      columnWidths: config.columnWidths,
      fps: lightingNFps,
      frameLength: lightingNFrames.length > 0 ? Math.max(1000 / 60, 170 / lightingNFrames.length) : 1000 / 60,
      disabled: !!(info.lightingN && info.lightingN.disabled),
      explicit: !!(info.lightingN && info.lightingN.explicit),
    }
    const lightingLObject = {
      frames: lightingLFrames,
      widths: config.lightingLWidths,
      scales: config.holdNoteLightScales,
      columnWidths: config.columnWidths,
      fps: lightingNFps,
      frameLength: lightingLFrames.length > 0 ? Math.max(1000 / 60, 170 / lightingLFrames.length) : 1000 / 60,
      disabled: !!(info.lightingL && info.lightingL.disabled),
      explicit: !!(info.lightingL && info.lightingL.explicit),
    }
    const disabled = {
      notes: info.notes.map((plan) => !!plan.disabled),
      noteHeads: info.noteHeads.map((plan) => !!plan.disabled),
      lnBodies: info.lnBodies.map((plan) => !!plan.disabled),
      lnTails: info.lnTails.map((plan) => !!plan.disabled),
      receptors: info.receptors.map((plan) => !!plan.disabled),
      receptorDowns: info.receptorDowns.map((plan) => !!plan.disabled),
      stageHint: !!(info.stageHint && info.stageHint.disabled),
      stageLeft: !!(info.stageLeft && info.stageLeft.disabled),
      stageRight: !!(info.stageRight && info.stageRight.disabled),
      stageBottom: !!(info.stageBottom && info.stageBottom.disabled),
      stageLight: !!(info.stageLight && info.stageLight.disabled),
      lightingN: !!(info.lightingN && info.lightingN.disabled),
      lightingL: !!(info.lightingL && info.lightingL.disabled),
      judgements: modeJudgementsDisabled,
    }
    modes[keys] = {
      keys,
      config,
      assets: {
        notes: info.notes.map(slotPlanAsset),
        noteHeads: info.noteHeads.map(slotPlanAsset),
        lnBodies: info.lnBodies.map(slotPlanAsset),
        lnTails: info.lnTails.map(slotPlanAsset),
        receptors: info.receptors.map(slotPlanAsset),
        receptorDowns: info.receptorDowns.map(slotPlanAsset),
        lightingN: lightingNObject,
        lightingL: lightingLObject,
        stageHint: slotPlanAsset(info.stageHint),
        stageHintDisabled: disabled.stageHint,
        stageHintExplicit: !!(info.stageHint && info.stageHint.explicit),
        stageLeft: slotPlanAsset(info.stageLeft),
        stageLeftDisabled: disabled.stageLeft,
        stageLeftExplicit: !!(info.stageLeft && info.stageLeft.explicit),
        stageRight: slotPlanAsset(info.stageRight),
        stageRightDisabled: disabled.stageRight,
        stageRightExplicit: !!(info.stageRight && info.stageRight.explicit),
        stageBottom: stageBottomFrames.length > 0 ? stageBottomFrames[0] : null,
        stageBottomFrames,
        stageBottomDisabled: disabled.stageBottom,
        stageBottomExplicit: !!(info.stageBottom && info.stageBottom.explicit),
        stageLight: stageLightFrames.length > 0 ? stageLightFrames[0] : null,
        stageLightFrames,
        stageLightDisabled: disabled.stageLight,
        stageLightExplicit: !!(info.stageLight && info.stageLight.explicit),
        judgements: modeJudgements,
        judgementDisabled: modeJudgementsDisabled,
        disabled,
      },
    }
  }

  const judgements = {}
  const judgementDisabled = {}
  for (const label of HIT_LABELS) {
    judgements[label] = assetFromSlot(judgeSlotKeys[label])
    judgementDisabled[label] = !!globalJudgeDisabled[label]
  }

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
    version: collected.general.versionRaw || '',
    versionNumber: version,
    fileName: options.fileName || '',
    importedAt: Date.now(),
    combo: comboResult || { prefix: null, digits: [], overlap: comboOverlap },
    judgements,
    judgementDisabled,
    modes,
    assets,
  }

  return { manifest, assets: outputAssets }
}

export default parseOsuSkin

