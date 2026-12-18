# Software used by the Linux alpha

The [Apache licence](LICENSE) applies to the original WD Vault OS project material here. The [package inventory](docs/runtime-packages.csv) records names, versions, package declarations and locked binary digests for the separate runtime. It lists 22 distribution packages from 20 source packages. Those packages and their upstream sources retain their own licences. The inventory is a starting point for release review and does not enumerate every nested dependency.

## Boundaries

- Electron 43 runs the interface. Its Chromium dependencies include separate credits. The standalone Chromium package used for sign-in has its own build and credits.
- [Codex](https://github.com/openai/codex/tree/rust-v0.178.0) uses Apache-2.0. The Linux binary includes native voice libraries with their own notices and source manifests. Its [App Server](https://learn.chatgpt.com/docs/app-server) uses account authentication. Service eligibility depends on provider terms. No credentials or entitlement come with this code.
- Obsidian is optional and separately installed from the user’s configured system repositories with approval. Its name identifies the application. No copy of Obsidian, earlier starter distribution or third-party vault is supplied here.
- Omarchy recipes for [Chromium](https://github.com/omacom/omarchy-pkgs/tree/f57f7f54688aa6d4fbeabf6502e278dc3c030562/pkgbuilds/chromium) and [Codex](https://github.com/omacom/omarchy-pkgs/tree/f4170286257a182b5060af8b654f7fd5287f10ac/pkgbuilds/openai-codex) correspond to the package versions recorded in the lock. Other recipes come from Arch Linux. Package metadata can use short or incomplete licence labels. Check individual source files and data before redistribution.

## Binary distribution remains on hold

Any binary release needs the project licence and notice, the appropriate upstream copyright and licence notices, and the required matching source and build materials for GPL and LGPL components. Check the accessibility stack, GTK setup layer, voice libraries, browser credits, multimedia components, patches and replacement or relinking requirements. Account access and distribution rights are separate reviews. Do not rely on the automatically generated GitHub source archives to provide third-party sources.
