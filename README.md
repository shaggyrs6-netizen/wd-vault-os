# WD Vault OS

**A little less to remember.** Willow helps you turn a thought into a project, leave it for the day and find your next step when you come back.

![A lighthouse above a quiet coast](app/coast.svg)

This is the Linux desktop alpha for Omarchy on x86-64. Feature development is paused while we check the release. The [Willow.zip source](packaging/willow/) matches the corrected private build. It includes the offline draft lookup, automatic connection after approved sign-in and the fix for saving a single next step. This tree contains no release ZIP or user credentials.

## A first project

Imagine you’re making a family photo book. You promised Bea a draft by Monday. You want to choose five photos next.

Tell Willow in your own words. Review what she proposes to save. The next time you open the app, look for your own words and the next step. If you prefer to see how the notes fit together, open **My memory → Explore in Obsidian**. Try changing a draft and asking Willow about the new line.

[Walk through the fictional test](docs/TESTER-GUIDE.md) · [Build and test](docs/BUILD.md) · [Third-party software](THIRD-PARTY.md)

## What runs where

- Willow stores notes as local Markdown files. Local recovery copies share the same computer, so keep a separate backup of anything important.
- **Write without AI** saves your words and supports local lookups. Connected requests use Codex App Server and an eligible ChatGPT account. Sending a message can share your words and relevant context with OpenAI. Your account terms and usage limits apply.
- Obsidian is a separate, optional application. The guided Omarchy integration opens Willow’s notes with a temporary offline profile. The alpha does not include Obsidian.
- Use fictional data while testing. Keep existing vaults separate. Read [Security and privacy](SECURITY.md) before using the developer tools.

## Source and licence

The desktop implementation is in `app/`. The Linux launcher and sandbox are in `run.sh`, `lab.py` and `voice.py`. Packaging tools and version locks live in `packaging/`. The original interface still displays “Private alpha”.

The original WD Vault OS source and accompanying project material in this tree are licensed under the [Apache License, Version 2.0](LICENSE). See [NOTICE](NOTICE). External software, service access, third-party marks and earlier starter-vault distributions have their own terms. This repository contains no paid vault or personal notes.

Please read [Contributing](CONTRIBUTING.md) before proposing a change.
