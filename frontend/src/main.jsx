import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

const savedTheme = localStorage.getItem('somnisense-theme')
const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches
const initialDark = savedTheme === 'dark' || (savedTheme !== 'light' && systemDark)
document.documentElement.classList.toggle('dark', initialDark)
document.documentElement.style.colorScheme = initialDark ? 'dark' : 'light'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
