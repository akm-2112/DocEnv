package command

import (
	"encoding/json"
	"fmt"
	"io"
	"strings"

	"github.com/akm-2112/DocEnv/apps/cli/internal/auth"
	"github.com/spf13/cobra"
)

func newRead(outlineOnly bool) *cobra.Command {
	var section string
	outline := outlineOnly
	cmd := &cobra.Command{
		Use: "read <document-id>", Short: "Read a document, outline or single section", Args: cobra.ExactArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			d, err := projectDocuments()
			if err != nil {
				return err
			}
			out := cmd.OutOrStdout()
			asJSON, _ := cmd.Flags().GetBool("json")
			ctx := cmd.Context()
			if outline {
				tree, err := d.Outline(ctx, args[0])
				if err != nil {
					return err
				}
				if asJSON {
					return json.NewEncoder(out).Encode(tree)
				}
				if len(tree.Outline) == 0 {
					fmt.Fprintln(out, "No headings. Read the full document instead.")
				}
				printTree(out, tree.Outline, "")
				return nil
			}
			if cmd.Flags().Changed("section") {
				part, err := d.Section(ctx, args[0], section)
				if err != nil {
					return err
				}
				if asJSON {
					return json.NewEncoder(out).Encode(part)
				}
				return printContent(out, part.Section.Title, part.Body)
			}
			doc, err := d.Read(ctx, args[0])
			if err != nil {
				return err
			}
			if asJSON {
				return json.NewEncoder(out).Encode(doc)
			}
			return printContent(out, "", []json.RawMessage{doc.Content})
		}}
	if outlineOnly {
		cmd.Use = "outline <document-id>"
		cmd.Short = "Show heading hierarchy and stable section IDs"
	} else {
		cmd.Flags().BoolVar(&outline, "outline", false, "Show the heading tree only")
		cmd.Flags().StringVar(&section, "section", "", "Read only the section with this ID")
		cmd.MarkFlagsMutuallyExclusive("outline", "section")
	}
	return cmd
}

func printTree(out io.Writer, headings []auth.Heading, indent string) {
	for _, h := range headings {
		fmt.Fprintf(out, "%s%s  %s\n", indent, printable(h.ID), printable(h.Title))
		printTree(out, h.Children, indent+"  ")
	}
}

type textNode struct {
	Type, Text string
	Attrs      struct {
		Alt   string
		Level int
		Start int
	}
	Content []textNode
}

func printContent(out io.Writer, title string, body []json.RawMessage) error {
	var text strings.Builder
	if title != "" {
		text.WriteString(title + "\n\n")
	}
	for _, raw := range body {
		var node textNode
		if err := json.Unmarshal(raw, &node); err != nil {
			return fmt.Errorf("invalid editor content")
		}
		node.render(&text)
	}
	_, err := fmt.Fprintln(out, strings.TrimRight(printable(text.String()), "\n"))
	return err
}

// Plain text is for reading. JSON retains the exact structure for tools.
func (n textNode) render(b *strings.Builder) {
	switch n.Type {
	case "text":
		b.WriteString(n.Text)
	case "hardBreak":
		b.WriteByte('\n')
	case "heading":
		b.WriteString(strings.Repeat("#", max(1, min(6, n.Attrs.Level))) + " ")
	case "image":
		b.WriteString("[Image " + n.Attrs.Alt + "]\n")
	case "horizontalRule":
		b.WriteString("---\n")
	case "blockquote":
		b.WriteString("> ")
	}
	for i, child := range n.Content {
		switch n.Type {
		case "bulletList":
			b.WriteString("- ")
		case "orderedList":
			fmt.Fprintf(b, "%d. ", max(n.Attrs.Start, 1)+i)
		case "tableRow":
			if i > 0 {
				b.WriteString(" | ")
			}
			var cell strings.Builder
			child.render(&cell)
			b.WriteString(strings.TrimSpace(cell.String()))
			continue
		}
		child.render(b)
	}
	switch n.Type {
	case "paragraph", "heading", "codeBlock", "tableRow":
		b.WriteByte('\n')
	}
}
