import { describe, expect, it } from 'vitest'
import { buildFlowJson } from './forms'
import { fieldsFromFlow, isMetaAssetUrl, validFlowJson } from './edit'

const fields = [
  { key: 'field_1', label: 'Full name', type: 'text' as const, required: true },
  { key: 'field_2', label: 'Role', type: 'choice' as const, required: false, options: ['College', 'Area'] },
]

describe('lead form editing', () => {
  it('round trips the visual editor fields without losing the definition', () => {
    expect(fieldsFromFlow(buildFlowJson(fields))).toEqual(fields)
  })
  it('keeps custom layouts and nonstandard keys out of the visual editor', () => {
    expect(fieldsFromFlow({ ...buildFlowJson(fields), data_api_version: '3.0' })).toBeNull()
    expect(fieldsFromFlow(buildFlowJson([{ ...fields[0], key: 'custom_name' }]))).toBeNull()
  })
  it('rejects invalid and oversized definitions', () => {
    expect(validFlowJson(null)).toBe(false)
    expect(validFlowJson({ version: '6.3', screens: [] })).toBe(false)
    expect(validFlowJson({ version: '6.3', screens: [{ id: 'A', text: 'x'.repeat(1_000_001) }] })).toBe(false)
    expect(validFlowJson(buildFlowJson(fields))).toBe(true)
  })
  it('only accepts HTTPS Meta asset hosts without credentials or ports', () => {
    expect(isMetaAssetUrl('https://lookaside.fbsbx.com/file')).toBe(true)
    expect(isMetaAssetUrl('https://scontent.xx.fbcdn.net/file')).toBe(true)
    for (const url of ['http://facebook.com/file', 'https://facebook.com.evil.test/file',
      'https://user@facebook.com/file', 'https://facebook.com:8443/file', 'https://127.0.0.1/file'])
      expect(isMetaAssetUrl(url)).toBe(false)
  })
})
