# DocEnv public launch

The first public release is the **0.1 beta**. Describe it as a beta in the release notes, website and posts, and list its known limitations.

## Who should try this first?

Start with small software teams that already keep Markdown near their code. A backend developer changes an endpoint. A frontend teammate wants one reliable link to the latest request, response and errors. A project lead wants to understand the flow without opening the repository.

The first test of the product is whether a team can complete that handoff a second time without sending a new file or URL.

## While private

- [ ] Ask three teams to install a private 0.1 build once a clean setup works. Observe where they get stuck. Ask how they found the current API contract and what happened after it changed.
- [ ] Record a 60-second demo using fictional data. Start with an API response, change one field in Markdown, commit, run `docenv sync --dry-run` then `docenv sync`, refresh the same document URL and show revision history. Show a native editable guide separately.
- [ ] Discuss the founder’s landing page ideas before deciding on design, interactions or hosting. Plan a verified install link, repository link and demo with fictional data. Keep the public website independent of private DocEnv installations.
- [x] Review all branches, tags, Git history, GitHub Actions logs and artifacts, issues, screenshots and sample data for private details. No credentials were found on 2026-12-26.
- [ ] Decide whether public clones should keep the tracked `.docenv/config.json`. It holds a local address and two IDs, and no credentials.
- [x] Confirm the copyright holder and add the MIT [LICENSE](LICENSE) file.
- [ ] Ship license texts with the web image, and decide whether to keep the Liberation Sans font. See the [review findings](FEATURE_STATUS.md#release-review--claude).
- [x] Write the [contributing](CONTRIBUTING.md) and [security](SECURITY.md) guides and draft the [release notes](RELEASE_NOTES.md).
- [x] List the licenses of the packages DocEnv ships. This was an inventory, not legal advice.
- [ ] Verify a clean installation, restore a backup on a fresh database, and document known limitations, supported systems and upgrade steps.

## When the maintainer approves public release

1. Review the final default branch and all public-facing materials. Follow [GitHub's visibility instructions](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/setting-repository-visibility) in repository Settings → General → Danger Zone → Change visibility. Check the repository as a signed-out visitor.
2. Turn on private vulnerability reporting in repository Settings, under the security settings. [SECURITY.md](SECURITY.md) depends on it.
3. [Publish the images](docs/self-hosting.md#publish-the-images) and make both packages public. Then remove the “not published yet” notes from the README, [installation](documentation/getting-started/install.md) and [backup](documentation/getting-started/backup.md) guides.
4. Publish the tested 0.1 beta, marked as a pre-release on GitHub, with its tag, the finished [release notes](RELEASE_NOTES.md) and verified installation instructions. Deploy the landing page. Link GitHub Issues from the troubleshooting guide. Link the README and GitHub About section to the site and the site back to the working quickstart.
5. Share a demo with software houses and developer communities you know. Ask for installation feedback. Publish a short founder story on LinkedIn and a technical walkthrough on DEV or a personal blog.
6. Once strangers can run it, consider [Show HN](https://news.ycombinator.com/showhn.html) with a direct link to the runnable project. Check each community's posting rules before sharing. Answer questions and publish fixes.
7. Track successful installs, first document shares, second syncs and teams still using it after a week through voluntary feedback. Publish a short changelog addressing the most common blockers.

## Draft announcement for launch day

**Show HN: DocEnv – self-hosted documentation with a project canvas and Git sync**

I built DocEnv because writing API docs was the easy part. Every time an endpoint changed I had to send another Markdown file to a teammate and explain which copy was current.

With DocEnv, I update the file in Git and run one sync command. My teammate opens the same link. We can also write guides together and connect related documents on a project canvas.

If your team keeps docs in Git, I’d love to know where your first handoff gets stuck. Could a teammate find the latest response example without asking you?

This is a 0.1 beta, so expect rough edges. The known limitations are listed in the release notes.

Add the tested repository and demo links before sharing.
