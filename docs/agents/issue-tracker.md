# Issue tracker: GitHub

Issues and specs for this repo live as GitHub issues. Use the `gh` CLI for all operations.

## Conventions

- **Create an issue:** `gh issue create --title "..." --body "..."`.
- **Read an issue:** `gh issue view <number> --json number,title,body,labels,comments`.
- **List issues:** use `gh issue list` with the appropriate state and label filters.
- **Sub-issues and blocking:** use GitHub's native relationships when available. Otherwise, state parent and blocking issues in each issue body.
- **PRs as a request surface:** no.

Infer the repository from the GitHub remote: `XJLabide/Compass`.
