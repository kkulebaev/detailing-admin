import { google } from 'googleapis'
import { env } from '../src/env.js'

export function buildSheetsClient(): ReturnType<typeof google.sheets> {
  const raw = Buffer.from(env.GOOGLE_SERVICE_ACCOUNT_JSON_B64, 'base64').toString('utf-8')
  const credentials = JSON.parse(raw) as Record<string, unknown>
  const auth = new google.auth.GoogleAuth({
    credentials,
    scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
  })
  return google.sheets({ version: 'v4', auth })
}
