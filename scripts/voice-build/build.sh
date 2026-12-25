#!/usr/bin/env bash
set -euo pipefail

mkdir -p /work/model
tar -xzf /cache/sherpa-onnx-v1.13.8.tar.gz -C /work
tar -xjf /cache/kws-zipformer-wenetspeech-mobile.tar.bz2 -C /work/model
cd /work/sherpa-onnx-1.13.8
model=/work/model/sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01-mobile

# CMake looks for these exact archive names in CMAKE_SOURCE_DIR. Using
# one directory target keeps a trailing CR out of individual filenames.
cp /cache/deps/{kaldi-native-fbank-1.22.3,kaldi-decoder-0.3.0,kaldifst-1.8.0}.tar.gz .
cp /cache/deps/{openfst-1.8.5-2026-07-09,simple-sentencepiece-0.7,json-3.12.0,eigen-5.0.1}.tar.gz .
cp /cache/deps/onnxruntime-wasm-static_lib-simd-1.28.2.zip .
ls -lb kaldifst-1.8.0.tar.gz
sha256sum kaldifst-1.8.0.tar.gz

# build.mjs accepts either the original upstream archives or a pinned Git
# archive of the same commit. Point CMake to the verified local sources.
eigen=$(sha256sum eigen-5.0.1.tar.gz | cut -d' ' -f1)
sed -i "s/e9c326dc8c05cd1e044c71f30f1b2e34a6161a3b6ecf445d56b53ff1669e3dec/$eigen/" cmake/eigen.cmake
fft=kissfft-febd4caeed32e33ad8b2e0bb5ea77542c40f18ec
unzip -q "/cache/deps/$fft.zip" -d /work
mkdir -p build-wasm-simd-kws/_deps
ln -s "/work/$fft" build-wasm-simd-kws/_deps/kissfft-src
sed -i "s|-DSHERPA_ONNX_ENABLE_TTS=OFF|-DFETCHCONTENT_SOURCE_DIR_KISSFFT=/work/$fft -DSHERPA_ONNX_ENABLE_SPEAKER_DIARIZATION=OFF -DSHERPA_ONNX_ENABLE_TTS=OFF|" build-wasm-simd-kws.sh

suffix=epoch-12-avg-2-chunk-16-left-64
for role in encoder joiner; do
  cp "$model/$role-$suffix.int8.onnx" "wasm/kws/assets/$role-$suffix.onnx"
done
cp "$model/decoder-$suffix.onnx" "$model/tokens.txt" wasm/kws/assets/
sed -i 's/INITIAL_MEMORY=512MB/INITIAL_MEMORY=128MB/' wasm/kws/CMakeLists.txt
if [[ "$1" == --configure ]]; then
  sed -i '/^make -j8/i exit 0' build-wasm-simd-kws.sh
  bash -e build-wasm-simd-kws.sh 2>&1 | tee /output/configure.log
  exit 0
fi
bash -e build-wasm-simd-kws.sh 2>&1 | tee /output/build.log
cp build-wasm-simd-kws/install/bin/wasm/sherpa-onnx-kws.js /output/
cp build-wasm-simd-kws/install/bin/wasm/sherpa-onnx-wasm-kws-main.{js,data,wasm} /output/
bash /scripts/licenses.sh
