import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(), credentials: vi.fn(), graph: vi.fn(), read: vi.fn(), upload: vi.fn(),
  select: vi.fn(), eq: vi.fn(), single: vi.fn(), insert: vi.fn(), update: vi.fn(),
}))
vi.mock('@/lib/auth/account', () => ({ requireRole: mocks.requireRole, toErrorResponse: () => Response.json({}, { status: 403 }) }))
vi.mock('@/lib/whatsapp/template-route-helpers', () => ({ loadWabaCredentials: mocks.credentials }))
vi.mock('@/lib/whatsapp/leads/forms', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/whatsapp/leads/forms')>(), graphRequest: mocks.graph,
}))
vi.mock('@/lib/whatsapp/leads/edit', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/whatsapp/leads/edit')>(),
  readFlowJson: mocks.read, uploadFlowJson: mocks.upload,
}))

import { POST } from './route'
import { buildFlowJson } from '@/lib/whatsapp/leads/forms'
import { visualScreens } from '@/lib/whatsapp/leads/visual-editor'
import { flowRevision } from '@/lib/whatsapp/leads/edit'
import { builderForms } from '@/lib/whatsapp/leads/visual-builder'
const context = { params: Promise.resolve({ id: '123' }) }
const fields = [{ key: 'field_1', label: 'Name', type: 'text' as const, required: true }]
const request = () => new Request('https://example.test', { method: 'POST', body: JSON.stringify({ name: 'Updated', fields }) })

beforeEach(() => {
  vi.resetAllMocks()
  const query = { eq: mocks.eq, maybeSingle: mocks.single }
  mocks.eq.mockReturnValue(query)
  mocks.single.mockResolvedValue({ data: { meta_flow_id: '123', name: 'Original', status: 'PUBLISHED' } })
  mocks.insert.mockResolvedValue({ error: null })
  mocks.update.mockReturnValue({ eq: vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) }) })
  mocks.select.mockReturnValue(query)
  mocks.requireRole.mockResolvedValue({ accountId: 'account', supabase: {
    from: () => ({ select: mocks.select, insert: mocks.insert, update: mocks.update }),
  } })
  mocks.credentials.mockResolvedValue({ ok: true, wabaId: '456', accessToken: 'token' })
  mocks.read.mockResolvedValue(buildFlowJson(fields))
  mocks.graph.mockImplementation(async (path: string) => path.startsWith('123?')
    ? { name: 'Original', status: 'PUBLISHED', categories: ['LEAD_GENERATION'] } : { id: '789' })
})

describe('editing a lead form', () => {
  it('clones published flows and leaves the original untouched', async () => {
    const response = await POST(request(), context)
    expect(await response.json()).toEqual({ id: '789', cloned: true })
    const clone = mocks.graph.mock.calls[1][2] as FormData
    expect(clone.get('clone_flow_id')).toBe('123')
    expect(mocks.upload).toHaveBeenCalledWith('789', 'token', expect.any(Object))
    expect(mocks.eq).toHaveBeenCalledWith('account_id', 'account')
    expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({ account_id: 'account', meta_flow_id: '789', status: 'DRAFT' }))
  })
  it('updates a draft in place', async () => {
    mocks.graph.mockImplementation(async () => ({ name: 'Original', status: 'DRAFT' }))
    const response = await POST(request(), context)
    expect(await response.json()).toEqual({ id: '123', cloned: false })
    expect(mocks.upload).toHaveBeenCalledWith('123', 'token', expect.any(Object))
    expect(mocks.insert).not.toHaveBeenCalled()
  })
  it('rejects another account’s form before calling Meta', async () => {
    mocks.single.mockResolvedValue({ data: null })
    expect((await POST(request(), context)).status).toBe(404)
    expect(mocks.graph).not.toHaveBeenCalled()
  })
  it('validates input before cloning', async () => {
    const response = await POST(new Request('https://example.test', {
      method: 'POST', body: JSON.stringify({ name: '', fields }),
    }), context)
    expect(response.status).toBe(400)
    expect(mocks.upload).not.toHaveBeenCalled()
    expect(mocks.graph).toHaveBeenCalledTimes(1)
  })
  it('saves visual changes to a copy while preserving custom navigation', async () => {
    const original = { version: '7.0', screens: [{ id: 'START', title: 'Apply', layout: {
      type: 'SingleColumnLayout', children: [
        { type: 'TextBody', text: 'Welcome' },
        { type: 'Footer', label: 'Next', 'on-click-action': { name: 'navigate', next: { name: 'END' } } },
      ],
    } }] }
    mocks.read.mockResolvedValue(original)
    const id = visualScreens(original)[0].items[0].text.id
    const response = await POST(new Request('https://example.test', {
      method: 'POST', body: JSON.stringify({ name: 'Updated', changes: { [id]: 'Hello' } }),
    }), context)
    expect(response.status).toBe(200)
    const uploaded = mocks.upload.mock.calls[0][2]
    expect(JSON.stringify(uploaded)).toContain('"text":"Hello"')
    expect(JSON.stringify(uploaded)).toContain('"name":"navigate"')
  })
  it('rejects changes to navigation before creating a copy', async () => {
    const response = await POST(new Request('https://example.test', {
      method: 'POST', body: JSON.stringify({ name: 'Updated', changes: { '["screens",0,"id"]': 'OTHER' } }),
    }), context)
    expect(response.status).toBe(400)
    expect(mocks.insert).not.toHaveBeenCalled()
    expect(mocks.upload).not.toHaveBeenCalled()
  })
  it('saves builder changes and rejects stale form revisions', async () => {
    const original = buildFlowJson(fields)
    const form = builderForms(original)[0]
    const builders = { [form.id]: [{ ...form.questions[0], label: 'Your name' }] }
    const send = (revision: string) => POST(new Request('https://example.test', {
      method: 'POST', body: JSON.stringify({ name: 'Updated', builders, revision }),
    }), context)
    expect((await send('stale')).status).toBe(409)
    expect(mocks.insert).not.toHaveBeenCalled()
    expect((await send(flowRevision(original))).status).toBe(200)
    expect(JSON.stringify(mocks.upload.mock.calls[0][2])).toContain('Your name')
  })
})
