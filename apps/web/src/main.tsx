import { createRoot } from 'react-dom/client'
import { SessionGate } from './session'
import './style.css'

const root = document.getElementById('root')

if (root) {
  createRoot(root).render(<SessionGate />)
}
