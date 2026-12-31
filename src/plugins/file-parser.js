import OsuParser from '../plugins/osu-parser'
import OJNParser from '../plugins/ojn-parser'
import OJMParser from '../plugins/ojm-parser'
import BeatmaniaParser from '../plugins/beatmania-parser'
import StepmaniaParser from '../plugins/stepmania-parser'
import { readZipDirectory, extractZipEntry } from './zip-reader'

var mimeTypes = {
  aac: 'audio/aac',
  flac: 'audio/flac',
  m4a: 'audio/mp4',
  mp3: 'audio/mpeg',
  oga: 'audio/ogg',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  wav: 'audio/wav',
  webm: 'audio/webm',
  bmp: 'image/bmp',
  gif: 'image/gif',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
}

var objectUrls = new Set()

var releaseObjectUrls = function() {
  for(let url of objectUrls) {
    URL.revokeObjectURL(url)
  }
  objectUrls.clear()
}

var getMimeType = function(fileName) {
  let extension = fileName.match(/\.([a-zA-Z0-9]+)$/)
  return extension != null ? (mimeTypes[extension[1].toLowerCase()] || null) : null
}

var createObjectUrl = function(data, fileName) {
  let type = getMimeType(fileName)
  let blob
  if(data instanceof Blob) {
    blob = (type != null && !data.type) ? new Blob([data], { type: type }) : data
  } else {
    blob = type != null ? new Blob([data], { type: type }) : new Blob([data])
  }
  let url = URL.createObjectURL(blob)
  objectUrls.add(url)
  return url
}

var getBaseName = function(fileName) {
  return fileName.split(/[\\/]/).pop().toLowerCase()
}

var getStem = function(fileName) {
  let baseName = getBaseName(fileName)
  let dot = baseName.lastIndexOf('.')
  return dot > 0 ? baseName.substring(0, dot) : baseName
}

var getExtension = function(fileName) {
  let match = fileName.match(/\.([a-zA-Z0-9]+)$/)
  return match != null ? match[1].toLowerCase() : null
}

var addNeededFile = function(fileName, neededFiles) {
  if(fileName == null) return
  neededFiles.add(getBaseName(fileName))
  neededFiles.add(getStem(fileName))
}

var isNeededFile = function(fileName, neededFiles) {
  return neededFiles.has(getBaseName(fileName)) || neededFiles.has(getStem(fileName))
}

var indexZipEntries = function(entries) {
  let index = {
    exact: new Map(),
    baseNames: new Map(),
    stems: new Map(),
  }
  for(let entry of entries) {
    let fileName = entry.name
    let normalizedName = fileName.replace(/\\/g, '/').toLowerCase()
    if(!index.exact.has(normalizedName))
      index.exact.set(normalizedName, entry)
    let baseName = getBaseName(fileName)
    if(!index.baseNames.has(baseName))
      index.baseNames.set(baseName, entry)
    let stem = getStem(fileName)
    if(!index.stems.has(stem))
      index.stems.set(stem, entry)
  }
  return index
}

var findEntryInZip = function(fileName, zipIndex) {
  if(fileName == null) return null
  let normalizedName = fileName.replace(/\\/g, '/').toLowerCase()
  return zipIndex.exact.get(normalizedName)
    || zipIndex.baseNames.get(getBaseName(fileName))
    || zipIndex.stems.get(getStem(fileName))
    || null
}

var freezeDifficulties = function(difficulties) {
  for(let difficulty of difficulties) {
    let beatmap = difficulty.beatmap
    if(beatmap != null) {
      if(Array.isArray(beatmap.notes)) {
        for(let note of beatmap.notes) {
          if(!Object.isFrozen(note))
            Object.freeze(note)
        }
        Object.freeze(beatmap.notes)
      }
      for(let field of ['timingPoints', 'timeSounds', 'hitSoundsFilenames']) {
        if(Array.isArray(beatmap[field]))
          Object.freeze(beatmap[field])
      }
      Object.freeze(beatmap)
    }
    if(!difficulty.lazyMedia) {
      if(difficulty.hitSounds != null && !Object.isFrozen(difficulty.hitSounds))
        Object.freeze(difficulty.hitSounds)
      if(difficulty.hitSoundFormats != null && !Object.isFrozen(difficulty.hitSoundFormats))
        Object.freeze(difficulty.hitSoundFormats)
    }
  }
  return difficulties
}

