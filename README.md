<img src="public/NMR-logo.png" width="315" alt="NMR — Normality Mapping Repository">

# NMR — Normality Mapping Repository

**Failed cultures are valuable data, too.** We especially welcome existing photos of contaminated or failed cultures. If you know what went wrong, please include the reason. If you’re unsure, say so.

[Browse observations](https://nmr-repository.buianhtuhsgs.workers.dev/#browse) · [Contribute](https://nmr-repository.buianhtuhsgs.workers.dev/#contribute) · [Hugging Face archive](https://huggingface.co/datasets/AnhTuBui/NMR) · [Founder’s note](https://nmr-repository.buianhtuhsgs.workers.dev/#about)

NMR is an independent, non-commercial collection of images and observations from biological cultures. Anyone can browse the collection. Contributors sign in with GitHub.

## Why keep an ordinary image?

A plate photographed from two angles may look surprisingly different. An unexpected observation may never make it into a paper. Even a photograph whose meaning remains uncertain can help someone ask a better question.

NMR gives these observations a public record, along with the context and uncertainty that the contributor can provide. We welcome ordinary, unexpected and inconclusive observations from microbial cultures, animal cells, plant tissues and other culture systems.

## Contribute an observation

1. Read the [contribution guidelines](https://nmr-repository.buianhtuhsgs.workers.dev/#guidelines). Share only existing images you have permission to publish. Remove confidential markings, identifying details and private file metadata first. NMR does not strip EXIF.
2. Sign in and submit one sample per record. Group multiple views of the same sample together. Use a separate record for another plate.
3. Select the biological system and observed condition. Describe the basis for your assessment. Leave unknown details blank or explicitly mark uncertainty.
4. Review the public sharing terms before submitting. Your GitHub username is credited. You can append corrections or evidence to the history. Original submissions cannot be edited or deleted by contributors.

Use **Report content** on the observation page for rights, privacy or other concerns. The founder receives reports privately and records removals in the [public moderation log](https://nmr-repository.buianhtuhsgs.workers.dev/#log). Copies in previous revisions, backups and downloads can persist.

## Use the collection

- **One observation** — Open its record to download each image and its JSON metadata, including appended history.
- **A selection** — Filter Browse and use **Export this page (JSON)**. Each export covers the current page, up to 50 observations, and includes absolute image URLs.
- **Archived images** — See the [dataset card](https://huggingface.co/datasets/AnhTuBui/NMR) and [image index](https://huggingface.co/datasets/AnhTuBui/NMR/resolve/main/images/metadata.jsonl). The index has one row per archived image. Multiple rows may share a sample ID. Newly submitted records can appear on NMR before the next successful sync.

## Data quality

NMR publishes contributor reports without independent scientific review. *Apparently normal* describes an observation. It cannot establish culture purity. Check the evidence, missing fields and record history before reuse. Folder names are file identifiers. The field for the reported assessment is `condition`.

Document your selection criteria and dataset revision. When evaluating image models, keep views of the same sample together to avoid overlap between training and evaluation sets.

## License and credit

The [MIT license](LICENSE) covers the software. Contributions are shared under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Name each contributor, link to their record and the license, and identify changes. For example:

> @buianhtuhsgs-dev, [NMR-D1AD18124D01462C9CD3](https://nmr-repository.buianhtuhsgs.workers.dev/#sample/NMR-D1AD18124D01462C9CD3), Normality Mapping Repository, CC BY 4.0. Unmodified.

For project credit, cite Anh Tu Bui, *Normality Mapping Repository*, [project repository](https://github.com/buianhtuhsgs-dev/NMR), with an access date and revision where relevant.

## Host your own repository

I would be delighted to see another lab, discipline or community build its own collection. Adapt the software, keep the MIT notice, and please acknowledge NMR as the starting point. Give your instance its own name, contact and data policy.

See [DEPLOYMENT.md](DEPLOYMENT.md) for setup, storage limits, archiving, tests and recovery. This project runs on free services with finite quotas. There is no guarantee of uninterrupted access.

Founded and maintained by **Anh Tu Bui**.
