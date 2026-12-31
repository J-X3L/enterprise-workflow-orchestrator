import { createRoot } from 'react-dom/client'
import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom'
import { Activity as Pulse, LayoutDashboard, Plug, Workflow as Flow } from 'lucide-react'
import '@fontsource-variable/sora'
import '@fontsource-variable/instrument-sans'
import './index.css'
import { Builder } from './builder'
import { ROLES, whyNot } from './engine'
import { Activity, ConnectionsPage, Overview, RequestPage, Workflows } from './pages'
import { setMe, startEngine, useMe, useStore } from './store'
import { Page } from './ui'

const NAV = [['/', 'Overview', LayoutDashboard], ['/workflows', 'Workflows', Flow], ['/connections', 'Connections', Plug], ['/activity', 'Activity', Pulse]] as const

function App() {
  const me = useMe()
  const { people, requests } = useStore()
  const waiting = requests.filter((r) => !whyNot(r, me)).length
  return (
    <div className="lg:grid lg:grid-cols-[15rem_1fr]">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-3 bg-ink p-4 text-white lg:sticky lg:top-0 lg:h-dvh lg:flex-col lg:items-stretch lg:gap-8 lg:p-5">
        <NavLink to="/" className="title flex items-center gap-2.5 text-lg sm:text-xl"><img src="/favicon.svg" alt="" className="size-8" /> Orchestrator</NavLink>
        <nav aria-label="Main" className="order-last flex w-full gap-1 overflow-x-auto lg:order-none lg:flex-col">
          {NAV.map(([to, name, Icon]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `flex min-h-11 items-center gap-3 rounded-xl px-2 text-[0.95rem] font-semibold sm:px-3 whitespace-nowrap transition ${isActive ? 'bg-white text-ink' : 'text-white/85 hover:bg-white/12'}`}>
              <Icon size={18} aria-hidden className="max-sm:hidden" /> {name}
              {to === '/' && waiting > 0 && <span aria-label={`${waiting} waiting for you`} className="ml-auto grid h-6 min-w-6 place-items-center rounded-full bg-sun px-1.5 text-sm font-bold text-ink">{waiting}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto lg:mt-auto lg:ml-0">
          <label htmlFor="me" className="mb-1.5 block text-sm font-semibold max-lg:sr-only">Viewing as</label>
          <select id="me" value={me.id} onChange={(e) => setMe(e.target.value)} className="min-h-11 w-full max-w-40 lg:max-w-none rounded-xl bg-white px-3 font-semibold text-ink">
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}, {p.role === 'approver' ? p.team : ROLES[p.role].name}</option>)}
          </select>
          <p className="mt-2 text-sm text-white/80 max-lg:hidden">{ROLES[me.role].about}</p>
        </div>
      </header>
      <main className="min-w-0">
        <Routes>
          <Route path="/" element={<Overview />} />
          <Route path="/workflows" element={<Workflows />} />
          <Route path="/workflows/:id" element={<Builder />} />
          <Route path="/requests/:id" element={<RequestPage />} />
          <Route path="/connections" element={<ConnectionsPage />} />
          <Route path="/activity" element={<Activity />} />
          <Route path="*" element={<Page title="Page not found"><NavLink to="/" className="btn">Go to the overview</NavLink></Page>} />
        </Routes>
      </main>
    </div>
  )
}

startEngine()
createRoot(document.getElementById('root')!).render(<BrowserRouter><App /></BrowserRouter>)
