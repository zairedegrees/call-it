import { chosen } from './pick.ts'

function check(name: string, ok: boolean) {
  if (!ok) throw new Error(`FAIL ${name}`)
}
const shown = ['a', 'b', 'c']
check('the model\'s numbers start at 1 and keep its order', chosen([3, 1], shown).join() === 'c,a')
check('a number that was not on the list is dropped, a repeated one counts once', chosen([2, 9, 0, 2], shown).join() === 'b')
check('no match means nothing to offer', chosen([], shown).length === 0)
console.log('pick.ts ok')
