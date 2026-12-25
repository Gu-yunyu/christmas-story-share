# 版本 1 离线关键词模型

日常运行和 Vite 构建直接使用 `public/winter/voice/runtime/`。只有需要重建 WebAssembly 时才使用这里的脚本。所有命令均在版本 1 根目录执行，使用 Node.js 24、Docker Linux 容器和已安装的项目依赖。

## 准备与复核

首次准备时联网下载固定版本。已有缓存时可省略这一步。

```powershell
docker pull emscripten/emsdk@sha256:86537645c51e44899812d29820ee3b64b96c321ebb2aba4416a04ceeb1bcde62
node --use-system-ca scripts/voice-build/build.mjs --fetch
```

`sources.json` 为每个文件记录下载地址和允许的 SHA-256。下载器只补齐缺失文件，并校验所有已有文件，遇到不匹配立即停止。缓存位于 `.work/voice-build/cache/`。校验、配置和编译均可断网运行。

```powershell
node scripts/voice-build/build.mjs --verify
node scripts/voice-build/build.mjs --configure
node scripts/voice-build/build.mjs --build
```

三个命令可以独立使用。`--verify` 只检查本地文件。`--configure` 在全新容器中检查 CMake 依赖后退出。`--build` 编译并在成功后更新四个运行文件及 `NOTICES.txt`。日志和原始产物保存在 `.work/voice-build/result/`。容器使用固定摘要的 Emscripten 4.0.23、只读缓存及断网模式，解压和编译都在 Linux 文件系统里完成。

## 本地依赖

- Bash 脚本必须以 LF 保存。曾经混入的 CRLF 给复制目标加上了回车字符，CMake 因而找不到 `kaldifst-1.8.0.tar.gz`。检查日志中的 `ls -lb`、校验值和 `Found local downloaded kaldifst` 可定位这类问题。
- 实际 OpenFST 版本由 sherpa-onnx 顶层的 `cmake/openfst.cmake` 选定，使用 `1.8.5-2026-07-09`。
- Eigen 和 KISS FFT 同时接受上游归档及同一提交的 Git 本地归档，后者分别来自 `bc3b39870ecb690a623a3f49149a358b95c5781d` 和 `febd4caeed32e33ad8b2e0bb5ea77542c40f18ec`。对应的第二个 SHA-256 记录在清单里。构建时将 KISS FFT 源码直接交给 CMake，因此可以使用未修改的 kaldi-native-fbank 上游包，旧缓存中手工打包的副本保持原样。

## 运行文件

模型选用 WenetSpeech Zipformer 3.3M mobile，使用原包的 int8 encoder、浮点 decoder、int8 joiner 和词表。关闭说话人分离，初始堆为 128 MiB，允许增长。运行时要求浏览器支持 WASM SIMD。应用通过独立的经典 Worker 调用，在本机内存中传入关键词。

`install.mjs` 去掉上游包装代码中的示例暗号，保留显式传入的配置。它只复制 KWS 包装代码、Emscripten 加载器、WASM、模型数据和许可文本。应用依赖 `pinyin-pro` 的 MIT 声明从 `node_modules/pinyin-pro/LICENSE` 附加到许可文本。上游演示页面、录音脚本和测试音频均不进入运行目录。
