const template = document.querySelector<HTMLTemplateElement>('#code-template')
const dialog = document.querySelector<HTMLDialogElement>('#code-dialog')

function enhance(pre: HTMLPreElement, template: HTMLTemplateElement, dialog: HTMLDialogElement) {
  const code = pre.querySelector('code')!
  const language = pre.dataset.language ?? 'text'
  const terminal = ['bash', 'sh', 'shell', 'zsh', 'console'].includes(language)
  const block = template.content.firstElementChild!.cloneNode(true) as HTMLElement
  const wrap = block.querySelector<HTMLButtonElement>('[data-code=wrap]')!
  const copy = block.querySelector<HTMLButtonElement>('[data-code=copy]')!
  const expand = block.querySelector<HTMLButtonElement>('[data-code=expand]')!
  const feedback = block.querySelector<HTMLElement>('.code-result')!
  const name = terminal ? 'Terminal' : language === 'mermaid' ? 'Mermaid' : language.toUpperCase()
  block.querySelector('.code-name')!.textContent = name
  pre.setAttribute('aria-label', name + ' example')
  const source = code.textContent ?? ''
  let payload = source
  if (terminal) {
    block.querySelector('.code-symbol path')!.setAttribute('d','m4 5 7 7-7 7m9 0h7')
    copy.title = 'Copy commands'
    copy.setAttribute('aria-label', copy.title)
    if (language === 'console') {
      // Only explicit prompt lines are commands in a recorded session.
      const commands = source.split('\n').filter(line => line.startsWith('$ '))
      payload = commands.map(line => line.slice(2)).join('\n')
      copy.hidden = !commands.length
      for (const line of code.querySelectorAll('.line')) {
        line.classList.add(line.textContent?.startsWith('$ ') ? 'command-line' : 'output-line')
      }
    } else {
      block.classList.add('shell')
    }
  } else if (source.split('\n').length >= 8) {
    block.classList.add('numbered')
  }
  if (language === 'text' || (language === 'console' && matchMedia('(max-width:580px)').matches)) {
    block.classList.add('wrapped')
    wrap.setAttribute('aria-pressed', 'true')
  }
  pre.before(block)
  block.append(pre)

  wrap.onclick = () => {
    wrap.setAttribute('aria-pressed', String(block.classList.toggle('wrapped')))
  }

  let timer: number
  copy.onclick = async () => {
    clearTimeout(timer)
    try {
      await navigator.clipboard.writeText(payload)
      copy.classList.add('copied')
      feedback.textContent = 'Copied'
    } catch {
      feedback.textContent = 'Copy failed'
      pre.focus()
    }
    timer = window.setTimeout(() => {
      copy.classList.remove('copied')
      feedback.textContent = ''
    }, 2200)
  }

  expand.onclick = () => {
    if (dialog.open) {
      dialog.close()
      return
    }
    // Hold the document position while the same block moves into the dialog.
    const spacer = document.createElement('div')
    spacer.style.height = block.offsetHeight + 'px'
    spacer.className = 'code-space'
    block.before(spacer)
    dialog.append(block)
    expand.title = 'Close fullscreen'
    expand.setAttribute('aria-label', expand.title)
    dialog.showModal()
    expand.focus({preventScroll:true})
    dialog.onclose = () => {
      spacer.replaceWith(block)
      expand.title = 'Expand code'
      expand.setAttribute('aria-label', expand.title)
      expand.focus({preventScroll:true})
    }
  }
}

if (template && dialog) {
  document.querySelectorAll<HTMLPreElement>('.reading-page pre.astro-code').forEach(pre => enhance(pre,template,dialog))
}
