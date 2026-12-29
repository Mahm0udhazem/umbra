// Fetches the on-device speech model (whisper tiny, English) into models/whisper-tiny-en.
import fs from 'node:fs';
import path from 'node:path';

const BASE = 'https://huggingface.co/Xenova/whisper-tiny.en/resolve/main';
const DIR = path.resolve('models/whisper-tiny-en');
fs.mkdirSync(path.join(DIR, 'onnx'), { recursive: true });

const files = [
  ['config.json', 'config.json'],
  ['generation_config.json', 'generation_config.json'],
  ['preprocessor_config.json', 'preprocessor_config.json'],
  ['tokenizer.json', 'tokenizer.json'],
  ['tokenizer_config.json', 'tokenizer_config.json'],
  ['onnx/encoder_model_quantized.onnx', 'onnx/encoder_model_quantized.onnx'],
  ['onnx/decoder_model_merged_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx'],
];

for (const [remote, local] of files) {
  const target = path.join(DIR, local);
  if (fs.existsSync(target) && fs.statSync(target).size > 0) {
    console.log('have', local);
    continue;
  }
  console.log('fetch', remote);
  const res = await fetch(`${BASE}/${remote}`);
  if (!res.ok) throw new Error(`${remote}: ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, buf);
  console.log('  wrote', local, (buf.length / 1e6).toFixed(1), 'MB');
}
console.log('model ready in', DIR);
