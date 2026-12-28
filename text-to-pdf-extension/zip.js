// zip.js
// Just enough ZIP to write a .docx file.

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc32 = (bytes) => { let c = ~0; for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0; };
const deflate = async (bytes) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());

/** files: [{ name, data: string | Uint8Array }] -> Blob */
export async function zip(files, type) {
    const parts = [], directory = [];
    let offset = 0;
    const header = (signature, fields) => { // fields: [size in bytes, value]
        const view = new DataView(new ArrayBuffer(4 + fields.reduce((n, [size]) => n + size, 0)));
        view.setUint32(0, signature, true);
        let at = 4;
        for (const [size, value] of fields) { size === 4 ? view.setUint32(at, value, true) : view.setUint16(at, value, true); at += size; }
        return new Uint8Array(view.buffer);
    };
    for (const { name, data } of files) {
        const label = new TextEncoder().encode(name);
        const raw = typeof data === 'string' ? new TextEncoder().encode(data) : data;
        const pack = typeof data === 'string', body = pack ? await deflate(raw) : raw; // pictures are compressed already
        const common = [[2, 20], [2, 0x0800], [2, pack ? 8 : 0], [2, 0], [2, 0x21], [4, crc32(raw)], [4, body.length], [4, raw.length], [2, label.length], [2, 0]];
        const local = header(0x04034b50, common);
        parts.push(local, label, body);
        directory.push(header(0x02014b50, [[2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]), label);
        offset += local.length + label.length + body.length;
    }
    const size = directory.reduce((n, p) => n + p.length, 0);
    const end = header(0x06054b50, [[2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, offset], [2, 0]]);
    return new Blob([...parts, ...directory, end], { type });
}
