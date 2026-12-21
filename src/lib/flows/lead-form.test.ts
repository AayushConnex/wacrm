import { describe, expect, it } from 'vitest'
import { validateFlowForActivation } from './validate'
import { outgoingSlots, applyEdgeConnection } from './edges'

describe('lead form flow node', () => {
  const flow = { name: 'Lead flow', trigger_type: 'keyword' as const,
    trigger_config: { keywords: ['hi'] }, entry_node_id: 'start' }
  const node = { node_key: 'form', node_type: 'send_lead_form' as const,
    config: { flow_id: '123', body: 'Please fill this in', cta: 'Open form', next_node_key: 'end' } }
  const nodes = [{ node_key: 'start', node_type: 'start' as const, config: { next_node_key: 'form' } },
    node, { node_key: 'end', node_type: 'end' as const, config: {} }]
  it('advances to the next node and validates', () => {
    expect(validateFlowForActivation(flow, nodes)).toEqual([])
    expect(outgoingSlots(node)).toEqual([{ id: 'next', label: 'Next' }])
    expect(applyEdgeConnection(node, 'next', 'other')).toEqual({ next_node_key: 'other' })
  })
  it('rejects incomplete forms and missing edges', () => {
    const issues = validateFlowForActivation(flow, [nodes[0], { ...node, config: {} }, nodes[2]])
    expect(issues.map((issue) => issue.field)).toEqual(expect.arrayContaining(['flow_id', 'body', 'cta', 'next_node_key']))
  })
})
