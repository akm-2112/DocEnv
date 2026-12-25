package docsync

import (
	"bytes"
	"fmt"
	"net/url"
	"regexp"
	"strings"
	"unicode/utf16"
	"unicode/utf8"

	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/extension"
	east "github.com/yuin/goldmark/extension/ast"
	"github.com/yuin/goldmark/text"
)

var markdown = goldmark.New(goldmark.WithExtensions(extension.GFM)).Parser()

// problem explains why the server is likely to reject a file. It runs locally,
// so a preview sends no document text. The server makes the final decision.
// Keep these rules aligned with apps/api/src/repository-markdown.ts.
func problem(source []byte) string {
	if !utf8.Valid(source) || bytes.IndexByte(source, 0) >= 0 {
		return "the file is not UTF-8 text"
	}
	if len(bytes.TrimSpace(source)) == 0 {
		return "the file is empty"
	}
	found := ""
	report := func(offset int, message string) (ast.WalkStatus, error) {
		found = fmt.Sprintf("line %d: %s", bytes.Count(source[:offset], []byte("\n"))+1, message)
		return ast.WalkStop, nil
	}
	diagrams := 0
	_ = ast.Walk(markdown.Parse(text.NewReader(source)), func(n ast.Node, entering bool) (ast.WalkStatus, error) {
		if !entering {
			return ast.WalkContinue, nil
		}
		switch n := n.(type) {
		case *ast.HTMLBlock, *ast.RawHTML:
			return report(position(n), "HTML is not supported. Put code or <names> in backticks")
		case *ast.Image:
			return report(position(n), "images are not supported. Add them in DocEnv from the Diagrams panel")
		case *east.TaskCheckBox:
			if list, ok := n.Parent().Parent().Parent().(*ast.List); ok && !list.IsOrdered() {
				return report(position(n), "checkbox lists are not supported. Use normal bullets")
			}
		case *ast.Link:
			if !documentLink(string(n.Destination)) {
				return report(position(n), "only web, email and relative links are supported")
			}
		case *ast.AutoLink:
			if n.AutoLinkType != ast.AutoLinkEmail && !documentLink(string(n.URL(source))) {
				return report(position(n), "only web, email and relative links are supported")
			}
		case *ast.FencedCodeBlock:
			language := strings.ToLower(string(n.Language(source)))
			if language != "mermaid" || n.Parent().Kind() != ast.KindDocument {
				break
			}
			diagrams++
			body := strings.TrimSuffix(string(n.Lines().Value(source)), "\n")
			switch {
			case strings.TrimSpace(body) == "":
				return report(position(n), "the Mermaid diagram is empty")
			case len(utf16.Encode([]rune(body))) > 16_000:
				return report(position(n), "the Mermaid diagram is longer than 16,000 characters")
			case diagrams > 50:
				return report(position(n), "a document can have up to 50 Mermaid diagrams")
			}
		}
		return ast.WalkContinue, nil
	})
	return found
}

var emailLink = regexp.MustCompile(`(?i)^mailto:[^\s@]+@[^\s@]+$`)

func documentLink(destination string) bool {
	if emailLink.MatchString(destination) {
		return true
	}
	if strings.TrimSpace(destination) == "" {
		return false
	}
	u, err := url.Parse(destination)
	// Leave addresses only Go finds invalid to the server.
	return err != nil || u.Scheme == "" || strings.EqualFold(u.Scheme, "http") || strings.EqualFold(u.Scheme, "https")
}

// position returns the closest known byte offset for a node.
func position(n ast.Node) int {
	switch n := n.(type) {
	case *ast.RawHTML:
		return n.Segments.At(0).Start
	case *ast.FencedCodeBlock:
		if n.Info != nil {
			return n.Info.Segment.Start
		}
	}
	offset := -1
	_ = ast.Walk(n, func(child ast.Node, entering bool) (ast.WalkStatus, error) {
		if t, ok := child.(*ast.Text); ok && entering {
			offset = t.Segment.Start
			return ast.WalkStop, nil
		}
		return ast.WalkContinue, nil
	})
	if offset >= 0 {
		return offset
	}
	for previous := n.PreviousSibling(); previous != nil; previous = previous.PreviousSibling() {
		if t, ok := previous.(*ast.Text); ok {
			return t.Segment.Stop
		}
	}
	for ; n != nil; n = n.Parent() {
		if n.Type() == ast.TypeBlock && n.Lines().Len() > 0 {
			return n.Lines().At(0).Start
		}
	}
	return 0
}
