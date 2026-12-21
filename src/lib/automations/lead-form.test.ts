import { describe, expect, it } from 'vitest'
import { validateStepsForActivation } from './validate'
import { triggerMatches } from './engine'
import type { Automation } from '@/types'

describe('lead form automations', () => {
  it('validates form actions before activation', () => {
    expect(validateStepsForActivation([{ step_type: 'send_lead_form',
      step_config: { flow_id: '12345', body: 'Please complete this form', cta: 'Open form' } }])).toEqual([])
    expect(validateStepsForActivation([{ step_type: 'send_lead_form', step_config: {} }])
      .map((issue) => issue.path)).toEqual(['steps[0].flow_id', 'steps[0].body', 'steps[0].cta'])
  })
  it('matches the selected form or any form when no filter is set', () => {
    const automation = { trigger_type: 'lead_form_submitted', trigger_config: { form_key: 'meta:123' } } as unknown as Automation
    expect(triggerMatches(automation, { lead_form_key: 'meta:123' })).toBe(true)
    expect(triggerMatches(automation, { lead_form_key: 'meta:456' })).toBe(false)
    expect(triggerMatches({ ...automation, trigger_config: {} }, { lead_form_key: 'meta:456' })).toBe(true)
    expect(triggerMatches({ ...automation, trigger_config: {} }, {})).toBe(false)
  })
})
