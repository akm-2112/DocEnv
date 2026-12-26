---
title: Diagrams
description: "Link an explanation to a diagram so readers can follow a payment from checkout to an order or a retry."
group: Workspace
order: 10
---

## Draw or describe the flow

Open **Diagrams** in a document and choose **Add diagram**.

- **Add Mermaid** describes a flow in text.
- **Draw diagram** opens an Excalidraw canvas.
- **Import Excalidraw** brings in an .excalidraw file you can keep editing.

In a document synced from Git, add Mermaid in the Markdown file. You can still add drawings here, and **Upload image** accepts PNG, JPEG and WebP files up to 8 MiB. Both stay in DocEnv after each sync.

![A payment document with its flowchart open in the Diagrams panel beside the text](../images/diagram.webp)

The two examples below describe the same checkout. Open **Mermaid source** under either passage to copy the example into your own document.

## Payment approval

When the payment provider approves a charge, checkout creates an order and returns its ID. The customer can then open the receipt. A declined charge takes a different path.

```mermaid
flowchart TD
  Cart[Review cart] --> Pay[Submit payment]
  Pay --> Result{Approved?}
  Result -->|Yes| Order[Create order]
  Order --> Receipt[Show receipt]
  Result -->|No| Retry[Offer retry]
```

### Link the explanation

Paste the example into a Mermaid diagram. Select the paragraph describing the successful payment and choose **Link selected passage** on the diagram. Give the diagram a title that tells readers which outcome it explains.

### Check the response

For an approved payment, the frontend needs the order ID before it can show the receipt. Keep the field name and an example response in the document so readers can copy them.

## Payment retry

If the provider declines the payment, keep the cart and let the customer choose another payment method. Create the order only after the new charge succeeds.

```mermaid
flowchart TD
  Declined[Payment declined] --> Cart[Keep cart]
  Cart --> Method[Change payment method]
  Method --> Retry[Submit again]
  Retry --> Result{Approved?}
  Result -->|No| Cart
  Result -->|Yes| Order[Create order]
```

### Link the retry instructions

Add this flow as a separate diagram. Link it to the paragraph describing what happens after a decline. This lets someone implementing the error state read the retry instructions without losing the cart context.

## Read the diagrams on this website

These reading controls belong to this website. In the DocEnv app, diagrams open in a panel beside the document.

In this guide, choose **Side panel** to follow the text as you scroll. Select a diagram marker beside a passage to inspect it. Using the arrows or pin pauses automatic following. Select **Resume following** to catch up with the text.

Choose **Inline** to read each flow directly under its explanation. On phones this is the default. Expand a diagram to inspect the labels, then close it to return to the same passage.

[Try the linked diagram demo →](https://docenv.vercel.app/#linked-diagrams)
