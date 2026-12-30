import type { Data } from './types'
import { migrateData } from './migrate'

export function parseFile(text: string): Data {
  return migrateData(JSON.parse(text))
}
