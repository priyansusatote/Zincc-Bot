# Choosing the first CPU route · 1 December 2026

**Decision.** Local weights are optional. For this workstation's first disconnected route, use `lfm3:1.7b-q4_K_M`. The explicit quantization tag selects the CPU-compatible GGUF. The generic model pages also display builds for other hardware.

Windows reported a Ryzen 9 5900HX, 8 cores / 16 threads, 16 GiB installed RAM (15.4 GiB usable), 2.80 GiB available at inspection, and 247 GiB free disk. Docker Desktop reported 16 logical CPUs and a 7.46 GiB VM memory ceiling. The running identity, Temporal and two PostgreSQL containers used about 1.22 GiB combined according to Docker stats. Host and VM free memory cannot be added together. No GPU was assigned.

| Candidate | Q4_K_M download | Decision on this host |
| --- | ---: | --- |
| LFM3 1.7B | 1.1 GB | First CPU trial. Text-only, with advertised structured output and tool support. Verified the exact Linux runtime below. [Ollama tag](https://ollama.com/library/lfm3:1.7b-q4_K_M) |
| Qwen3.5 2B | 1.9 GB | Next candidate for a separate evaluation if vision or stronger task accuracy becomes important. More weight memory leaves less room for context and other services. [Ollama tag](https://ollama.com/library/qwen3.5:2b-q4_K_M) |
| Qwen3.5 4B | 3.3 GB | Weight payload alone exceeds Windows' available RAM at inspection. There is no measured throughput or quality comparison on this host. [Ollama tag](https://ollama.com/library/qwen3.5:4b-q4_K_M) |

## Measured inference

Ollama 0.40.18, Linux amd64, four logical CPUs assigned, 3 GiB hard memory and swap ceiling, 8,192 context, four inference threads, one sequence, temperature zero, 128-token generation cap. The model volume was read-only and inference ran with Docker networking disabled, cloud access disabled and zero VRAM. Only LFM3 weights were downloaded. Runtime reported model digest `b36a103fe2f8fbe9df2ceec88b9cfdf842dc04aaabe2b4677d1acf8e16570b5d`. The vendor also provides a GGUF CPU release. [Liquid AI model card](https://huggingface.co/LiquidAI/LFM3-1.7B-GGUF)

| Test | Passed | First / repeat wall time | First / repeat decode tokens/s |
| --- | ---: | ---: | ---: |
| Generate an exact digits-only arithmetic answer | 0/2 | 9.554 / 0.500 s | 22.86 / 25.27 |
| Stream the requested three words across multiple chunks | 2/2 | 0.693 / 0.177 s | 31.21 / 40.93 |
| Return exact schema-constrained city and count | 2/2 | 1.747 / 0.669 s | 14.10 / 27.70 |
| Select the named read tool and correct ticket ID | 2/2 | 2.631 / 0.785 s | 27.42 / 30.80 |

Peak container memory was **1.78 GiB** (1,915,465,728 bytes, cgroup high-water mark). Ollama estimated 1.18 GiB loaded. The first text call included an 8.637 s model load. Stream time to first visible content was 0.564 / 0.079 s. Throughput is generated tokens divided by Ollama's decode duration. The prompts were short and did not fill the 8K window. The arithmetic trials generated text and failed exact-match grading. Tool-call validation checked the returned name and arguments without invoking an external action.

Keep this route opt-in for private drafts and structured local experiments. Two repetitions per case are insufficient to trust it with general planning or to rank it against either Qwen model. Zincc's deployment continues to authorize and dispatch external actions separately. The offline overlay uses a preloaded volume, and the base profile can run with no local generative model. [Reproducible probe](../../tools/qualify_local_model.py)

A second eight-trial run reproduced the same results. On both exact-text misses the model returned the correct sum, then repeated it on a separate line. The failure was format adherence. This run peaked at 1.55 GiB. The final signed-in workbench also persisted a completed model turn with only the local route exposed. [Both raw measurement series](p12-cpu-results.json)
