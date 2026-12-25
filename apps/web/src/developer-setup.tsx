import { useEffect, useState } from 'react'

const mcp = JSON.stringify({ mcpServers: { docenv: { command: '/absolute/path/to/docenv', args: ['mcp', '--repo', '/absolute/path/to/checkout'] } } }, null, 2)

function Snippet({ label, text }: { label: string; text: string }) {
  const [state, setState] = useState('Copy')
  useEffect(() => {
    if (state === 'Copy') return
    const timer = window.setTimeout(() => setState('Copy'), 2000)
    return () => window.clearTimeout(timer)
  }, [state])
  return <div className="setup-snippet">
    <span>{label}</span>
    <button type="button" aria-label={`Copy: ${label}`} onClick={async () => {
      try { await navigator.clipboard.writeText(text); setState('Copied') } catch { setState('Select and copy') }
    }}>{state}</button>
    <pre tabIndex={0}>{text}</pre>
  </div>
}

export function DeveloperSetup() {
  const server = window.location.origin
  return <details className="developer-setup">
    <summary>Set up the CLI and AI agents</summary>
    <p>These need the <code>docenv</code> command on your computer. The login asks for your token without showing it.</p>
    <Snippet label="Sign in with a token" text={`docenv login --server ${server}`} />
    <Snippet label="Sign in with an SSH key" text={`docenv login --ssh --server ${server}`} />
    <Snippet label="Connect a Git repository" text={`docenv init --server ${server}`} />
    <Snippet label="Connect an AI agent (MCP). Replace both paths." text={mcp} />
  </details>
}