var findFile = function(fileName, files) {
  if(fileName == null) return null
  let folder = files
  let actualFileName = fileName
  let path = fileName.split('\\')
  if(path.length == 1)
    path = fileName.split('/')
  if(path.length > 1) {
    for(let i = 0; i < path.length - 1; i++) {
      let directory = folder.find((file) => file.name.toLowerCase() == path[i].toLowerCase())
      if(directory == null) return null
      folder = directory.files
    }
    actualFileName = path[path.length - 1]
  }
  let file = folder.find((file) => file.name.toLowerCase() == actualFileName.toLowerCase())
  if(file != null) return file
  // try another file with same name but different extension
  return folder.find(
    (file) =>
    file.name.match(/\.[a-zA-Z0-9]+/) != null && actualFileName.match(/\.[a-zA-Z0-9]+/) != null
      ?
        file.name.substring(0, file.name.length - file.name.match(/\.[a-zA-Z0-9]+/)[0].length).toLowerCase()
        ==
        actualFileName.substring(0, actualFileName.length - actualFileName.match(/\.[a-zA-Z0-9]+/)[0].length).toLowerCase()
      :
      false
  )
}

var getFileEntriesFromDirectory = async function(directory) {
  var dirReader = directory.createReader();
  var allEntries = [];
  var numEntries = -1
  
  while(numEntries != allEntries.length) {
    numEntries = allEntries.length
    allEntries = allEntries.concat(await readDirectory(dirReader))
  }

  return allEntries;
}

var readDirectory = async function(reader) {
  return new Promise((resolve, reject) => {
    reader.readEntries((entries) => resolve(entries), (e) => reject(e))
  })
}

var readAllFileEntries = async function(fileEntries) {
  let entries = (fileEntries || []).filter(fileEntry => fileEntry != null)
  let results = await Promise.all(entries.map(async function(fileEntry) {
    if(fileEntry.isFile) {
      return await readFileEntry(fileEntry)
    } else if(fileEntry.isDirectory) {
      let children = await getFileEntriesFromDirectory(fileEntry)
      return { name: fileEntry.name, files: await readAllFileEntries(children) }
    }
    return null
  }))
  return results.filter(file => file != null)
}

var readFileEntry = async function(fileEntry) {
  return new Promise((resolve, reject) => {
    fileEntry.file((file) => resolve(file), (e) => reject(e))
  })
}

var readFileAsArrayBuffer = async function(file) {
  if(file && typeof file.arrayBuffer === 'function') {
    return await file.arrayBuffer()
  }
  return new Promise((resolve, reject) => {
      let fileReader = new FileReader();
      fileReader.onload = (e) => resolve(e.target.result);
      fileReader.onerror = (e) => reject(e.target.error.message);
      fileReader.readAsArrayBuffer(file);
  });
}

var processBeatmaniaFolder = async function(files) {
  var difficultyFiles = files.filter(file =>
    file.name.match(/\.(bms|bme|bml|pms)$/i) != null)
  let difficulties = []
  let hitSounds = {}
  let hitSoundFormats = {}
  let backgrounds = {}
  var enc = new TextDecoder('utf-8');
  let beatmaps = await Promise.all(difficultyFiles.map(async function(difficultyFile) {
    try {
      return BeatmaniaParser.parseContent(enc.decode(await readFileAsArrayBuffer(difficultyFile)), difficultyFile.name.match(/\.([a-zA-Z0-9]+)$/i)[1])
    } catch(err) {
      console.log(err)
      return null
    }
  }))
  for(let beatmap of beatmaps) {
    if(beatmap == null) continue
    let difficulty = await processDifficulty(files, beatmap, hitSounds, backgrounds, hitSoundFormats)
    if(difficulty)
      difficulties.push(difficulty)
  }
  return difficulties
}

