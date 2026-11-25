import { ticket } from './bet.ts'

const check = (label: string, ok: boolean) => { if (!ok) throw new Error(`FAIL ${label}`) }

check('inside the spread stakes nothing', ticket(0.235, 0.23, 0.24, 1000) === null)
check('equal to the market stakes nothing', ticket(0.5, 0.5, 0.5, 1000) === null)

const yes = ticket(0.4, 0.233, 0.234, 1000)!
check('above the ask buys YES at the ask', yes.side === 'YES' && yes.price === 0.234)
check('quarter Kelly stake', yes.stake === 54)
check('shares = stake / price', Math.abs(yes.shares - 54 / 0.234) < 1e-9)

const no = ticket(0.1, 0.233, 0.234, 1000)!
check('below the bid buys NO at 1 - bid', no.side === 'NO' && Math.abs(no.price - 0.767) < 1e-9)
check('NO stake', no.stake === 143)

check('never more than a quarter of the bankroll', ticket(0.99, 0.01, 0.02, 1000)!.stake <= 250)
check('tiny edge stakes nothing', ticket(0.241, 0.23, 0.24, 1000) === null)
check('empty book on one side cannot be bought', ticket(0.01, 0, 0.02, 1000) === null && ticket(0.99, 0.98, 1, 1000) === null)

console.log('bet.ts ok')
