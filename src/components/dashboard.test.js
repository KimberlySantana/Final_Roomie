import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import { mockHousehold } from '../data/mockData.js'

let vite
let App
const previousWindow = globalThis.window

before(async () => {
  vite = await createServer({
    configFile: false,
    plugins: [react()],
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
    logLevel: 'error',
    appType: 'custom',
  })
  App = (await vite.ssrLoadModule('/src/App.jsx')).default
})

after(async () => {
  globalThis.window = previousWindow
  await vite?.close()
})

function renderPage(hash, props = {}) {
  globalThis.window = { location: { hash } }
  return renderToStaticMarkup(createElement(App, {
    household: mockHousehold, chores: [], notifications: [], asOfDate: '2026-12-18', ...props,
  }))
}

test('dashboard sanitizes old explanations and preserves decision provenance', () => {
  const id = '550e8400-e29b-41d4-a716-446655440000'
  const html = renderPage('#dashboard', {
    plan: { id: 'draft', status: 'pending', assignments: [
      { id: 'a', title: 'Kitchen', assignedTo: 'casey', explanation: `AI-assisted: R1 can clean ${id}.` },
      { id: 'b', title: 'Trash', assignedTo: 'maya', explanation: 'Rule-based: Only Maya is available.' },
    ] },
  })
  assert.doesNotMatch(html, new RegExp(id + '|R1'))
  assert.match(html, /AI-assisted<\/b> the proposed item can clean a household item/)
  assert.match(html, /Rule-based<\/b> Only Maya is available/)
})

test('dashboard and profiles show unavailable rates when no chores are due', () => {
  const dashboard = renderPage('#dashboard')
  const summary = dashboard.match(/<section class="panel roommate-summary-panel">[\s\S]*?<\/section>/)?.[0]
  assert.ok(summary)
  assert.equal((summary.match(/<strong>—<\/strong>/g) || []).length, mockHousehold.members.length)
  const profiles = renderPage('#roommates')
  assert.match(profiles, /<b>—<\/b>/)
  assert.match(profiles, /class="profile-detail-percent">—/)
})

test('a due but incomplete chore displays a real zero percent rate', () => {
  const html = renderPage('#dashboard', {
    chores: [{ id: 'due', title: 'Kitchen', assignedTo: 'casey', dueDate: '2026-12-18', completed: false }],
  })
  const summary = html.match(/<section class="panel roommate-summary-panel">[\s\S]*?<\/section>/)?.[0]
  assert.match(summary, /<strong>0%<\/strong>/)
  assert.equal((summary.match(/<strong>—<\/strong>/g) || []).length, mockHousehold.members.length - 1)
})