var processStepmaniaFolder = async function(files) {
  var difficultyFiles = files.filter(file =>
    file.name.match(/\.(sm|ssc)$/i) != null)
  let difficulties = []
  let hitSounds = {}
  let hitSoundFormats = {}
  let backgrounds = {}
  var enc = new TextDecoder('utf-8');
  let parsed = await Promise.all(difficultyFiles.map(async function(difficultyFile) {
    try {
      return StepmaniaParser.parseContent(enc.decode(await readFileAsArrayBuffer(difficultyFile)))
    } catch(err) {
      console.log(err)
      return []
    }
  }))
  for(let beatmaps of parsed) {
    for(let beatmap of beatmaps) {
      let difficulty = await processDifficulty(files, beatmap, hitSounds, backgrounds, hitSoundFormats)
      if(difficulty)
        difficulties.push(difficulty)
    }
  }
  return difficulties
}

var processOsuFolder = async function(files) {
  var difficultyFiles = files.filter(file => file.name.match(/\.osu$/i) != null)
  let difficulties = []
  let hitSounds = {}
  let hitSoundFormats = {}
  let backgrounds = {}
  var enc = new TextDecoder('utf-8');
  let beatmaps = await Promise.all(difficultyFiles.map(async function(difficultyFile) {
    try {
      return OsuParser.parseContent(enc.decode(await readFileAsArrayBuffer(difficultyFile)))
    } catch(err) {
      console.log(err)
      return null
    }
  }))
  for(let beatmap of beatmaps) {
    if(beatmap == null) continue
    let difficulty = await processDifficulty(files, beatmap, hitSounds, backgrounds, hitSoundFormats)
    if(difficulty)
      difficulties.push(difficulty)
  }
  return difficulties
}

var processDifficulty = async function(files, beatmap, hitSounds, backgrounds, hitSoundFormats) {
    let image
    try {
      for(let hitSoundFilename of beatmap.hitSoundsFilenames) {
        if(hitSounds[hitSoundFilename]) continue
        let hitSoundFile = findFile(hitSoundFilename, files)
        if(hitSoundFile != null) {
          hitSounds[hitSoundFilename] = createObjectUrl(hitSoundFile, hitSoundFile.name)
          if(hitSoundFormats != null) {
            let format = getExtension(hitSoundFile.name)
            if(format != null) hitSoundFormats[hitSoundFilename] = format
          }
        }
      }
      if(beatmap.backgroundFilename != null) {
        if(backgrounds != null && backgrounds[beatmap.backgroundFilename] != null) {
          image = backgrounds[beatmap.backgroundFilename]
        } else {
          let imageFile = findFile(beatmap.backgroundFilename, files)
          if(imageFile != null) {
            image = createObjectUrl(imageFile, imageFile.name)
            if(backgrounds != null)
              backgrounds[beatmap.backgroundFilename] = image
          }
        }
      }
    } catch(err) {
      console.log(err)
      return null
    }
    return { beatmap: beatmap, image: image, hitSounds: hitSounds, hitSoundFormats: hitSoundFormats, starRating: 0 }
}

var processO2jamFolder = async function(files) {
  let ojnFile
  let ojmFile
  for(let file of files) {
    if(file.name.match(/\.ojn$/i) != null) {
      ojnFile = file
    }
    if(file.name.match(/\.ojm$/i) != null) {
      ojmFile = file
    }
  }
  let hitSounds = OJMParser.parseContent(await readFileAsArrayBuffer(ojmFile))
  let difficulties = OJNParser.parseContent(await readFileAsArrayBuffer(ojnFile), hitSounds)
  return difficulties
}

