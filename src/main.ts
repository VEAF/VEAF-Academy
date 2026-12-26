import './noEval'
import '@fontsource/b612/latin-400.css'
import '@fontsource/b612/latin-700.css'
import '@fontsource/b612-mono/latin-400.css'
import './style.css'
import { createApp } from 'vue'
import App from './App.vue'
import { noteError } from './journal/record'

const app = createApp(App)
const failed = (error: unknown) => {
  console.error(error)
  noteError(error)
}
app.config.errorHandler = failed
window.addEventListener('error', (event) => noteError(event.error ?? event.message))
window.addEventListener('unhandledrejection', (event) => noteError(event.reason))
app.mount('#app')
