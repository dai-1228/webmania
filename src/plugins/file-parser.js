import OsuParser from '../plugins/osu-parser'
import OJNParser from '../plugins/ojn-parser'
import OJMParser from '../plugins/ojm-parser'
import BeatmaniaParser from '../plugins/beatmania-parser'
import StepmaniaParser from '../plugins/stepmania-parser'
import * as fflate from 'fflate';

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

var createObjectUrl = function(data, fileName) {
  let blob
  if(data instanceof Blob) {
    blob = data
  } else {
    let extension = fileName.match(/\.([a-zA-Z0-9]+)$/)
    let type = extension != null ? mimeTypes[extension[1].toLowerCase()] : null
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

var indexZip = function(zipContent) {
  let index = {
    exact: new Map(),
    baseNames: new Map(),
    stems: new Map(),
  }
  for(let fileName of Object.keys(zipContent)) {
    let normalizedName = fileName.replace(/\\/g, '/').toLowerCase()
    if(!index.exact.has(normalizedName))
      index.exact.set(normalizedName, fileName)
    let baseName = getBaseName(fileName)
    if(!index.baseNames.has(baseName))
      index.baseNames.set(baseName, fileName)
    let stem = getStem(fileName)
    if(!index.stems.has(stem))
      index.stems.set(stem, fileName)
  }
  return index
}

var findFileInZip = function(fileName, zipIndex) {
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
    if(difficulty.hitSounds != null && !Object.isFrozen(difficulty.hitSounds))
      Object.freeze(difficulty.hitSounds)
    if(difficulty.hitSoundFormats != null && !Object.isFrozen(difficulty.hitSoundFormats))
      Object.freeze(difficulty.hitSoundFormats)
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
  let files = []
  for(let fileEntry of fileEntries) {
    if(fileEntry == null) continue
    if(fileEntry.isFile) {
      files.push(await readFileEntry(fileEntry))
    } else if(fileEntry.isDirectory) {
      let fileEntries = await getFileEntriesFromDirectory(fileEntry);
      files.push({ name: fileEntry.name, files: await readAllFileEntries(fileEntries) })
    }
  }
  return files
}

var readFileEntry = async function(fileEntry) {
  return new Promise((resolve, reject) => {
    fileEntry.file((file) => resolve(file), (e) => reject(e))
  })
}

var readFileAsArrayBuffer = async function(file) {
  return new Promise((resolve, reject) => {
      let fileReader = new FileReader();
      fileReader.onload = (e) => resolve(e.target.result);
      fileReader.onerror = (e) => reject(e.target.error.message);
      fileReader.readAsArrayBuffer(file);
  });
}

var unzipFile = async function(zip, filter) {
  return new Promise((resolve, reject) => {
      let options = filter == null ? {} : { filter: filter }
      fflate.unzip(new Uint8Array(zip), options, (err, unzipped) => !err ? resolve(unzipped) : reject(err));
  });
}

var processBeatmaniaFolder = async function(files) {
  var difficultyFiles = []
  for(let file of files) {
    if(file.name.match(/\.bms$/i) != null || file.name.match(/\.bme$/i) != null || file.name.match(/\.bml$/i) != null || file.name.match(/\.pms$/i) != null) {
      difficultyFiles.push(file)
    }
  }
  let difficulties = []
  let hitSounds = {}
  let hitSoundFormats = {}
  let backgrounds = {}
  var enc = new TextDecoder('utf-8');
  for(var difficultyFile of difficultyFiles) {
    let beatmap = BeatmaniaParser.parseContent(enc.decode(await readFileAsArrayBuffer(difficultyFile)), difficultyFile.name.match(/\.([a-zA-Z0-9]+)$/i)[1])
    if(beatmap == null) continue
    let difficulty = await processDifficulty(files, beatmap, hitSounds, backgrounds, hitSoundFormats)
    if(difficulty)
      difficulties.push(difficulty)
  }
  return difficulties
}

var processStepmaniaFolder = async function(files) {
  var difficultyFiles = []
  for(let file of files) {
    if(file.name.match(/\.sm$/i) != null || file.name.match(/\.ssc$/i) != null) {
      difficultyFiles.push(file)
    }
  }
  let difficulties = []
  let hitSounds = {}
  let hitSoundFormats = {}
  let backgrounds = {}
  var enc = new TextDecoder('utf-8');
  for(var difficultyFile of difficultyFiles) {
    let beatmaps
    try {
    beatmaps = StepmaniaParser.parseContent(enc.decode(await readFileAsArrayBuffer(difficultyFile)))
    } catch(err) {
      console.log(err)
    }
    for(let beatmap of beatmaps) {
      let difficulty = await processDifficulty(files, beatmap, hitSounds, backgrounds, hitSoundFormats)
      if(difficulty)
        difficulties.push(difficulty)
    }
  }
  return difficulties
}

var processOsuFolder = async function(files) {
  var difficultyFiles = []
  for(let file of files) {
    if(file.name.match(/\.osu$/i) != null) {
      difficultyFiles.push(file)
    }
  }
  let difficulties = []
  let hitSounds = {}
  let hitSoundFormats = {}
  let backgrounds = {}
  var enc = new TextDecoder('utf-8');
  for(var difficultyFile of difficultyFiles) {
    let beatmap = OsuParser.parseContent(enc.decode(await readFileAsArrayBuffer(difficultyFile)))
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
  let zipFile
  try {
    zipFile = await readFileAsArrayBuffer(file)
  } catch(err) {
    throw 'corruptosz'
  }

  // Only decompress the chart files first. The rest of the archive (song,
  // hitsounds, backgrounds) can be far larger and is filtered below.
  let difficultyFiles
  try {
    difficultyFiles = await unzipFile(zipFile, (entry) => /\.osu$/i.test(entry.name))
  } catch(err) {
    throw 'corruptosz'
  }

  let beatmaps = []
  var enc = new TextDecoder('utf-8');
  for(let filename of Object.keys(difficultyFiles)) {
    let beatmap = OsuParser.parseContent(enc.decode(difficultyFiles[filename]))
    if(beatmap != null)
      beatmaps.push(beatmap)
  }
  if(beatmaps.length == 0) return []

  let neededFiles = new Set()
  for(let beatmap of beatmaps) {
    for(let hitSoundFilename of beatmap.hitSoundsFilenames)
      addNeededFile(hitSoundFilename, neededFiles)
    addNeededFile(beatmap.backgroundFilename, neededFiles)
  }

  let zipContent
  try {
    zipContent = await unzipFile(zipFile, (entry) => isNeededFile(entry.name, neededFiles))
  } catch(err) {
    throw 'corruptosz'
  }

  let zipIndex = indexZip(zipContent)
  let difficulties = []
  let hitSounds = {}
  let hitSoundFormats = {}
  let backgrounds = {}
  let createdUrls = 0
  for(let beatmap of beatmaps) {
    let image
    try {
      for(let hitSoundFilename of beatmap.hitSoundsFilenames) {
        if(hitSounds[hitSoundFilename]) continue
        let hitSoundFile = findFileInZip(hitSoundFilename, zipIndex)
        if(hitSoundFile != null) {
          hitSounds[hitSoundFilename] = createObjectUrl(zipContent[hitSoundFile], hitSoundFile)
          let format = getExtension(hitSoundFile)
          if(format != null) hitSoundFormats[hitSoundFilename] = format
          createdUrls++
        }
      }
      if(beatmap.backgroundFilename != null) {
        if(backgrounds[beatmap.backgroundFilename] != null) {
          image = backgrounds[beatmap.backgroundFilename]
        } else {
          let imageFile = findFileInZip(beatmap.backgroundFilename, zipIndex)
          if(imageFile != null) {
            image = createObjectUrl(zipContent[imageFile], imageFile)
            backgrounds[beatmap.backgroundFilename] = image
            createdUrls++
          }
        }
      }
      if(createdUrls >= 16 && createdUrls % 16 == 0) {
        await new Promise((resolve) => setTimeout(resolve, 0))
      }
    } catch(err) {
      console.log(err)
      continue
    }
    difficulties.push({ beatmap: beatmap, image: image, hitSounds: hitSounds, hitSoundFormats: hitSoundFormats, starRating: 0 })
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
      switch(extension[1]) {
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