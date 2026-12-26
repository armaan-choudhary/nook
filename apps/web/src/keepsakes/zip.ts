// PNGs are already compressed. Store each page as-is in a standard ZIP32 archive.
export async function archive(files: File[]) {
  const encoder = new TextEncoder();
  const data: BlobPart[] = [],
    directory: BlobPart[] = [];
  let offset = 0,
    length = 0;
  const table = Uint32Array.from({ length: 256 }, (_, value) => {
    for (let i = 0; i < 8; i++)
      value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
    return value;
  });
  for (const file of files) {
    const name = encoder.encode(file.name);
    let crc = -1;
    for (const b of new Uint8Array(await file.arrayBuffer()))
      crc = (crc >>> 8) ^ table[(crc ^ b) & 255]!;
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(12, 33, true);
    local.setUint32(14, ~crc, true);
    local.setUint32(18, file.size, true);
    local.setUint32(22, file.size, true);
    local.setUint16(26, name.length, true);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    new Uint8Array(entry.buffer, 6).set(new Uint8Array(local.buffer, 4));
    entry.setUint32(42, offset, true);
    data.push(local.buffer, name, file);
    directory.push(entry.buffer, name);
    offset += 30 + name.length + file.size;
    length += 46 + name.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, length, true);
  end.setUint32(16, offset, true);
  return new File([...data, ...directory, end.buffer], "nook-cards.zip", {
    type: "application/zip",
  });
}
