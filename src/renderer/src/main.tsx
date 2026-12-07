import { createRoot } from 'react-dom/client'
import '@fontsource/inter/400.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/800.css'
import '@fontsource/bricolage-grotesque/800.css'
import './styles.css'
import { App } from './App'
import { UpdateBanner } from './UpdateBanner'

createRoot(document.getElementById('root')!).render(
  <>
    <App />
    <UpdateBanner />
  </>,
)
