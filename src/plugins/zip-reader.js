'use strict';

import * as fflate from 'fflate';

// Minimal ZIP reader that works on File/Blob slices. It reads only the central
// directory and the entries that are actually needed, so large .osz archives
// never have to be loaded into memory as a whole.

const STREAM_THRESHOLD = 32 * 1024 * 1024;
const READ_CHUNK = 1024 * 1024;

function u16(a, i) {
  return a[i] | (a[i + 1] << 8);
}

function u32(a, i) {
  return (a[i] | (a[i + 1] << 8) | (a[i + 2] << 16) | (a[i + 3] << 24)) >>> 0;
}

function u64(a, i) {
  return u32(a, i) + u32(a, i + 4) * 4294967296;
}

async function readSlice(file, start, end) {
  return new Uint8Array(await file.slice(start, end).arrayBuffer());
}

function parseZip64Extra(extra, entry) {
  let pos = 0;
  while (pos + 4 <= extra.length) {
    const id = u16(extra, pos);
    const size = u16(extra, pos + 2);
    pos += 4;
    if (pos + size > extra.length) break;
    if (id === 0x0001) {
      let p = pos;
      if (entry.uncompressedSize === 0xFFFFFFFF && p + 8 <= pos + size) {
        entry.uncompressedSize = u64(extra, p);
        p += 8;
      }
      if (entry.compressedSize === 0xFFFFFFFF && p + 8 <= pos + size) {
        entry.compressedSize = u64(extra, p);
        p += 8;
      }
      if (entry.localHeaderOffset === 0xFFFFFFFF && p + 8 <= pos + size) {
        entry.localHeaderOffset = u64(extra, p);
        p += 8;
      }
    }
    pos += size;
  }
}

export async function readZipDirectory(file) {
  if (!file || file.size < 22) throw new Error('invalid-zip');
  const tailStart = Math.max(0, file.size - 65557);
  const tail = await readSlice(file, tailStart, file.size);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (u32(tail, i) !== 0x06054b50) continue;
    const commentLen = u16(tail, i + 20);
    if (i + 22 + commentLen === tail.length) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) {
    for (let i = tail.length - 22; i >= 0; i--) {
      if (u32(tail, i) === 0x06054b50) {
        eocd = i;
        break;
      }
    }
  }
  if (eocd < 0) throw new Error('invalid-zip');

  let totalEntries = u16(tail, eocd + 10);
  let cdSize = u32(tail, eocd + 12);
  let cdOffset = u32(tail, eocd + 16);
  const eocdOffset = tailStart + eocd;

  if (totalEntries === 0xFFFF || cdSize === 0xFFFFFFFF || cdOffset === 0xFFFFFFFF) {
    if (eocdOffset >= 20) {
      const locator = await readSlice(file, eocdOffset - 20, eocdOffset);
      if (u32(locator, 0) === 0x07064b50) {
        const zip64Offset = u64(locator, 8);
        if (zip64Offset + 56 <= file.size) {
          const z = await readSlice(file, zip64Offset, zip64Offset + 56);
          if (u32(z, 0) === 0x06064b50) {
            totalEntries = u64(z, 32);
            cdSize = u64(z, 40);
            cdOffset = u64(z, 48);
          }
        }
      }
    }
  }

  if (cdSize === 0 || totalEntries === 0) return [];
  if (cdOffset + cdSize > file.size) throw new Error('invalid-zip');

  const cd = await readSlice(file, cdOffset, cdOffset + cdSize);
  const decoder = new TextDecoder('utf-8');
  const entries = [];
  let offset = 0;
  for (let count = 0; count < totalEntries && offset + 46 <= cd.length; count++) {
    if (u32(cd, offset) !== 0x02014b50) throw new Error('invalid-zip');
    const flags = u16(cd, offset + 8);
    const compression = u16(cd, offset + 10);
    const nameLen = u16(cd, offset + 28);
    const extraLen = u16(cd, offset + 30);
    const commentLen = u16(cd, offset + 32);
    const entry = {
      flags,
      compression,
      compressedSize: u32(cd, offset + 20),
      uncompressedSize: u32(cd, offset + 24),
      localHeaderOffset: u32(cd, offset + 42),
      name: '',
    };
    const nameStart = offset + 46;
    if (nameStart + nameLen > cd.length) throw new Error('invalid-zip');
    entry.name = decoder.decode(cd.subarray(nameStart, nameStart + nameLen));
    const extraStart = nameStart + nameLen;
    if (extraLen > 0 && extraStart + extraLen <= cd.length) {
      parseZip64Extra(cd.subarray(extraStart, extraStart + extraLen), entry);
    }
    entries.push(entry);
    offset = extraStart + extraLen + commentLen;
  }
  return entries;
}

async function inflateToBlob(file, dataStart, compressedSize, mimeType) {
  const parts = [];
  const inflate = new fflate.Inflate((chunk) => {
    if (chunk && chunk.length) parts.push(chunk.slice());
  });
  let offset = 0;
  while (offset < compressedSize) {
    const end = Math.min(compressedSize, offset + READ_CHUNK);
    const compressed = await readSlice(file, dataStart + offset, dataStart + end);
    inflate.push(compressed, end >= compressedSize);
    offset = end;
  }
  if (compressedSize === 0) inflate.push(new Uint8Array(0), true);
  return new Blob(parts, mimeType ? { type: mimeType } : undefined);
}

export async function extractZipEntry(file, entry, asBlob, mimeType) {
  const header = await readSlice(file, entry.localHeaderOffset, entry.localHeaderOffset + 30);
  if (header.length < 30 || u32(header, 0) !== 0x04034b50) {
    throw new Error('invalid-zip');
  }
  const nameLen = u16(header, 26);
  const extraLen = u16(header, 28);
  const dataStart = entry.localHeaderOffset + 30 + nameLen + extraLen;

  if (entry.compression === 0) {
    const slice = file.slice(dataStart, dataStart + entry.compressedSize);
    if (asBlob) {
      return mimeType ? new Blob([slice], { type: mimeType }) : slice;
    }
    return new Uint8Array(await slice.arrayBuffer());
  }

  if (entry.compression !== 8) {
    throw new Error('unsupported-zip-compression');
  }

  if (entry.compressedSize === 0 && entry.uncompressedSize === 0) {
    return asBlob ? new Blob([], mimeType ? { type: mimeType } : undefined) : new Uint8Array(0);
  }

  if (asBlob && entry.uncompressedSize > STREAM_THRESHOLD) {
    return await inflateToBlob(file, dataStart, entry.compressedSize, mimeType);
  }

  const compressed = await readSlice(file, dataStart, dataStart + entry.compressedSize);
  let out;
  if (entry.uncompressedSize > 0 && entry.uncompressedSize <= 0x7FFFFFFF) {
    const outBuf = new Uint8Array(entry.uncompressedSize);
    out = fflate.inflateSync(compressed, { out: outBuf });
  } else {
    out = fflate.inflateSync(compressed);
  }

  if (asBlob) {
    return new Blob([out], mimeType ? { type: mimeType } : undefined);
  }
  return out;
}

export default {
  readZipDirectory,
  extractZipEntry,
};
