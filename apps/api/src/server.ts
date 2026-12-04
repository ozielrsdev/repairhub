import { serve } from '@hono/node-server'
import { createApp } from './app'
import { clientForToken, loadOrcamentoInput } from './data'
import { getModel } from './provider'

const app = createApp({
  getModel: () => getModel(),
  authenticate: async (token) => {
    const client = clientForToken(token)
    const { data, error } = await client.auth.getUser(token)
    return error || !data.user ? null : client
  },
  loadInput: loadOrcamentoInput,
})

const port = Number(process.env.API_PORT ?? 8787)
serve({ fetch: app.fetch, port }, () => console.log(`[api] http://localhost:${port}/api/saude`))
