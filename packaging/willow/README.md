# Willow.zip source map

This folder records the lightweight Alpha 2 release. The corrected application is in app/. Willow.zip is 198,726 bytes. Its SHA-256 is `2ab782115654188320db0ee795e6a1c073a1fa71cced22e4ddc58184a876c20b`. The two files named lab.py and voice.py here take precedence over their baseline counterparts. They and system-signin.py carry adaptation notices. The original app/signin.py remains in the payload. __main__.py is the integrated GTK installer. The desktop file runs the installer via system Python after checking its hash.

Run `python packaging/willow/verify.py` from the repository root. Optionally append the downloaded ZIP path. No installation or network access is needed. The verifier reads payload.sha256 in archive order, uses local overrides before the baseline, assembles the 57-entry inner ZIP and adds the launcher and relative Applications link in memory. The comparison includes file modes, timestamps and compression. Reference environment Python 3.14.10 and zlib 1.4.

The link assumes extraction directly in Downloads on a standard Omarchy account. No contents are written through it during extraction. The installer checks for a pinned lab configuration on separate read-only media. No lab media or credentials are supplied. The normal path uses distribution repositories. The optional Obsidian installation runs from setup. The in-app installation request is disabled in this adaptation.

Verify the [third-party information](../../THIRD-PARTY.md) and [tester guide](../../docs/TESTER-GUIDE.md) before distribution. Integrity checks establish byte equality only.
