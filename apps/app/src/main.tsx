import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ThemeProvider, TooltipProvider } from '@allin-assets/ui'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { App } from './App'
import { Toaster } from '@allin-assets/ui'
import './index.css'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 5_000 },
  },
})

// 主线、审批和权限沿用短缓存，按修订号定位的树和差异是不可变的。
for (const key of ['tree', 'diff'])
  queryClient.setQueryDefaults([key], { staleTime: Infinity, gcTime: 10 * 60_000 })
queryClient.setQueryDefaults(['visit'], { gcTime: 60 * 60_000 })
queryClient.setQueryDefaults(['recent-repo'], { gcTime: 60 * 60_000 })
const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('找不到 #root 挂载点')

createRoot(rootElement).render(
  <StrictMode>
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider delayDuration={300}>
          <BrowserRouter>
            <App />
            <Toaster position="bottom-center" duration={2600} richColors />
          </BrowserRouter>
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  </StrictMode>,
)
