import { describe, expect, it } from 'vitest'
import { base64Bytes, fitWithin } from './imageCompress'

describe('screenshot compression helpers', () => {
  it('fits the long edge to 1600px and keeps the aspect ratio', () => {
    expect(fitWithin(3200, 1600)).toEqual({ width: 1600, height: 800 })
    expect(fitWithin(1170, 2532)).toEqual({ width: 739, height: 1600 })
  })
  it('does not enlarge small images', () => {
    expect(fitWithin(640, 480)).toEqual({ width: 640, height: 480 })
  })
  it('measures base64 payload size', () => {
    expect(base64Bytes(btoa('hello'))).toBe(5)
    expect(base64Bytes(btoa('hi'))).toBe(2)
    expect(base64Bytes(btoa('abc'))).toBe(3)
  })
})
