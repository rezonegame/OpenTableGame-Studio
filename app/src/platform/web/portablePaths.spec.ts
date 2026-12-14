import { expect, it } from 'vitest'
import { rebasePath, restoreRoots } from './portablePaths'
import { parentOf } from './fileDialog'
import { projectIdentity } from '../../features/app-state/model/appState'

const before = { projectRoot: 'D:\\Games', libraryRoot: 'D:\\OC\\资料库' }
const after = { projectRoot: '/Volumes/Work/Games', libraryRoot: '/Volumes/Work/OC/资料库' }
it('moves app indexes across operating systems without touching external data', () => {
  const projects = { lastParentPath:'d:\\games', recent:['D:/Games/Deck','D:/Games2/Deck','D:/OC/资料库/牌','X:/External'], workspaces:{'D:/Games/Deck':{}} }
  restoreRoots({'app-state': {projects},portableRoots:before},after)
  expect(projects.lastParentPath).toBe(after.projectRoot)
  expect(projects.recent).toEqual(['/Volumes/Work/Games/Deck','D:/Games2/Deck','/Volumes/Work/OC/资料库/牌','X:/External'])
  expect(Object.keys(projects.workspaces)).toEqual(['/Volumes/Work/Games/Deck'])
  expect(rebasePath('/Volumes/Work/Games/Deck',after,before)).toBe('D:/Games/Deck')
  expect(rebasePath('D:/Games/../Other',before,after)).toBe('D:/Games/../Other')
})
it('preserves POSIX case and drive identities', () => {
  expect(projectIdentity('/Work/Foo')).not.toBe(projectIdentity('/Work/foo'))
  expect(projectIdentity('D:/Foo')).toBe(projectIdentity('d:/foo'))
})
it.each([['/','/'],['/Users','/'],['C:\\','C:\\'],['C:\\Data','C:\\'],['\\\\disk\\share','\\\\disk\\share']])('keeps roots reachable from %s',(s,expected) => {
  expect(parentOf(s)).toBe(expected)
})
