import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";

// deepset TinyRoBERTa SQuAD2, quantized by weakit-v (CC BY 4.0).
const url = "https://huggingface.co/weakit-v/tinyroberta-squad2-onnx/resolve/c41ae84c58896901a6dcf3a4ecbc1f2d91c8bfd1/";
const root = "public/assets/reader-c41ae84-3.8.1/";
await mkdir(root + "qa/onnx", { recursive: true });
for (const file of ["transformers.min.js", "ort-wasm-simd-threaded.jsep.mjs", "ort-wasm-simd-threaded.jsep.wasm"]) {
  await copyFile("node_modules/@huggingface/transformers/dist/" + file, root + file);
}
const hashes = {
  "config.json": "6c58e8564d5089683b30fca990f398da968ac24673af471a3e6504d5b6809cf6",
  "tokenizer.json": "1649e42e2e4cc707159be564b62216cd3c21a0225fad65b04bed94477dd79083",
  "tokenizer_config.json": "f628d879f3e853cf15921bcf95aa8027f1089aeb7d6490e99967e0f2737c81f8",
  "onnx/model_quantized.onnx": "7c1bb0a2746e2ef6ab3e0283ab92889e1c859ba1ee6bddca4eedd926f1c6599c",
};
async function prepare(folder, base, hashes) {
  await mkdir(root + folder + "/onnx", { recursive: true });
  for (const [file, digest] of Object.entries(hashes)) {
    const path = root + folder + "/" + file;
    const valid = bytes => createHash("sha256").update(bytes).digest("hex") === digest;
    if (valid(await readFile(path).catch(() => ""))) continue;
    const res = await fetch(base + file, {signal: AbortSignal.timeout(180000)});
    if (!res.ok) throw Error("Reader asset unavailable " + file + " " + res.status);
    const bytes = Buffer.from(await res.arrayBuffer());
    if (!valid(bytes)) throw Error("Unexpected reader asset " + file);
    await writeFile(path, bytes);
  }
}
await prepare("qa", url, hashes);
await prepare("t5", "https://huggingface.co/Xenova/flan-t5-small/resolve/311454e83bc784267fd7eef5940ee854144abbec/", {
  "config.json": "a405fa336368f00e595e3a3f8f445e0318996f6d277008df11a577425a58e28d",
  "generation_config.json": "6a6163360ca1826ba86f43d38af8d46d960b14a43090b619a5604e0b0bbf896c",
  "onnx/decoder_model_merged_quantized.onnx": "73e2e942503221d7844715a8d824f68d8a2e878483f1c923849c177f0c441df1",
  "onnx/encoder_model_quantized.onnx": "968ce399b8dcdfd4c36833db51e9f78f327f7272ee9e2777fc2b3c8693208e90",
  "tokenizer.json": "d7af4599a1914d04aaf44839418757f40ccca4c78033edeba369484978378335",
  "tokenizer_config.json": "8463612fde6595bf924e405f08192e1c58887e71332db2b9b287052dd3e180e1",
});
await copyFile("node_modules/@huggingface/transformers/LICENSE", root + "Apache-2.0.txt");
