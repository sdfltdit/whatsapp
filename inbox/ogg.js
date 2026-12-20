// Turns a WebM/Opus voice recording (what Chrome, Edge and the Android app record) into an
// Ogg/Opus file, which is the only format WhatsApp plays as a voice note. The Opus audio is
// copied as it is, only the container changes, so there is no quality loss and no extra library.
// Returns null when the recording is not plain WebM/Opus, so the caller can send it another way.
(function () {
  'use strict';

  const ID = {
    EBML: 0x1a45dfa3, SEGMENT: 0x18538067, CLUSTER: 0x1f43b675, TRACKS: 0x1654ae6b,
    TRACK_ENTRY: 0xae, BLOCK_GROUP: 0xa0, SIMPLE_BLOCK: 0xa3, BLOCK: 0xa1,
    CODEC_ID: 0x86, CODEC_PRIVATE: 0x63a2, TRACK_NUMBER: 0xd7,
  };
  const CONTAINERS = new Set([ID.SEGMENT, ID.CLUSTER, ID.TRACKS, ID.TRACK_ENTRY, ID.BLOCK_GROUP]);

  function readId(b, p) {
    const first = b[p];
    let len = 1;
    while (len <= 4 && !(first & (0x80 >> (len - 1)))) len++;
    if (len > 4 || p + len > b.length) return null;
    let v = 0;
    for (let i = 0; i < len; i++) v = v * 256 + b[p + i];
    return { value: v, len };
  }

  function readSize(b, p) {
    const first = b[p];
    let len = 1;
    while (len <= 8 && !(first & (0x80 >> (len - 1)))) len++;
    if (len > 8 || p + len > b.length) return null;
    let v = first & (0xff >> len);
    let allOnes = v === (0xff >> len);
    for (let i = 1; i < len; i++) {
      v = v * 256 + b[p + i];
      if (b[p + i] !== 0xff) allOnes = false;
    }
    return { value: allOnes ? -1 : v, len };
  }

  // Walks the file once and collects the Opus header and every audio frame in order.
  function parseWebm(b) {
    let codecId = '';
    let opusHead = null;
    let audioTrack = 0;
    let trackNumber = 0;
    const frames = [];
    let p = 0;
    while (p < b.length) {
      const id = readId(b, p);
      if (!id) break;
      const size = readSize(b, p + id.len);
      if (!size) break;
      const start = p + id.len + size.len;
      if (CONTAINERS.has(id.value)) { p = start; continue; }
      if (size.value < 0) return null;
      const end = start + size.value;
      if (end > b.length) break;
      if (id.value === ID.TRACK_NUMBER) {
        trackNumber = 0;
        for (let i = start; i < end; i++) trackNumber = trackNumber * 256 + b[i];
      } else if (id.value === ID.CODEC_ID) {
        codecId = String.fromCharCode(...b.subarray(start, end));
        if (codecId === 'A_OPUS') audioTrack = trackNumber || 1;
      } else if (id.value === ID.CODEC_PRIVATE) {
        opusHead = b.slice(start, end);
      } else if (id.value === ID.SIMPLE_BLOCK || id.value === ID.BLOCK) {
        const track = readSize(b, start);
        if (!track) return null;
        const flags = b[start + track.len + 2];
        if (flags & 0x06) return null;
        if (!audioTrack || track.value === audioTrack) frames.push(b.subarray(start + track.len + 3, end));
      }
      p = end;
    }
    if (codecId !== 'A_OPUS' || !frames.length) return null;
    return { opusHead, frames };
  }

  // Samples (at 48 kHz) in one Opus packet, from its table-of-contents byte (RFC 6716, 3.1).
  function packetSamples(packet) {
    if (!packet.length) return 0;
    const toc = packet[0];
    const config = toc >> 3;
    let frameMs;
    if (config < 12) frameMs = [10, 20, 40, 60][config & 3];
    else if (config < 16) frameMs = [10, 20][config & 1];
    else frameMs = [2.5, 5, 10, 20][config & 3];
    const code = toc & 3;
    const count = code === 0 ? 1 : code === 3 ? (packet[1] || 0) & 0x3f : 2;
    return Math.round(count * frameMs * 48);
  }

  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let r = i << 24;
      for (let j = 0; j < 8; j++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
      t[i] = r >>> 0;
    }
    return t;
  })();

  function crc(bytes) {
    let c = 0;
    for (let i = 0; i < bytes.length; i++) c = ((c << 8) ^ CRC_TABLE[((c >>> 24) ^ bytes[i]) & 0xff]) >>> 0;
    return c;
  }

  function page(packets, granule, serial, seq, flags) {
    const lacing = [];
    for (const pk of packets) {
      let n = pk.length;
      while (n >= 255) { lacing.push(255); n -= 255; }
      lacing.push(n);
    }
    const body = packets.reduce((s, pk) => s + pk.length, 0);
    const out = new Uint8Array(27 + lacing.length + body);
    const dv = new DataView(out.buffer);
    out.set([0x4f, 0x67, 0x67, 0x53], 0);
    out[4] = 0;
    out[5] = flags;
    dv.setUint32(6, granule % 0x100000000, true);
    dv.setUint32(10, Math.floor(granule / 0x100000000), true);
    dv.setUint32(14, serial, true);
    dv.setUint32(18, seq, true);
    out[26] = lacing.length;
    out.set(lacing, 27);
    let o = 27 + lacing.length;
    for (const pk of packets) { out.set(pk, o); o += pk.length; }
    dv.setUint32(22, crc(out), true);
    return out;
  }

  function defaultHead(channels) {
    const h = new Uint8Array(19);
    const dv = new DataView(h.buffer);
    h.set([0x4f, 0x70, 0x75, 0x73, 0x48, 0x65, 0x61, 0x64], 0);
    h[8] = 1;
    h[9] = channels;
    dv.setUint16(10, 312, true);
    dv.setUint32(12, 48000, true);
    return h;
  }

  function tags() {
    const vendor = new TextEncoder().encode('SDF Inbox');
    const t = new Uint8Array(8 + 4 + vendor.length + 4);
    const dv = new DataView(t.buffer);
    t.set(new TextEncoder().encode('OpusTags'), 0);
    dv.setUint32(8, vendor.length, true);
    t.set(vendor, 12);
    dv.setUint32(12 + vendor.length, 0, true);
    return t;
  }

  function webmToOgg(buffer) {
    const parsed = parseWebm(new Uint8Array(buffer));
    if (!parsed) return null;
    let head = parsed.opusHead;
    const isHead = head && head.length >= 19 && String.fromCharCode(...head.subarray(0, 8)) === 'OpusHead';
    if (!isHead) head = defaultHead(1);
    const serial = (Math.random() * 0xffffffff) >>> 0;
    const pages = [page([head], 0, serial, 0, 0x02), page([tags()], 0, serial, 1, 0)];
    let seq = 2;
    let granule = 0;
    let batch = [];
    let segments = 0;
    const flush = (last) => {
      pages.push(page(batch, granule, serial, seq++, last ? 0x04 : 0));
      batch = [];
      segments = 0;
    };
    parsed.frames.forEach((frame, i) => {
      const need = Math.floor(frame.length / 255) + 1;
      if (batch.length && (segments + need > 255 || batch.length >= 50)) flush(false);
      batch.push(frame);
      segments += need;
      granule += packetSamples(frame);
      if (i === parsed.frames.length - 1) flush(true);
    });
    const total = pages.reduce((s, pg) => s + pg.length, 0);
    const out = new Uint8Array(total);
    let o = 0;
    for (const pg of pages) { out.set(pg, o); o += pg.length; }
    return { bytes: out, channels: head[9], seconds: (granule - new DataView(head.buffer, head.byteOffset).getUint16(10, true)) / 48000 };
  }

  window.sdfOgg = { webmToOgg };
})();
