import { useState } from 'react'

export default function Feedback() {
  const [message, setMessage] = useState('')
  const [status, setStatus] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(message)
      setStatus('Copied. Paste the draft into your usual project channel.')
    } catch {
      setStatus('Select the text above and copy it manually.')
    }
  }
  return <div className="feedback">
    <label htmlFor="message">Feedback for the project team</label>
    <textarea id="message" rows={6} value={message} onChange={e => {
      setMessage(e.target.value)
      setStatus('')
    }} placeholder="What did you try? What happened? What did you expect?" />
    <button type="button" disabled={!message.trim()} onClick={copy}>Copy draft</button>
    <p role="status">{status}</p>
  </div>
}
