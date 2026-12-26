# Contributing to DocEnv

Thank you for helping. Bug reports and stories about where your team got stuck are the most useful things right now.

## Report a bug

Open a GitHub issue with the DocEnv version, the steps to repeat it, what you expected and what happened. Use made-up content in screenshots and logs. Report security problems [privately](SECURITY.md).

## Suggest a change

The 0.1 beta accepts fixes, not new features. Open an issue before you write code for anything bigger than a small fix, so you don’t spend time on something that won’t be merged. The [roadmap](ROADMAP.md) shows what is planned, and the [decision log](docs/decisions.md) explains earlier choices.

## Set up the code

| Part | Setup guide |
| --- | --- |
| Web app | [apps/web](apps/web/README.md) |
| API and database | [apps/api](apps/api/README.md) |
| CLI and MCP server | [apps/cli](apps/cli/README.md) |
| Website | [apps/site](apps/site/README.md) |

Guides for people who use DocEnv are in `documentation`. Follow the [writing standard](documentation/workspace/writing-standard.md) when you change them.

## Open a pull request

1. Keep it to one change and explain why it is needed.
1. Add or update a test when behavior changes.
1. [Run the tests](tests/README.md) for the parts you changed. The same tests run on every pull request.
1. Update the guide if people will notice the change.
1. Check that no password, token or private document is included.

By contributing, you agree that your work is released under the project’s [MIT license](LICENSE).
