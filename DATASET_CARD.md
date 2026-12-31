---
license: cc-by-4.0
pretty_name: Normality Mapping Repository
tags:
- biology
- community-science
- imagefolder
---
<img src="https://raw.githubusercontent.com/buianhtuhsgs-dev/NMR/main/public/NMR-logo.png" width="315" alt="NMR — Normality Mapping Repository">

# Normality Mapping Repository (NMR)

**Failed cultures are valuable data, too.** We especially welcome existing photos of contaminated or failed cultures. If you know what went wrong, please include the reason. If you’re unsure, say so.

[Browse observations](https://nmr-repository.buianhtuhsgs.workers.dev/#browse) · [Contribute](https://nmr-repository.buianhtuhsgs.workers.dev/#contribute) · [Source code](https://github.com/buianhtuhsgs-dev/NMR)

What does an ordinary culture look like under different lighting, or in a different laboratory? NMR preserves observations that often disappear from the research record, including ordinary appearances, unexpected changes and inconclusive results.

This repository mirrors images from NMR. Each row represents **one image**. Several images can belong to the same observation. The initial contributions were two separate bacterial plates of unknown strain on LB agar, both described as apparently normal by visual observation.

## Reading the data

[Download the JSON Lines index](https://huggingface.co/datasets/AnhTuBui/NMR/resolve/main/images/metadata.jsonl) or browse [the files](https://huggingface.co/datasets/AnhTuBui/NMR/tree/main/images).
Each line in `images/metadata.jsonl` describes one image. Resolve `file_name` relative to the `images/` directory. Use `image_id` to identify the file and `sample_id` to group related views. Follow `record_url` for the original observation and any later corrections. The mirror contains the original contributor metadata, not subsequent discussion.

| Fields | Meaning |
| --- | --- |
| condition, evidence, verification | Contributor assessment, basis and supporting details |
| domain, organism, medium, batch | Culture system and reported context |
| culture, timepoint, imaging | Optional experimental and photographic context |
| related, notes, custom_json | Related record ID, free text and JSON-encoded extra fields |
| contributor, date, license, terms_version | GitHub username at submission, submission timestamp and licensing information |
| image_url, mime, size_bytes | Public NMR image link, media type and file size |

**Use `condition` for the reported observation.** Any automatic `label` derived from a folder UUID identifies a file, not a biological class. A viewer split named `train` is a packaging default. No benchmark split has been assigned.

## Interpretation and limitations

Contributors select *Apparently normal*, *Suspected abnormality*, *Confirmed contamination*, *Other confirmed abnormality* or *Unknown / uncertain*. Even a label containing “confirmed” is reported by the contributor. Check the evidence and record history. A photograph alone cannot establish purity. Empty fields mean information was not supplied.

Submissions are voluntary and have no independent scientific review. Missing context, inconsistent terminology, sampling bias and repeated views limit comparisons. Keep views of one sample together when splitting data. Report filtering decisions and the dataset revision used. The initial two observations cannot support a contamination benchmark.

## Credit and corrections

Images and contributed metadata are available under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Retain credit for each contributor. For example:

> @buianhtuhsgs-dev, [NMR-D1AD18124D01462C9CD3](https://nmr-repository.buianhtuhsgs.workers.dev/#sample/NMR-D1AD18124D01462C9CD3), Normality Mapping Repository, CC BY 4.0. Unmodified.

Indicate any changes. For bulk reuse, keep the attribution index with your copy. Credit the project as Anh Tu Bui, *Normality Mapping Repository*, with the revision and access date.

For rights or privacy concerns, open the NMR record and select **Report content**. Consult the [moderation log](https://nmr-repository.buianhtuhsgs.workers.dev/#log) before redistribution. A withdrawal from the current revision may leave copies in older versions or downloads.
