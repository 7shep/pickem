import './App.css'

import { getSupabaseBrowserClient } from './lib/supabase/client'
import { getSupabaseConfigSummary, supabaseEnv } from './lib/supabase/env'

function App() {
  const clientStatus = supabaseEnv.configured
    ? `Ready: ${getSupabaseBrowserClient().auth ? 'browser client initialized' : 'client unavailable'}`
    : 'Waiting for local or hosted Supabase credentials'

  return (
    <main className="app-shell">
      <section className="hero-panel">
        <p className="eyebrow">Backend Foundation</p>
        <h1>Pickem is wired for Supabase.</h1>
        <p className="lede">
          The repo now includes the local Supabase project, the first database
          migration, and a privileged MLB sync function. Frontend app code will
          consume the shared browser client from <code>src/lib/supabase/client.ts</code>.
        </p>
      </section>

      <section className="status-grid" aria-label="Backend setup status">
        <article className="status-card">
          <h2>Frontend Env</h2>
          <p>{getSupabaseConfigSummary()}</p>
        </article>

        <article className="status-card">
          <h2>Browser Client</h2>
          <p>{clientStatus}</p>
        </article>

        <article className="status-card">
          <h2>Database</h2>
          <p>
            Core sports, teams, games, leagues, league members, picks, RLS, and
            the leaderboard view live in the initial Supabase migration.
          </p>
        </article>

        <article className="status-card">
          <h2>MLB Sync</h2>
          <p>
            <code>sync-mlb-schedule</code> upserts schedule data and final
            results through a privileged server-side path.
          </p>
        </article>
      </section>

      <section className="checklist-panel">
        <h2>Next local steps</h2>
        <ol>
          <li>Copy <code>.env.example</code> to <code>.env.local</code>.</li>
          <li>Run <code>npm run supabase:start</code>.</li>
          <li>Run <code>npm run supabase:status</code> to inspect local keys.</li>
          <li>Serve or deploy the MLB sync function when you are ready.</li>
        </ol>
      </section>
    </main>
  )
}

export default App
