import { createBrowserRouter, Link, RouterProvider } from 'react-router'
import { Layout } from './components/Layout'
import { EmptyState } from './components/ui'
import { IngestProvider } from './lib/ingest'
import { ThemeProvider } from './lib/theme'
import { Assistant } from './pages/Assistant'
import { Dashboard } from './pages/Dashboard'
import { RepoDetail } from './pages/RepoDetail'
import { Repositories } from './pages/Repositories'
import { Settings } from './pages/Settings'

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <Dashboard /> },
      { path: '/repositories', element: <Repositories /> },
      { path: '/repositories/:id', element: <RepoDetail /> },
      { path: '/assistant', element: <Assistant /> },
      { path: '/settings', element: <Settings /> },
      { path: '*', element: <EmptyState title="Page not found" action={<Link to="/" className="text-accent hover:underline">Back to dashboard</Link>} /> },
    ],
  },
])

export default function App() {
  return (
    <ThemeProvider>
      <IngestProvider>
        <RouterProvider router={router} />
      </IngestProvider>
    </ThemeProvider>
  )
}
