import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { GmcpDispatcher, initCoreHandlers } from '../connection/GmcpDispatcher'
import { useRoomStore } from '../stores/roomStore'
import { MapPanel } from './MapPanel'

vi.mock('../connection/WebSocketClient', () => ({ WebSocketClient: { send: vi.fn() } }))

it('keeps the orchard centered and earlier rooms visible after short moves', () => {
  initCoreHandlers()
  const visit = (num: string, name: string, exits: Record<string, {id: string; name: string}>) =>
    GmcpDispatcher.dispatch('Room.Info', {num, name, exits, area: 'Brackenford', environment: 'outdoors'})
  visit('island', 'Disconnected room', {})
  visit('green', 'The Village Green', {s: {id: 'market', name: 'Market Row'}})
  useRoomStore.getState().setLastDirection('s')
  visit('market', 'Market Row', {n: {id: 'green', name: 'The Village Green'}, w: {id: 'orchard', name: 'The Cider Orchard'}})
  useRoomStore.getState().setLastDirection('w')
  visit('orchard', 'The Cider Orchard', {e: {id: 'market', name: 'Market Row'}})
  render(<MapPanel />)
  const here = screen.getByTitle('The Cider Orchard')
  expect(here.getAttribute('aria-current')).toBe('location')
  expect(screen.queryByTitle('Disconnected room')).toBeNull()
  const cells = Array.from(here.parentElement!.children)
  const center = cells.indexOf(here)
  expect(cells[center + 1].childElementCount).toBe(1)
  expect(cells[center + 2]).toBe(screen.getByTitle('Market Row'))
  expect(cells.indexOf(screen.getByTitle('The Village Green'))).toBeLessThan(center)
})
