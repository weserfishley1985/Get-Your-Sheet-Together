// Browser-local, lazy decoder for classic TIFF strips. Only read tags needed to
// render sheets. Never follow metadata links, file names or external resources.
const maxBytes = 64 * 1024 * 1024;
const invalid = () => { throw new Error('Damaged or incomplete TIFF. Re-export the sheets to PDF or PNG.'); };
const unsupported = feature => { throw new Error('Unsupported TIFF ' + feature + '. Export a strip-based TIFF, PDF or PNG.'); };

export function openTiff(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 8) invalid();
  if (bytes.length > maxBytes) throw new Error('TIFF exceeds 64 MiB. Split it into smaller files.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const little = view.getUint16(0) === 0x4949;
  if (!little && view.getUint16(0) !== 0x4d4d) invalid();
  const u16 = off => view.getUint16(off, little);
  const u32 = off => view.getUint32(off, little);
  if (u16(2) === 43) unsupported('format (BigTIFF)');
  if (u16(2) !== 42) invalid();
  const check = (off, count) => {
    if (off < 8 || off + count > bytes.length) invalid();
  };
  const seen = new Set(), pages = [];
  let off = u32(4), pixels = 0, compressed = 0;
  while (off) {
    if (seen.has(off)) invalid();
    seen.add(off);
    if (seen.size > 64) throw new Error('Too many TIFF directories. Split the document.');
    check(off, 2);
    const fields = new Map(), count = u16(off);
    if (!count || count > 1024) invalid();
    check(off + 2, 12 * count + 4);
    for (let i = 0, p = off + 2; i < count; i++, p += 12) {
      const tag = u16(p);
      if (fields.has(tag)) invalid();
      fields.set(tag, p);
    }
    off = u32(off + 2 + 12 * count);
    function values(tag, maxCount) {
      const p = fields.get(tag);
      if (!p) invalid();
      const size = [0, 1, 0, 2, 4][u16(p + 2)], n = u32(p + 4);
      if (!size || !n || n > maxCount) invalid();
      const start = size * n <= 4 ? p + 8 : u32(p + 8);
      check(start, size * n);
      const read = size === 1 ? i => bytes[i] : size === 2 ? u16 : u32;
      return Array.from({length:n}, (_, i) => read(start + i * size));
    }
    function value(tag, fallback) {
      return !fields.has(tag) && fallback !== undefined ? fallback : values(tag, 1)[0];
    }
    if ((value(254, 0) & 5) || value(255, 1) === 2) continue; // thumbnail or mask
    if (fields.has(324)) unsupported('tiles');
    const w = value(256), h = value(257);
    if (!w || !h) invalid();
    if (w > 16384 || h > 16384 || w * h > 40000000)
      throw new Error('TIFF page exceeds 40 megapixels or 16,384 pixels per side. Reduce its resolution.');
    pixels += w * h;
    if (pages.length >= 32 || pixels > 200000000)
      throw new Error('TIFF exceeds 32 sheets or 200 megapixels. Split the document.');
    const samples = value(277, 1), photo = value(262);
    const depths = fields.has(258) ? values(258, 4) : [1], bits = depths[0];
    const orientation = value(274, 1), order = value(266, 1), predictor = value(317, 1);
    const compression = value(259, 1), fax = compression >= 2 && compression <= 4;
    const faxOptions = compression === 3 ? value(292, 0) : compression === 4 ? value(293, 0) : 0;
    if (![1,2,3,4,5,8,32946,32773].includes(compression)) unsupported('compression ' + compression);
    if (orientation < 1 || orientation > 8 || ![1,2].includes(order)) invalid();
    if (value(284, 1) !== 1) unsupported('separate color planes');
    if (fields.has(339) && values(339, 4).some(type => type !== 1)) unsupported('sample type');
    if (![1,2,4,8,16].includes(bits) || depths.some(d => d !== bits) ||
        (depths.length !== 1 && depths.length !== samples)) unsupported('bit depth');
    if (photo > 3 || (photo === 3 && (bits > 8 || samples !== 1)) ||
        (photo === 2 && (bits < 8 || ![3,4].includes(samples))) ||
        (photo < 2 && samples !== 1 && !(bits >= 8 && samples === 2))) unsupported('color format');
    if (fax && (bits !== 1 || samples !== 1 || photo > 1 || (faxOptions & ~(compression === 3 ? 5 : 0))))
      unsupported('fax options');
    if (order === 2 && !fax && compression !== 1) unsupported('reversed compressed bytes');
    if (predictor !== 1 && !(predictor === 2 && bits >= 8)) unsupported('predictor');
    const alpha = samples === 4 || samples === 2 ? value(338, 0) : 0;
    if (alpha > 2) unsupported('extra samples');
    const palette = photo === 3 ? values(320, 3 << bits) : null;
    if (palette && palette.length !== (3 << bits)) invalid();
    const rows = value(278, h);
    if (!rows) invalid();
    const strips = Math.ceil(h / rows), offsets = values(273, strips), lengths = values(279, strips);
    if (offsets.length !== strips || lengths.length !== strips) invalid();
    const stride = Math.ceil(w * bits * samples / 8);
    for (let i = 0; i < strips; i++) {
      check(offsets[i], lengths[i]);
      const decoded = Math.min(rows, h - i * rows) * stride;
      if (!lengths[i] || (compression === 1 && lengths[i] !== decoded)) invalid();
      compressed += lengths[i];
      if (compressed > maxBytes || decoded > maxBytes)
        throw new Error('TIFF data exceeds 64 MiB per strip or file. Reduce its resolution.');
    }
    const width = orientation >= 5 ? h : w, height = orientation >= 5 ? w : h;
    const dx = [0, 1, -1, -1, 1, h, h, -h, -h][orientation];
    const dy = [0, w, w, -w, -w, 1, -1, -1, 1][orientation];
    const origin = (dx < 0 ? -(w - 1) * dx : 0) + (dy < 0 ? -(h - 1) * dy : 0);
    async function decode() {
      const data = new Uint8ClampedArray(width * height * 4);
      for (let i = 0; i < strips; i++) {
        const first = i * rows, lines = Math.min(rows, h - first);
        let src = bytes.subarray(offsets[i], offsets[i] + lengths[i]);
        if (order === 2) src = src.map(reverseByte);
        const raw = fax ? decodeFax(src, w, lines, stride, compression, faxOptions)
                        : await unpackStrip(src, stride * lines, compression);
        if (predictor === 2) restoreDifferences(raw, stride, samples, bits, little);
        const size = bits === 16 ? 2 : 1, mask = (1 << bits) - 1;
        for (let row = 0; row < lines; row++) {
          const base = origin + (first + row) * dy;
          for (let x = 0; x < w; x++) {
            const k = 4 * (base + x * dx);
            const p = row * stride + ((x * bits * samples) >> 3) + (bits === 16 && little ? 1 : 0);
            const v = bits < 8 ? (raw[p] >> (8 - bits - (x * bits & 7))) & mask : raw[p];
            if (photo === 3) {
              for (let c = 0; c < 3; c++) data[k+c] = palette[v + (c << bits)] >>> 8;
            } else if (photo === 2) {
              data[k] = v;
              data[k+1] = raw[p+size];
              data[k+2] = raw[p+2*size];
            } else {
              const gray = bits < 8 ? v * 255 / mask : v;
              data[k] = data[k+1] = data[k+2] = photo ? gray : 255 - gray;
            }
            const a = alpha ? raw[p + (samples-1) * size] : 255;
            data[k+3] = a;
            if (alpha === 1 && a > 0 && a < 255)
              for (let c = 0; c < 3; c++) data[k+c] *= 255 / a;
          }
        }
      }
      return {width,height,data};
    }
    pages.push({width,height,decode});
  }
  if (!pages.length) invalid();
  return pages;
}