var processOsz = async function(file) {
  let entries
  try {
    entries = await readZipDirectory(file)
  } catch(err) {
    throw 'corruptosz'
  }

  // Read only the chart files first. Song audio, backgrounds and hitsounds are
  // extracted lazily from their own slices of the archive.
  let osuEntries = entries.filter(entry => /\.osu$/i.test(entry.name))
  if(osuEntries.length == 0) return []

  var enc = new TextDecoder('utf-8');
  let parsedBeatmaps = await Promise.all(osuEntries.map(async function(entry) {
    try {
      let data = await extractZipEntry(file, entry, false)
      return OsuParser.parseContent(enc.decode(data))
    } catch(err) {
      console.log(err)
      return null
    }
  }))
  let beatmaps = parsedBeatmaps.filter(beatmap => beatmap != null)
  if(beatmaps.length == 0) return []

  let neededFiles = new Set()
  for(let beatmap of beatmaps) {
    for(let hitSoundFilename of beatmap.hitSoundsFilenames)
      addNeededFile(hitSoundFilename, neededFiles)
    addNeededFile(beatmap.backgroundFilename, neededFiles)
  }

  let neededEntries = entries.filter(entry => isNeededFile(entry.name, neededFiles))
  let zipIndex = indexZipEntries(neededEntries)
  let entryUrls = new Map()
  let getEntryUrl = async function(entry) {
    let url = entryUrls.get(entry)
    if(url != null) return url
    let blob = await extractZipEntry(file, entry, true, getMimeType(entry.name))
    url = createObjectUrl(blob, entry.name)
    entryUrls.set(entry, url)
    return url
  }

  let difficulties = []
  for(let beatmap of beatmaps) {
    let hitSoundEntries = beatmap.hitSoundsFilenames.map(function(name) {
      return { name: name, entry: findEntryInZip(name, zipIndex) }
    })
    let backgroundEntry = beatmap.backgroundFilename != null
      ? findEntryInZip(beatmap.backgroundFilename, zipIndex)
      : null
    let difficulty = {
      beatmap: beatmap,
      image: null,
      hitSounds: {},
      hitSoundFormats: {},
      starRating: 0,
      lazyMedia: true,
      _imagePromise: null,
      _mediaPromise: null,
    }
    difficulty.loadImage = function() {
      if(difficulty.image != null) return Promise.resolve(difficulty.image)
      if(difficulty._imagePromise == null) {
        difficulty._imagePromise = (async function() {
          if(backgroundEntry != null) {
            try {
              difficulty.image = await getEntryUrl(backgroundEntry)
            } catch(err) {
              console.log(err)
            }
          }
          return difficulty.image
        })()
      }
      return difficulty._imagePromise
    }
    difficulty.loadMedia = function() {
      if(difficulty._mediaPromise == null) {
        difficulty._mediaPromise = (async function() {
          await difficulty.loadImage()
          for(let item of hitSoundEntries) {
            if(item.entry == null || difficulty.hitSounds[item.name] != null) continue
            try {
              let url = await getEntryUrl(item.entry)
              difficulty.hitSounds[item.name] = url
              let format = getExtension(item.entry.name)
              if(format != null) difficulty.hitSoundFormats[item.name] = format
            } catch(err) {
              console.log(err)
            }
          }
          return difficulty
        })()
      }
      return difficulty._mediaPromise
    }
    difficulties.push(difficulty)
  }
  return difficulties
}

export default {
  releaseObjectUrls,
  async parseFiles(items) {
    let files = []
    items = Array.isArray(items) ? items.filter(item => item != null) : []
    if(items.length == 0) return files
    releaseObjectUrls()
    if(items.length == 1 && items[0].isDirectory) {
      let fileEntries = await getFileEntriesFromDirectory(items[0]);
      files = await readAllFileEntries(fileEntries)
    } else {
      files = await readAllFileEntries(items)
    }
    for(let file of files) {
      let extension = file.name.match(/\.([a-zA-Z0-9]+)$/i)
      if(extension == null) continue
      switch(extension[1].toLowerCase()) {
        case 'osz':
          return freezeDifficulties(await processOsz(file))
        case 'osu':
          return freezeDifficulties(await processOsuFolder(files))
        case 'ojn':
          return freezeDifficulties(await processO2jamFolder(files))
        case 'bms':
        case 'bme':
        case 'bml':
        case 'pms':
          return freezeDifficulties(await processBeatmaniaFolder(files))
        case 'sm':
        case 'ssc':
          return freezeDifficulties(await processStepmaniaFolder(files))
      }
    }
    throw 'invalidformat';
  }
}