---
title: Cookbook
description: "Three ways to hand off a checkout API, explain a failed payment and verify a change with an agent."
group: Resources
order: 17
---

## Hand off an API to the frontend team

1. Create a document named **Checkout API**. Include the request, a success response and the errors the interface should handle.
1. Start with this fictional request and response. Replace the example values with your contract.

```text
POST /checkout
{ "cartId": "c17" }

201 Created
{ "orderId": "o42" }
```

Give the frontend developer View access and share the document link. Update the same document when the contract changes.

## Explain what happens after a decline

Add a paragraph explaining that the cart survives a failed payment. Draw the retry path in the diagram panel and link it to that paragraph. Ask a teammate to follow the path and identify where the customer can try again.

[Copy a Mermaid example →](../workspace/diagrams.md)

## Check a new response field

For a Git-owned document, commit the new field in Markdown and use [Git sync](../developers/git-sync.md). Ask a connected agent which field links to the receipt and request a section reference. Open the cited revision and check the field name and type.

[See the example answer →](https://docenv.vercel.app/#ai-agents)
