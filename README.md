# WD Vault OS

**A little less to remember.** Willow helps you turn a thought into a project, leave it for the day and find your next step when you come back.

![A lighthouse above a quiet coast](app/coast.svg)

**Alpha 2 for Omarchy Linux on x86-64** can look through selected Markdown and plain-text folders in an existing Obsidian vault. Original notes stay in place. You choose what Willow may read, whether to share a passage for writing feedback and whether to keep a project.

[Download Alpha 2](https://github.com/shaggyrs6-netizen/wd-vault-os/releases/tag/willow-alpha-2-2026-12-25) · [Update Alpha 1 and try an existing folder](docs/HISTORICAL-KNOWLEDGE.md)

Already running the 18 December alpha? Use **Willow-Update.zip**. New users should choose **Willow.zip**. Both contain the same installer.

## A first project

Imagine you’re making a family photo book. You promised Bea a draft by Monday. You want to choose five photos next.

Tell Willow in your own words. Review what she proposes to save. The next time you open the app, look for your own words and the next step. If you prefer to see how the notes fit together, open **My memory → Explore in Obsidian**. Try changing a draft and asking Willow about the new line.

[Walk through the fictional test](docs/TESTER-GUIDE.md) · [Build and test](docs/BUILD.md) · [Third-party software](THIRD-PARTY.md)

## What runs where

- Willow stores notes as local Markdown files. Local recovery copies share the same computer, so keep a separate backup of anything important.
- **Write without AI** saves your words and supports local lookups. Connected requests use Codex App Server and an eligible ChatGPT account. Sending a message can share your words and relevant context with OpenAI. Your account terms and usage limits apply.
- Obsidian is a separate, optional application. The guided Omarchy integration opens Willow’s notes with a temporary offline profile. The alpha does not include Obsidian.
- Use fictional data or a small, backed-up, non-sensitive folder. Willow keeps a separate workspace. Read [Security and privacy](SECURITY.md) before using the developer tools.

## Source and licence

The desktop implementation is in `app/`. The Linux launcher and sandbox are in `run.sh`, `lab.py` and `voice.py`. Packaging tools and version locks live in `packaging/`. The original interface still displays “Private alpha”.

The original WD Vault OS source and accompanying project material in this tree are licensed under the [Apache License, Version 2.0](LICENSE). See [NOTICE](NOTICE). External software, service access, third-party marks and earlier starter-vault distributions have their own terms. This repository contains no paid vault or personal notes.

Please read [Contributing](CONTRIBUTING.md) before proposing a change.
