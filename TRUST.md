# Update trust

Clients pin the public Sigstore trust material in `trusted-root.json`, copied from
`sigstore/root-signing` commit `e49f0191bb84f143d8ef42d217ffc413664a6f19`.
The trusted keys cover Fulcio certificate chains, Rekor transparency proofs and
certificate-transparency SCTs. No online trust-on-first-use is performed.

Only issuer `https://token.actions.githubusercontent.com` and the exact identity
`https://github.com/002-421/XRS-Updates/.github/workflows/sign-release.yml@refs/heads/main`
are accepted. Signatures from forks, another workflow or a pull-request ref fail.
The manifest signature binds version, compatibility, channel, expiry, SHA-256,
size, public package URL and rollback information. Clients also keep a sequence
receipt to reject replay, equivocation and downgrade.

This is a detached, keyless Sigstore signature. It is not Windows Authenticode.
No permanent signing key, PAT or Actions Secret is used. Publication requires a
reviewed main workflow and an authorized artifact transfer; a private repository's
GITHUB_TOKEN cannot grant itself access to another repository.

Do not upload private source trees, source maps, Shared Core source ZIPs, medical
records, user profiles, configuration, tokens or signing keys. Published packages
contain compiled runtime code; JavaScript runtime code remains inspectable.
