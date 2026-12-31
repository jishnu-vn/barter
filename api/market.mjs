import * as blob from '@vercel/blob'
import { endpoint } from '../cloud/adapter.mjs'

export default endpoint(blob, 'market/v1.sqlite')
