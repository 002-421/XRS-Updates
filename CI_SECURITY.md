# CI and release trust boundaries

XRS-Updates is public. Do not register a permanent self-hosted runner for this repository or grant it access through a runner group. Changing a workflow in a fork PR can request another runner. Workflow conditions and approval cannot provide machine isolation. A separate runner directory or account is insufficient. The private Desktop repository can retain its separately scoped Windows runner.

## Pull requests

`validate.yml` checks the current PR merge revision on a fresh standard GitHub-hosted Ubuntu VM. The token has only `contents: read`, checkout does not persist credentials, and no repository secrets or OIDC permissions are requested. There is no `pull_request_target`, privileged `workflow_run`, shared npm cache, or automatic handoff of PR artifacts to publication. Dependencies use the existing lock file with integrity verification and install scripts disabled. PR code can run only in the disposable VM. These tests are regression checks, not enforcement against a PR that rewrites its own workflow.

## Trusted delivery

Stage and sign are separate manual dispatches restricted to this repository's `main`. Checkout uses the immutable dispatch SHA. All external actions are pinned to full commit SHAs. Each job gets a fresh VM and no cache from PR jobs. Only stage and sign have `contents: write`. Only sign has `id-token: write`. The temporary GitHub token is passed to the actual release step, not to npm installation or tests. No PAT, permanent signing key, or new secret is required.

Candidates must be reviewed and merged into main. Transfer branches contain only allowlisted installer assets in a verified minimal history. They are read as data and never checked out or executed. SHA-256, size, archive audits, Sigstore verification, tamper rejection and anonymous-download checks remain enabled. The signer does not execute installer code. Channel activation remains a separately checked PR after package verification. Control of main and trusted dependencies remains a release trust assumption.

## Availability and owner checks

Standard GitHub-hosted runners for public repositories are free and do not consume the private-repository allowance. Only the required PR validation and release jobs are run. No larger runners are selected. If these hosted jobs are unavailable, stop publication. A fallback would require a separately isolated disposable VM destroyed after each job, with no route to clinic resources, persistent runner or signing credentials. Do not attach the existing permanent VM as a fallback.

The connector returned HTTP 403 for runner inventory, repository secrets, workflow-token defaults and fork-approval settings. This does not prove that no runners or secrets exist. The owner must confirm that this public repository has no access to permanent runners, audit any existing secrets, and protect/review changes to main. Fork approval is an additional control and is not the isolation boundary. If untrusted PRs have ever executed on a permanent release VM, disconnect and rebuild it and rotate any credentials it could access before using it again.

References

- [GitHub runner isolation and untrusted code](https://docs.github.com/en/actions/reference/security/secure-use)
- [GitHub Actions public-repository billing](https://docs.github.com/en/actions/concepts/billing-and-usage)
