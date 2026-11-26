export const setupPage = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>DocEnv setup</title>
  </head>
  <body>
    <main>
      <h1>DocEnv setup</h1>
      <p id="status" role="status">Checking setup link…</p>
      <form id="setup-form" hidden>
        <p><label>Workspace name <input name="workspaceName" required maxlength="120"></label></p>
        <p><label>Admin name <input name="adminName" autocomplete="name" required maxlength="120"></label></p>
        <p><label>Email <input name="email" type="email" autocomplete="email" required maxlength="254"></label></p>
        <p><label>Password <input name="password" type="password" autocomplete="new-password" required minlength="12" maxlength="128"></label></p>
        <button type="submit">Create workspace</button>
      </form>
      <noscript>Enable JavaScript to check the setup link.</noscript>
    </main>
    <script>
      const status = document.getElementById('status')
      const form = document.getElementById('setup-form')
      const submit = form.querySelector('button')
      const token = new URLSearchParams(location.hash.slice(1)).get('token')
      history.replaceState(null, '', location.pathname)

      form.addEventListener('submit', async (event) => {
        event.preventDefault()
        submit.disabled = true
        status.textContent = 'Creating workspace…'
        const details = Object.fromEntries(new FormData(form))
        try {
          const response = await fetch('/setup', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...details, token }),
          })
          if (response.ok) {
            form.reset()
            form.hidden = true
            status.textContent = 'Workspace and admin account created.'
          } else {
            const result = await response.json()
            status.textContent = result.message || 'Could not complete setup. Try again.'
            if (response.status === 403 || response.status === 409) {
              form.reset()
              form.hidden = true
            }
          }
        } catch {
          status.textContent = 'Could not complete setup. Try again.'
        } finally {
          submit.disabled = false
        }
      })

      if (!token) {
        status.textContent = 'Open the setup link from the server console.'
      } else {
        fetch('/setup/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }),
        }).then((response) => {
          if (response.ok) {
            status.textContent = ''
            form.hidden = false
          }
          else if (response.status === 403) status.textContent = 'This setup link is invalid.'
          else if (response.status === 409) status.textContent = 'A workspace already exists.'
          else status.textContent = 'Couldn’t check the setup link.'
        }).catch(() => {
          status.textContent = 'Couldn’t check the setup link.'
        })
      }
    </script>
  </body>
</html>`
