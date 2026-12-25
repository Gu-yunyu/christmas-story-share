#!/usr/bin/env bash
set -euo pipefail

# Run from the sherpa-onnx source directory after the KWS build.
deps="$PWD/build-wasm-simd-kws/_deps"
sdk=/emsdk/upstream/emscripten
notice() {
  local title=$1
  shift
  printf '\n\n=== %s ===\n\n' "$title"
  for file in "$@"; do
    cat "$file"
    printf '\n'
  done
}
{
  cat <<'EOF'
Offline Mandarin keyword spotting for 粉金雪夜

The packaged runtime uses sherpa-onnx v1.13.8, compiled for a single
WASM SIMD worker with an initial 128 MiB heap and memory growth.
Speaker diarization is disabled. Only keyword spotting is exposed.
The WenetSpeech mobile Zipformer 3.3M model (2024-01-01) by pkufool
uses the supplied int8 encoder, float decoder, int8 joiner and tokens.
The original weights are unchanged. The int8 files are renamed for the
default sherpa-onnx WASM model paths. No recordings are distributed here.

Source code and model
https://github.com/k2-fsa/sherpa-onnx/tree/v1.13.8
https://github.com/k2-fsa/sherpa-onnx/releases/tag/kws-models
https://www.modelscope.cn/models/pkufool/sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01

Apache License 2.0 applies to sherpa-onnx, the model, kaldi-native-fbank
1.22.3, kaldi-decoder 0.3.0, simple-sentencepiece 0.7, OpenFST
1.8.5-2026-07-09 and kaldifst 1.8.0.
EOF
  notice 'OpenFST' "$deps/openfst-src/COPYING"
  notice 'kaldifst and the Apache License 2.0' "$deps/kaldifst-src/LICENSE"
  notice 'nlohmann/json 3.12.0' "$deps/json-src/LICENSE.MIT"
  notice 'KISS FFT (febd4caeed32e33ad8b2e0bb5ea77542c40f18ec)' \
    "$deps/kissfft-src/COPYING" "$deps/kissfft-src/LICENSES/BSD-3-Clause"
  notice 'Eigen 5.0.1 (unmodified source at https://gitlab.com/libeigen/eigen/-/tree/5.0.1)' \
    "$deps/eigen-src"/COPYING.{README,MPL2,BSD,MINPACK}
  notice 'Emscripten 4.0.23' "$sdk/LICENSE"
  notice 'musl' "$sdk/system/lib/libc/musl/COPYRIGHT"
  for name in libcxx libcxxabi compiler-rt libunwind llvm-libc; do
    notice "$name" "$sdk/system/lib/$name/LICENSE.TXT"
  done
  notice 'Microsoft ONNX Runtime 1.28.2' /cache/ort-LICENSE /cache/ort-ThirdPartyNotices.txt
} | sed -e 's/[[:space:]]*$//' > /output/NOTICES.txt
