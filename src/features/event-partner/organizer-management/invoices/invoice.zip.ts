import { crc32 } from "node:zlib";

// PDFs are already compressed. Stream ZIP32 stored entries and retain only the directory.
export async function* invoiceZip(files: AsyncIterable<{ name: string; pdf: Buffer }>) {
  const directory: Buffer[] = [];
  let offset = 0;
  let directorySize = 0;

  for await (const { name, pdf } of files) {
    const filename = Buffer.from(name, "ascii");
    const local = Buffer.alloc(30);
    const central = Buffer.alloc(46);
    const size = local.length + filename.length + pdf.length;
    directorySize += central.length + filename.length;
    if (offset + size + directorySize >= 0xffffffff || directory.length >= 65534) {
      throw new Error("Invoice export exceeds ZIP32 limits");
    }

    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(33, 12); // DOS minimum date, 1980-01-01
    local.writeUInt32LE(crc32(pdf), 14);
    local.writeUInt32LE(pdf.length, 18);
    local.writeUInt32LE(pdf.length, 22);
    local.writeUInt16LE(filename.length, 26);

    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(20, 4);
    local.copy(central, 6, 4);
    central.writeUInt32LE(offset, 42);
    directory.push(Buffer.concat([central, filename]));
    offset += size;
    yield Buffer.concat([local, filename]);
    yield pdf;
  }

  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(directory.length, 8);
  end.writeUInt16LE(directory.length, 10);
  end.writeUInt32LE(directorySize, 12);
  end.writeUInt32LE(offset, 16);
  yield* directory;
  yield end;
}
