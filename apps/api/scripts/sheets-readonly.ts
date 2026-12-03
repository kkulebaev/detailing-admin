import { google } from 'googleapis'
import { serviceAccountAuth } from '../src/sheets.js'

export function buildSheetsClient(): ReturnType<typeof google.sheets> {
  const auth = serviceAccountAuth(['https://www.googleapis.com/auth/spreadsheets.readonly'])
  return google.sheets({ version: 'v4', auth })
}
