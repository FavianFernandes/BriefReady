import {Handoff} from './components/ExecutionPanel';
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {location.pathname.startsWith("/handoff/") ? <Handoff /> : <App />}
  </StrictMode>,
)