function reverseByte(n) {
  n = ((n & 85) << 1) | ((n >> 1) & 85);
  n = ((n & 51) << 2) | ((n >> 2) & 51);
  return (n << 4) | (n >> 4);
}

function restoreDifferences(raw, stride, samples, bits, little) {
  const view = new DataView(raw.buffer, raw.byteOffset, raw.length);
  const step = bits / 8, gap = samples * step;
  for (let row = 0; row < raw.length; row += stride) {
    for (let i = row + gap; i < row + stride; i += step) {
      if (step === 1) raw[i] += raw[i-gap];
      else view.setUint16(i, view.getUint16(i,little) + view.getUint16(i-gap,little), little);
    }
  }
}

async function unpackStrip(src, size, compression) {
  if (compression === 1) return new Uint8Array(src);
  const out = new Uint8Array(size);
  let pos = 0;
  if (compression === 32773) { // PackBits
    for (let i = 0; i < src.length;) {
      const code = src[i++];
      if (code === 128) continue;
      const n = code < 128 ? code + 1 : 257 - code;
      if (pos + n > size || i + (code < 128 ? n : 1) > src.length) invalid();
      if (code < 128) {
        out.set(src.subarray(i,i+n), pos);
        i += n;
      } else out.fill(src[i++], pos, pos+n);
      pos += n;
    }
  } else if (compression === 5) {
    pos = decodeLzw(src, out);
  } else {
    if (typeof DecompressionStream === 'undefined') unsupported('Deflate in this browser');
    const reader = new Blob([src]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
    try {
      while (true) {
        const {value,done} = await reader.read();
        if (done) break;
        if (pos + value.length > size) invalid();
        out.set(value, pos);
        pos += value.length;
      }
    } catch {
      await reader.cancel().catch(() => {});
      invalid();
    }
  }
  if (pos !== size) invalid();
  return out;
}

// TIFF uses MSB-first codes and increases the dictionary width one code early.
// Prefix links always point backwards. Both storage and output are bounded.
function decodeLzw(src, out) {
  const prefix = new Uint16Array(4096), suffix = new Uint8Array(4096), stack = new Uint8Array(4096);
  let bit = 0, width = 9, next = 258, prev = -1, first = 0, pos = 0;
  while (bit + width <= src.length * 8) {
    const i = bit >> 3;
    const window = (src[i] << 16) | (src[i+1] << 8) | src[i+2];
    const code = (window >>> (24 - width - (bit & 7))) & ((1 << width) - 1);
    bit += width;
    if (code === 257) return pos;
    if (code === 256) { width = 9; next = 258; prev = -1; continue; }
    if (code > next || (prev === -1 && code >= 256)) invalid();
    let current = code, n = 0;
    if (code === next) { stack[n++] = first; current = prev; }
    while (current > 255) {
      stack[n++] = suffix[current];
      current = prefix[current];
    }
    first = current;
    if (pos + n >= out.length) invalid();
    out[pos++] = first;
    while (n > 0) out[pos++] = stack[--n];
    if (prev !== -1 && next < 4096) {
      prefix[next] = prev;
      suffix[next++] = first;
      if (width < 12 && next === (1 << width) - 1) width++;
    }
    prev = code;
  }
  invalid();
}

// ITU-T T.4, tables 3a/3b and 5. A leading 1 distinguishes codes with
// different lengths. Each color has runs 0..63 then multiples of 64.
function faxTable(codes) {
  const table = new Int16Array(1 << 14).fill(-1);
  const shared = '00000001000 00000001100 00000001101 000000010010 000000010011 000000010100 ' +
    '000000010101 000000010110 000000010111 000000011100 000000011101 000000011110 000000011111';
  (codes + ' ' + shared).split(' ').forEach((bits, i) => {
    table[parseInt('1' + bits, 2)] = i < 64 ? i : (i - 63) * 64;
  });
  return table;
}
const white = faxTable(
  '00110101 000111 0111 1000 1011 1100 1110 1111 ' +
  '10011 10100 00111 01000 001000 000011 110100 110101 ' +
  '101010 101011 0100111 0001100 0001000 0010111 0000011 0000100 ' +
  '0101000 0101011 0010011 0100100 0011000 00000010 00000011 00011010 ' +
  '00011011 00010010 00010011 00010100 00010101 00010110 00010111 00101000 ' +
  '00101001 00101010 00101011 00101100 00101101 00000100 00000101 00001010 ' +
  '00001011 01010010 01010011 01010100 01010101 00100100 00100101 01011000 ' +
  '01011001 01011010 01011011 01001010 01001011 00110010 00110011 00110100 ' +
  '11011 10010 010111 0110111 00110110 00110111 01100100 01100101 ' +
  '01101000 01100111 011001100 011001101 011010010 011010011 011010100 011010101 ' +
  '011010110 011010111 011011000 011011001 011011010 011011011 010011000 010011001 ' +
  '010011010 011000 010011011');
const black = faxTable(
  '0000110111 010 11 10 011 0011 0010 00011 ' +
  '000101 000100 0000100 0000101 0000111 00000100 00000111 000011000 ' +
  '0000010111 0000011000 0000001000 00001100111 00001101000 00001101100 00000110111 00000101000 ' +
  '00000010111 00000011000 000011001010 000011001011 000011001100 000011001101 000001101000 000001101001 ' +
  '000001101010 000001101011 000011010010 000011010011 000011010100 000011010101 000011010110 000011010111 ' +
  '000001101100 000001101101 000011011010 000011011011 000001010100 000001010101 000001010110 000001010111 ' +
  '000001100100 000001100101 000001010010 000001010011 000000100100 000000110111 000000111000 000000100111 ' +
  '000000101000 000001011000 000001011001 000000101011 000000101100 000001011010 000001100110 000001100111 ' +
  '0000001111 000011001000 000011001001 000001011011 000000110011 000000110100 000000110101 0000001101100 ' +
  '0000001101101 0000001001010 0000001001011 0000001001100 0000001001101 0000001110010 0000001110011 0000001110100 ' +
  '0000001110101 0000001110110 0000001110111 0000001010010 0000001010011 0000001010100 0000001010101 0000001011010 ' +
  '0000001011011 0000001100100 0000001100101');

function decodeFax(src, width, rows, stride, kind, options) {
  const out = new Uint8Array(rows * stride);
  let bit = 0, reference = new Uint16Array(width + 2), line = new Uint16Array(width + 2);
  let count = 0, x, color, changes, offset;
  function read() {
    if (bit >= src.length * 8) invalid();
    return (src[bit >> 3] >>> (7 - (bit++ & 7))) & 1;
  }
  function paint(end, flip) {
    if (end < x || end > width || (end === x && x < width && (x || color || !flip))) invalid();
    if (color) for (let p = x; p < end; p++) out[offset + (p >> 3)] |= 128 >> (p & 7);
    x = end;
    if (flip) {
      if (x < width) line[changes++] = x;
      color ^= 1;
    }
  }
  function run() {
    const table = color ? black : white;
    let n = 0, value;
    do {
      let code = 1;
      do {
        if (code >= 8192) invalid();
        code = code * 2 + read();
        value = table[code];
      } while (value < 0);
      n += value;
      if (n > width - x) invalid();
    } while (value >= 64);
    paint(x + n, true);
  }
  for (let row = 0; row < rows; row++) {
    x = color = changes = 0;
    offset = row * stride;
    let twoD = kind === 4, ref = 0;
    if (kind === 3) {
      let zeros = 0;
      while (!read()) if (++zeros > 64) invalid();
      if (zeros < 11) invalid();
      twoD = !!(options & 1) && !read();
    }
    while (x < width) {
      if (!twoD) { run(); continue; }
      // Find the next transition in the row above going into the opposite color.
      while (ref < count && (x || changes) && reference[ref] <= x) ref++;
      const j = ref + ((ref & 1) ^ color);
      const b1 = j < count ? reference[j] : width;
      let zeros = 0;
      while (!read()) if (++zeros > 5) invalid();
      if (zeros === 2) { run(); run(); } // horizontal
      else if (zeros === 3) paint(j+1 < count ? reference[j+1] : width, false); // pass
      else {
        const delta = zeros === 0 ? 0 : (zeros === 1 ? 1 : zeros-2) * (read() ? 1 : -1);
        paint(b1 + delta, true);
      }
    }
    if (kind === 2) bit = (bit + 7) & ~7;
    [reference,line] = [line,reference];
    count = changes;
  }
  return out;
}
