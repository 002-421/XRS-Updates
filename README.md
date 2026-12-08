# XRS-Updates
Official signed updates for XRS Desktop and Server

Public repository for delivery tooling, signed channel metadata and compiled
Windows packages. The medical editor source remains in private repositories.

Clients use `channels/desktop-stable.json` and `channels/server-stable.json` on
`main`; prerelease channels are separate and require explicit opt-in. Channels
are activated through PRs only after the referenced packages exist and their
anonymous HTTPS downloads and Sigstore signatures have passed validation.

Publication uses an explicit authorized transfer from the private CI artifacts
into a draft release here. A reviewed candidate PR pins hashes, sizes, versions,
private build commit IDs and CI run IDs. `Sign reviewed public update packages`
then audits and signs those exact files with ephemeral GitHub OIDC credentials.
No PAT, permanent signing key, new Actions Secret, GitHub Pro or external server
is needed. See [TRUST.md](TRUST.md). The publisher never authenticates to another
private repository using this repository's GITHUB_TOKEN.

Trust-root renewal and manifest expiry are deliberate maintenance requirements:
channels expire within 90 days. An expired or unverifiable channel fails closed;
it must be reviewed, re-signed and activated through the same PR process.
