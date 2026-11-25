import { createRoot } from 'react-dom/client'
import { Workspace } from './workspace'
import './style.css'

const root = document.getElementById('root')

if (root) {
  createRoot(root).render(<Workspace />)
}
