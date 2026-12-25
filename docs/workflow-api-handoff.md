# Hand off an API document to a teammate

This walkthrough follows one API document from a backend developer to a frontend developer, then through its first change. The document keeps the same link the whole time. Use it to learn the workflow or to test a DocEnv installation.

Every step works in the current app unless it is listed under [What is planned](#what-is-planned). The names are examples.

## Before you start

- Run a DocEnv server and create a project. See [self-hosting](self-hosting.md).
- Give the frontend developer View access to the project.
- Give the backend developer Edit access and a token with **Read and write**. Set the project’s **AI permissions** to **Direct**.
- [Connect the code repository](../apps/cli/README.md#how-do-i-connect-my-repository) with `docenv init`. Choose the project, the `docs` folder and the `main` branch, and add the DocEnv skill if you use an AI agent.

## 1. Write the document

The backend developer has finished the customer API and asks the agent to document it.

> Document the new customer API for the frontend team. Include the request, response, errors and examples.

The agent writes `docs/customer-api.md` in the repository, using the API template and the real code. The developer reads it, corrects it and commits it. Writing the file by hand works the same way.

An agent cannot create a document in DocEnv directly. A new document from an agent always starts as a Markdown file.

## 2. Send it to DocEnv

Preview first, then publish the committed file.

```sh
docenv sync --dry-run
docenv sync
```

DocEnv creates the document, places its card in a free area of the canvas and prints its link. Send that link to the frontend developer once.

If sync fails, the file stays in the repository and nothing else is lost. The agent should say “Saved locally, not synced” and give the reason. Fix the problem and run `docenv sync` again.

## 3. Read it

The frontend developer opens the link and signs in. They can also find the card on the canvas or search inside the project. The link alone does not give access. They must be a member of the project.

They can read the document but not change it. They ask questions in the team’s usual chat, because DocEnv has no comments yet.

## 4. Change it when the API changes

The backend developer changes a response field and asks the agent to update the document. The agent edits the same file, the developer commits it, and they run the two sync commands again.

- The document keeps its link, canvas position, connections and history.
- The change is saved as a new [revision](revision-history.md) that people can compare with the last one.
- Drawings and images added in DocEnv stay. If their passage changed a lot, an editor may need to link them again.
- Syncing a file that has not changed creates no revision.

The frontend developer opens the same link and sees the new version. DocEnv does not send a notification, so tell them when a change matters.

## If the document was written in DocEnv

The text of a document from Git can only be changed in Git. A document written in DocEnv works differently.

- Editors change it together in the browser, and everyone sees the edits live.
- An agent with write access can replace [one section at a time](ai-section-updates.md).
- If someone edits the document after the agent read it, DocEnv refuses the update. The agent must read it again and combine both changes.

## Check that it worked

1. The link from step 2 still opens the document after the change.
2. The new field is visible, and the earlier version is in the history.
3. A second `docenv sync` with no new commit reports the file as unchanged.

## What is planned

None of these exist in the app today, and no release is promised. The agreements so far are in the [decision log](decisions.md).

| Planned | What it would add | Decisions |
| --- | --- | --- |
| Comments | Discuss a document beside its text | D036 |
| Study mode | A private copy to highlight, question and draw on, which can be shared | D012–D017 |
| Optional review | Show which version a person has reviewed | D025 |
| Notifications | Tell people when a document changes | Not decided |

The details still to decide are in the [open questions](open-questions.md).
