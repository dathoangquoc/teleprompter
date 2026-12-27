import { describe, expect, it } from 'vitest'
import { MAX_FRAME_BYTES, parseClientFrame, parseServerMessage } from '../shared/protocol'

const script = (content: string) => JSON.stringify({ type: 'script:sync', title: 'Script', content, revision: 1 })

describe('room protocol', () => {
  it('measures UTF-8 bytes rather than string length', () => {
    const headerBytes = script('').length
    const content = 'é'.repeat(Math.floor((MAX_FRAME_BYTES - headerBytes) / 2))
    expect(parseClientFrame(script(content))).toMatchObject({ ok: true })
    expect(parseClientFrame(script(`${content}é`))).toMatchObject({ ok: false, code: 'frame-too-large' })
  })

  it.each(['{', 'null', '[]', '{"type":"playback:seek","progress":1e999}',
    '{"type":"playback:seek","progress":-0.2}', '{"type":"playback:set","isPlaying":true,"countdown":1}',
    '{"type":"script:sync","title":"x","content":"y","revision":2.5}',
    '{"type":"script:sync","title":"x","content":"\\ud800","revision":1}',
    '{"type":"settings:patch","patch":{"speedWpm":301}}',
    '{"type":"settings:patch","patch":{"__proto__":{"mirrorX":true}}}',
    '{"type":"settings:patch","patch":{"mirrorX":"true"}}',
  ])('rejects invalid input %s', (frame) => {
    expect(parseClientFrame(frame)).toMatchObject({ ok: false, code: 'invalid-message' })
  })

  it('rejects binary frames and accepts the no-active-block sentinel', () => {
    expect(parseClientFrame(new ArrayBuffer(1))).toMatchObject({ ok: false, code: 'invalid-message' })
    expect(parseClientFrame('{"type":"display:telemetry","progress":0.3,"activeBlockIndex":-1,"remainingSeconds":2.5,"isPlaying":false}')).toMatchObject({ ok: true })
  })

  it('validates server messages and rejects invalid nested payloads', () => {
    expect(parseServerMessage('{"type":"room:peers","peers":{"displays":1,"controllers":2}}')).toMatchObject({ type: 'room:peers' })
    expect(parseServerMessage('{"type":"event","message":{"type":"playback:seek","progress":2}}')).toBeNull()
    expect(parseServerMessage('{"type":"room:state","state":{},"peers":{"displays":1,"controllers":0}}')).toBeNull()
  })
})
