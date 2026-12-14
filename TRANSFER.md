# Transfer already verified installers to GitHub Actions

The Cloud operator's `GH_TOKEN` is not copied into CI or an installer. A private
repository's Actions token cannot access another private repository or publish
into this repository. This process uses the existing authorized Git connection
to transfer the reviewed installers as data, then this repository's short-lived
`GITHUB_TOKEN` with only `contents: write` uploads the Release assets.

1. Obtain the exact private-release packages and verify the reviewed SHA-256 and
   byte counts in `candidates/<tag>.json`. Inspect the ZIP and, for combined releases, the extracted NSIS
   payload with `scripts/audit-package.py` before making either file public.
2. Create a fresh orphan Git repository containing only the approved Desktop
   ZIP. For Desktop alone, pin that orphan commit as both root and tip.
   For combined releases add only the approved Server EXE in a second commit. Push it to
   `refs/heads/delivery/<tag>` in XRS-Updates. Both files are below GitHub's
   100 MiB file limit. Do not copy a private checkout or its history. The ref is
   public: only already approved distributable installer bytes belong there.
3. Through a reviewed PR, pin `transfer.ref`, `transfer.rootCommit` and
   `transfer.commit` in the candidate. Keep the previously approved package
   hashes, sizes and application-source provenance unchanged.
4. Dispatch `stage-release.yml` on main. Trusted main code checks the exact ref
   and one- or two-commit orphan history, allowlists every file and mode in both trees,
   checks every historical installer blob against its approved hash/size, and
   audits every package before uploading anything. It never executes delivery
   ref content. Unknown files, private histories, symlinks, moved refs and hash
   substitutions fail closed. Existing matching draft assets can be reverified;
   unexpected assets or an already published release block staging.
5. Dispatch the existing `sign-release.yml` on main. Its exact OIDC identity and
   pinned Sigstore trust remain unchanged. Audit, signing, signature verification,
   tamper rejection and anonymous downloads precede a separate channel PR.
6. Run the applications' real public-update acceptance workflows. Delete the
   temporary delivery ref after successful publication/acceptance. GitHub may
   retain the installer blobs; they contain the same public distributable bytes
   as the final release. Application source repositories remain private.

No PAT, new permanent Secret, external storage service, application rebuild or
application-source change is required. The delivery ref is never merged into
main; the main repository audit continues to reject installer binaries and
private source trees in its normal tracked files.
