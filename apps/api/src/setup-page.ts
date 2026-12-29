// The web address is a validated origin, so it is safe inside the link.
export const setupPage = (webAddress: string) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>DocEnv setup</title>
    <style>
      :root {
        font: 100%/1.5 system-ui, sans-serif;
        color-scheme: light dark;
        --surface: light-dark(#fff, #151515);
        --border: light-dark(#dce3ed, #383838);
        --control-border: light-dark(#aab9cf, #626873);
        --muted: light-dark(#4b5c76, #b6c0cf);
        --focus: light-dark(#214eaa, #9abaff);
        color: light-dark(#182238, #f3f4f6);
        background: light-dark(#f6f8fc, #101010);
      }
      * { box-sizing: border-box; }
      [hidden] { display: none !important; }
      body { margin: 0; }
      header { border-bottom: 1px solid var(--border); background: var(--surface); }
      header div { width: min(64rem, 100% - 3rem); margin: auto; padding-block: 1.35rem; }
      .logo { display: block; width: 6.1rem; }
      .logo-link { fill: light-dark(#2f5bff, #6f93ff); }
      main {
        width: min(26rem, 100% - 3rem);
        margin: clamp(2rem, 6vw, 4rem) auto;
        padding: clamp(1.25rem, 5vw, 2rem);
        border: 1px solid var(--border);
        border-radius: 0.75rem;
        background: var(--surface);
        box-shadow: 0 8px 28px light-dark(#24364113, #ffffff10);
        overflow-wrap: anywhere;
      }
      main, form { display: grid; gap: 1rem; }
      h1 { margin: 0; font-size: 1.5rem; line-height: 1.25; letter-spacing: -0.02em; }
      p { margin: 0; color: var(--muted); }
      #lead, .hint { margin-top: -0.6rem; }
      .hint { font-size: 0.875rem; }
      #error { padding: 0.6rem 0.75rem; border: 1px solid var(--control-border); border-radius: 0.5rem; color: inherit; font-size: 0.9rem; }
      label { display: grid; gap: 0.35rem; font-size: 0.9rem; font-weight: 600; }
      input {
        width: 100%;
        min-height: 2.75rem;
        padding: 0.5rem 0.75rem;
        border: 1px solid var(--control-border);
        border-radius: 0.5rem;
        background: var(--surface);
        color: inherit;
        font: 400 1rem/1.5 system-ui, sans-serif;
      }
      .primary {
        display: grid;
        place-items: center;
        width: 100%;
        min-height: 2.75rem;
        border: 0;
        border-radius: 0.5rem;
        background: light-dark(#243e83, #9ab6ff);
        color: light-dark(#fff, #101b33);
        font: 600 1rem/1.5 system-ui, sans-serif;
        text-decoration: none;
        cursor: pointer;
      }
      .primary:hover { background: light-dark(#18316f, #b1c6ff); }
      .primary:disabled { cursor: default; opacity: 0.6; }
      :focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
      h1:focus-visible { outline: none; }
    </style>
  </head>
  <body>
    <header><div>
      <svg class="logo" viewBox="0 -58 370 114" role="img" aria-label="DocEnv" fill="none" stroke="currentColor" stroke-width="13">
        <circle cx="30" cy="0" r="23.5" />
        <circle cx="97" cy="0" r="23.5" />
        <path d="M53.5-56V30M179.19-16.03A23.5 23.5 0 1 0 179.19 16.03M193.5 0H240.5A23.5 23.5 0 1 0 235.52 14.47M261.5-30V30M261.5-2A20.5 21.5 0 0 1 302.5-2V30" />
        <path d="M312-30h14.5l14.5 40 14.5-40H370L347.5 30h-13z" fill="currentColor" stroke="none" />
        <path d="M0 43H370V54H0Z" class="logo-link" stroke="none" />
      </svg>
    </div></header>
    <main>
      <h1 id="title" tabindex="-1">Set up DocEnv</h1>
      <p id="lead" role="status">Checking the setup link…</p>
      <form id="setup-form" hidden>
        <p id="error" role="alert" hidden></p>
        <label>Workspace name<input name="workspaceName" required maxlength="120"></label>
        <label>Your name<input name="adminName" autocomplete="name" required maxlength="120"></label>
        <label>Email<input name="email" type="email" autocomplete="username" required maxlength="254"></label>
        <label>Password<input name="password" type="password" autocomplete="new-password" required minlength="12" maxlength="128" aria-describedby="password-hint"></label>
        <p id="password-hint" class="hint">Use 12–128 characters.</p>
        <button class="primary" type="submit">Create workspace</button>
      </form>
      <a id="sign-in" class="primary" href="${webAddress}" hidden>Go to sign in</a>
      <noscript>Enable JavaScript to check the setup link.</noscript>
    </main>
    <script>
      const find = id => document.getElementById(id)
      const form = find('setup-form')
      const error = find('error')
      const submit = form.querySelector('button')
      const token = new URLSearchParams(location.hash.slice(1)).get('token')
      history.replaceState(null, '', location.pathname)

      // Replace the form with a final message, and a way to sign in when it helps.
      function finish(title, lead, signIn) {
        form.reset()
        form.hidden = true
        find('title').textContent = title
        find('lead').textContent = lead
        find('sign-in').hidden = !signIn
        find('title').focus()
      }
      const exists = () => finish('DocEnv is already set up', 'Sign in with your account.', true)
      const refused = () => finish('This setup link doesn’t work', 'Open the latest setup link from the server logs. If DocEnv is already set up, sign in instead.', true)

      form.addEventListener('submit', async (event) => {
        event.preventDefault()
        submit.disabled = true
        submit.textContent = 'Creating workspace…'
        error.hidden = true
        const details = Object.fromEntries(new FormData(form))
        try {
          const response = await fetch('/setup', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...details, token }),
          })
          if (response.ok) finish('Your workspace is ready', 'Sign in with the email and password you just chose.', true)
          else if (response.status === 403) refused()
          else if (response.status === 409) exists()
          else throw new Error((await response.json().catch(() => ({}))).message)
        } catch (cause) {
          error.textContent = (cause instanceof TypeError ? '' : cause.message) || 'Could not complete setup. Try again.'
          error.hidden = false
        } finally {
          submit.disabled = false
          submit.textContent = 'Create workspace'
        }
      })

      if (!token) {
        find('lead').textContent = 'Open the setup link from the server logs.'
      } else {
        fetch('/setup/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }),
        }).then((response) => {
          if (response.ok) {
            find('lead').textContent = 'Name your workspace and create the first admin account.'
            form.hidden = false
          }
          else if (response.status === 403) refused()
          else if (response.status === 409) exists()
          else throw new Error()
        }).catch(() => {
          find('lead').textContent = 'Couldn’t check the setup link. Reopen it to try again.'
        })
      }
    </script>
  </body>
</html>`
