import 'dotenv/config'
import { readiness } from '../server/readiness.ts'

console.log(JSON.stringify(readiness(), null, 2))
