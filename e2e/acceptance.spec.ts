import { expect, test, type Page } from '@playwright/test'

interface MockDb {
  users: Record<string, { id: string; email: string; full_name: string }>
  buses: Array<{
    id: string
    registration_number: string
    name: string | null
    route: string | null
    registration_year: number | null
    brake_date: string | null
    created_at: string
    updated_at: string
  }>
  bus_owners: Array<{ bus_id: string; owner_id: string; created_at: string }>
  bus_managers: Array<{ bus_id: string; manager_id: string; created_at: string }>
  daily_sheets: Array<Record<string, unknown>>
  daily_sheet_custom_fields: Array<{
    id: string
    sheet_id: string
    label: string
    amount: number
    created_at: string
  }>
  bus_tax_records: Array<{
    id: string
    bus_id: string
    due_date: string
    amount: number | null
    status: 'pending' | 'paid'
    paid_date: string | null
    notes: string | null
    created_at: string
    updated_at: string
  }>
  bus_insurance: Array<{
    id: string
    bus_id: string
    policy_number: string | null
    provider: string | null
    start_date: string | null
    expiry_date: string
    premium_amount: number | null
    created_at: string
    updated_at: string
  }>
  bus_tyres: Array<{
    id: string
    bus_id: string
    position_label: string
    purchase_date: string | null
    purchase_amount: number | null
    serial_number: string | null
    case_number: number
    notes: string | null
    created_at: string
    updated_at: string
  }>
  bus_tyre_cases: Array<{
    id: string
    tyre_id: string
    bus_id: string
    case_number: number
    case_type: 'initial' | 'resole'
    event_date: string
    amount: number
    serial_number: string | null
    notes: string | null
    created_at: string
  }>
  bus_tyre_positions: Array<{
    id: string
    tyre_id: string
    bus_id: string
    position_label: string
    changed_date: string
    notes: string | null
    created_at: string
  }>
  mechanical_works: Array<Record<string, unknown>>
  non_mechanical_labor: Array<Record<string, unknown>>
  bus_break_expenses: Array<Record<string, unknown>>
  bus_member_invites: Array<{
    id: string
    bus_id: string
    invited_email: string
    role: 'owner' | 'manager'
    code: string
    status: 'invited' | 'requested' | 'approved' | 'rejected' | 'cancelled'
    invited_by: string
    requested_by: string | null
    requester_name: string | null
    requested_at: string | null
    reviewed_at: string | null
    created_at: string
  }>
  app_admins: Array<{ user_id: string; created_at: string }>
}

function getTodayIST(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function getPriorMonthDate(): string {
  const d = new Date()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() - 1)
  d.setUTCDate(15)
  return d.toISOString().slice(0, 10)
}

function daysFromToday(offsetDays: number): string {
  const [y, m, d] = getTodayIST().split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + offsetDays)).toISOString().slice(0, 10)
}

function makeHs256Jwt(userId: string, email: string): string {
  const b64 = (obj: unknown) =>
    Buffer.from(JSON.stringify(obj)).toString('base64url')
  const header = b64({ alg: 'HS256', typ: 'JWT' })
  const payload = b64({
    sub: userId,
    email,
    role: 'authenticated',
    aud: 'authenticated',
    exp: 9999999999,
  })
  return `${header}.${payload}.${b64('mocksignature')}`
}

function createInitialDb(): MockDb {
  const today = getTodayIST()
  const priorDate = getPriorMonthDate()
  return {
    users: {
      'owner-1': { id: 'owner-1', email: 'owner1@example.com', full_name: 'Owner One' },
      'owner-2': { id: 'owner-2', email: 'owner2@example.com', full_name: 'Owner Two' },
      'mgr-1': { id: 'mgr-1', email: 'manager@example.com', full_name: 'Manager One' },
      'new-mgr': { id: 'new-mgr', email: 'newmgr@example.com', full_name: 'New Manager' },
      'admin-1': { id: 'admin-1', email: 'admin@example.com', full_name: 'App Admin' },
    },
    buses: [
      {
        id: 'bus-1',
        registration_number: 'KL07AB1234',
        name: 'Sreedevi',
        route: 'Kochi - Thrissur',
        registration_year: 2020,
        brake_date: '2027-03-10',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      {
        id: 'bus-2',
        registration_number: 'KL08CD5678',
        name: 'Kaveri',
        route: 'Thrissur - Palakkad',
        registration_year: 2019,
        brake_date: '2027-04-15',
        created_at: '2026-01-02T00:00:00Z',
        updated_at: '2026-01-02T00:00:00Z',
      },
      {
        id: 'bus-3',
        registration_number: 'KL09EF9012',
        name: 'Malabar',
        route: 'Kozhikode - Kannur',
        registration_year: 2022,
        brake_date: '2027-05-20',
        created_at: '2026-01-03T00:00:00Z',
        updated_at: '2026-01-03T00:00:00Z',
      },
    ],
    bus_owners: [
      { bus_id: 'bus-1', owner_id: 'owner-1', created_at: '2026-01-01T00:00:00Z' },
      { bus_id: 'bus-1', owner_id: 'owner-2', created_at: '2026-01-01T00:00:00Z' },
      { bus_id: 'bus-2', owner_id: 'owner-1', created_at: '2026-01-02T00:00:00Z' },
      { bus_id: 'bus-3', owner_id: 'owner-1', created_at: '2026-01-03T00:00:00Z' },
    ],
    bus_managers: [
      { bus_id: 'bus-1', manager_id: 'mgr-1', created_at: '2026-01-05T00:00:00Z' },
    ],
    daily_sheets: [
      {
        id: 'sheet-old-1',
        bus_id: 'bus-1',
        sheet_date: priorDate,
        driver_name: 'Suresh',
        conductor_name: 'Manoj',
        cleaner_name: 'Babu',
        driver_wage: 1200,
        conductor_wage: 1000,
        cleaner_wage: 600,
        diesel: 4000,
        oil_grease: 0,
        tyre: 0,
        spare_parts: 0,
        workshop: 0,
        stand_fee: 55,
        washing: 100,
        others_amount: 0,
        others_note: null,
        collection: 11000,
        created_by: 'owner-1',
        created_at: '2026-02-10T00:00:00Z',
        updated_at: '2026-02-10T00:00:00Z',
      },
    ],
    daily_sheet_custom_fields: [],
    bus_tax_records: [
      {
        id: 'tax-1',
        bus_id: 'bus-1',
        due_date: '2026-05-14',
        amount: null,
        status: 'pending',
        paid_date: null,
        notes: null,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ],
    bus_insurance: [
      {
        id: 'ins-1',
        bus_id: 'bus-1',
        policy_number: 'POL-2026-100',
        provider: 'New India Assurance',
        start_date: '2025-12-01',
        expiry_date: daysFromToday(12),
        premium_amount: 38000,
        created_at: '2025-12-01T00:00:00Z',
        updated_at: '2025-12-01T00:00:00Z',
      },
    ],
    bus_tyres: [
      {
        id: 'tyre-1',
        bus_id: 'bus-1',
        position_label: 'Front Left',
        purchase_date: '2026-01-15',
        purchase_amount: 22000,
        serial_number: 'MRF-1001',
        case_number: 1,
        notes: 'Original fitment',
        created_at: '2026-01-15T00:00:00Z',
        updated_at: '2026-01-15T00:00:00Z',
      },
    ],
    bus_tyre_cases: [
      {
        id: 'case-1',
        tyre_id: 'tyre-1',
        bus_id: 'bus-1',
        case_number: 1,
        case_type: 'initial',
        event_date: '2026-01-15',
        amount: 0,
        serial_number: 'MRF-1001',
        notes: 'Original fitment',
        created_at: '2026-01-15T00:00:00Z',
      },
    ],
    bus_tyre_positions: [
      {
        id: 'pos-1',
        tyre_id: 'tyre-1',
        bus_id: 'bus-1',
        position_label: 'Front Left',
        changed_date: '2026-01-15',
        notes: 'Initial fitment position',
        created_at: '2026-01-15T00:00:00Z',
      },
    ],
    mechanical_works: [],
    non_mechanical_labor: [],
    bus_break_expenses: [],
    bus_member_invites: [],
    app_admins: [{ user_id: 'admin-1', created_at: '2026-01-01T00:00:00Z' }],
  }
  void today
}

function parseFilterVal(raw: string | null): { op: string; val: string } | null {
  if (!raw) return null
  const idx = raw.indexOf('.')
  if (idx === -1) return null
  return { op: raw.slice(0, idx), val: raw.slice(idx + 1) }
}

function applyPostgrestFilters(
  rows: Array<Record<string, unknown>>,
  params: URLSearchParams
): Array<Record<string, unknown>> {
  let out = [...rows]
  for (const [key, raw] of params.entries()) {
    if (['select', 'order', 'limit', 'on_conflict'].includes(key)) continue
    const f = parseFilterVal(raw)
    if (!f) continue
    if (f.op === 'eq') {
      out = out.filter((r) => String(r[key] ?? '') === f.val)
    } else if (f.op === 'gte') {
      out = out.filter((r) => String(r[key] ?? '') >= f.val)
    } else if (f.op === 'lte') {
      out = out.filter((r) => String(r[key] ?? '') <= f.val)
    } else if (f.op === 'in') {
      const vals = f.val.replace(/^\(|\)$/g, '').split(',').filter(Boolean)
      out = out.filter((r) => vals.includes(String(r[key] ?? '')))
    }
  }
  const orderParam = params.get('order')
  if (orderParam) {
    const [col, dir] = orderParam.split('.')
    out.sort((a, b) => {
      const av = String(a[col] ?? '')
      const bv = String(b[col] ?? '')
      return dir === 'desc' ? bv.localeCompare(av) : av.localeCompare(bv)
    })
  }
  const limitParam = params.get('limit')
  if (limitParam) {
    out = out.slice(0, Number(limitParam))
  }
  return out
}

async function attachMockSupabase(page: Page, db: MockDb, activeUserId: string) {
  page.on('pageerror', (err) => console.log('[PAGE ERROR]', err.message))

  const user = db.users[activeUserId]
  const jwt = makeHs256Jwt(user.id, user.email)
  const expiresAt = Math.floor(Date.now() / 1000) + 3600
  const userPayload = {
    id: user.id,
    email: user.email,
    aud: 'authenticated',
    role: 'authenticated',
    user_metadata: { full_name: user.full_name },
  }

  await page.route('**/auth/v1/.well-known/jwks.json', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ keys: [] }),
    })
  })

  await page.route('**/auth/v1/token*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        access_token: jwt,
        refresh_token: 'mock-refresh',
        expires_in: 3600,
        expires_at: expiresAt,
        token_type: 'bearer',
        user: userPayload,
      }),
    })
  })

  await page.route('**/auth/v1/user', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(userPayload),
    })
  })

  await page.route('**/realtime/v1/**', async (route) => {
    await route.abort()
  })

  await page.route('**/rest/v1/rpc/**', async (route) => {
    const url = new URL(route.request().url())
    const rpcName = url.pathname.split('/rest/v1/rpc/')[1]
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>

    if (rpcName === 'create_bus_with_owner') {
      const id = `bus-${db.buses.length + 1}`
      const bus = {
        id,
        registration_number: String(body.p_registration_number).trim().toUpperCase(),
        name: (body.p_name as string | null) ?? null,
        route: (body.p_route as string | null) ?? null,
        registration_year:
          body.p_registration_year != null ? Number(body.p_registration_year) : null,
        brake_date: (body.p_brake_date as string | null) ?? null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }
      db.buses.push(bus)
      db.bus_owners.push({ bus_id: id, owner_id: activeUserId, created_at: bus.created_at })
      if (body.p_insurance_expiry_date) {
        db.bus_insurance.push({
          id: `ins-${db.bus_insurance.length + 1}`,
          bus_id: id,
          policy_number: 'Initial Policy',
          provider: null,
          start_date: (body.p_insurance_start_date as string | null) ?? null,
          expiry_date: String(body.p_insurance_expiry_date),
          premium_amount: null,
          created_at: bus.created_at,
          updated_at: bus.created_at,
        })
      }
      const today = getTodayIST()
      const yr = Number(today.slice(0, 4))
      const lastPaid = (body.p_last_tax_paid_due_date as string | null) ?? null
      for (const dt of [`${yr}-02-14`, `${yr}-05-14`, `${yr}-08-14`, `${yr}-11-14`]) {
        const isPaid = Boolean(lastPaid && dt <= lastPaid)
        db.bus_tax_records.push({
          id: `tax-${db.bus_tax_records.length + 1}`,
          bus_id: id,
          due_date: dt,
          amount: null,
          status: isPaid ? 'paid' : 'pending',
          paid_date: isPaid ? (dt <= today ? dt : today) : null,
          notes: isPaid ? 'Marked paid during registration' : null,
          created_at: bus.created_at,
          updated_at: bus.created_at,
        })
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(bus) })
      return
    }

    if (rpcName === 'save_daily_sheet') {
      const busId = String(body.p_bus_id)
      const sheetDate = String(body.p_sheet_date)
      const sheetId = body.p_sheet_id ? String(body.p_sheet_id) : null
      let savedId = sheetId
      if (!sheetId) {
        const dup = db.daily_sheets.find(
          (s) => s.bus_id === busId && s.sheet_date === sheetDate
        )
        if (dup) {
          await route.fulfill({
            status: 400,
            contentType: 'application/json',
            body: JSON.stringify({ message: `DUPLICATE_SHEET_DATE:${dup.id}` }),
          })
          return
        }
        savedId = `sheet-${db.daily_sheets.length + 1}`
        db.daily_sheets.push({
          id: savedId,
          bus_id: busId,
          sheet_date: sheetDate,
          driver_name: body.p_driver_name ?? null,
          conductor_name: body.p_conductor_name ?? null,
          cleaner_name: body.p_cleaner_name ?? null,
          driver_wage: Number(body.p_driver_wage ?? 0),
          conductor_wage: Number(body.p_conductor_wage ?? 0),
          cleaner_wage: Number(body.p_cleaner_wage ?? 0),
          diesel: Number(body.p_diesel ?? 0),
          oil_grease: Number(body.p_oil_grease ?? 0),
          tyre: Number(body.p_tyre ?? 0),
          spare_parts: Number(body.p_spare_parts ?? 0),
          workshop: Number(body.p_workshop ?? 0),
          stand_fee: Number(body.p_stand_fee ?? 55),
          washing: Number(body.p_washing ?? 0),
          others_amount: Number(body.p_others_amount ?? 0),
          others_note: body.p_others_note ?? null,
          collection: Number(body.p_collection ?? 0),
          created_by: activeUserId,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
      } else {
        const existing = db.daily_sheets.find((s) => s.id === sheetId)
        if (existing) {
          Object.assign(existing, {
            sheet_date: sheetDate,
            driver_name: body.p_driver_name ?? null,
            conductor_name: body.p_conductor_name ?? null,
            cleaner_name: body.p_cleaner_name ?? null,
            driver_wage: Number(body.p_driver_wage ?? 0),
            conductor_wage: Number(body.p_conductor_wage ?? 0),
            cleaner_wage: Number(body.p_cleaner_wage ?? 0),
            diesel: Number(body.p_diesel ?? 0),
            oil_grease: Number(body.p_oil_grease ?? 0),
            tyre: Number(body.p_tyre ?? 0),
            spare_parts: Number(body.p_spare_parts ?? 0),
            workshop: Number(body.p_workshop ?? 0),
            stand_fee: Number(body.p_stand_fee ?? 55),
            washing: Number(body.p_washing ?? 0),
            others_amount: Number(body.p_others_amount ?? 0),
            others_note: body.p_others_note ?? null,
            collection: Number(body.p_collection ?? 0),
          })
        }
        db.daily_sheet_custom_fields = db.daily_sheet_custom_fields.filter(
          (c) => c.sheet_id !== sheetId
        )
      }

      const cfs = (body.p_custom_fields as Array<{ label: string; amount: number }>) ?? []
      for (const cf of cfs) {
        db.daily_sheet_custom_fields.push({
          id: `cf-${db.daily_sheet_custom_fields.length + 1}`,
          sheet_id: savedId!,
          label: cf.label,
          amount: Number(cf.amount),
          created_at: new Date().toISOString(),
        })
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(savedId),
      })
      return
    }

    if (rpcName === 'create_bus_member_invite') {
      const busId = String(body.p_bus_id)
      const email = String(body.p_email ?? '').trim().toLowerCase()
      const role = body.p_role === 'owner' ? 'owner' : 'manager'
      const code = String(body.p_code ?? '').trim()
      const existing = db.bus_member_invites.find(
        (i) =>
          i.bus_id === busId &&
          i.invited_email === email &&
          (i.status === 'invited' || i.status === 'requested')
      )
      if (existing) {
        existing.role = role
        existing.code = code
        existing.status = 'invited'
        existing.invited_by = activeUserId
        existing.requested_by = null
        existing.requested_at = null
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(existing.id),
        })
        return
      }
      const id = `inv-${db.bus_member_invites.length + 1}`
      db.bus_member_invites.push({
        id,
        bus_id: busId,
        invited_email: email,
        role,
        code,
        status: 'invited',
        invited_by: activeUserId,
        requested_by: null,
        requester_name: null,
        requested_at: null,
        reviewed_at: null,
        created_at: new Date().toISOString(),
      })
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(id) })
      return
    }

    if (rpcName === 'request_bus_member_access') {
      const email = String(body.p_email ?? '').trim().toLowerCase()
      const code = String(body.p_code ?? '').trim()
      const callerEmail = (db.users[activeUserId]?.email ?? '').toLowerCase()
      if (callerEmail !== email) {
        await route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({
            message: `Please enter the exact email address you signed in with (${callerEmail})`,
          }),
        })
        return
      }
      const matched = db.bus_member_invites.filter(
        (i) => i.invited_email === email && i.status === 'invited' && i.code === code
      )
      if (matched.length === 0) {
        await route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({
            message: 'No matching invite found for this email and password/code',
          }),
        })
        return
      }
      const now = new Date().toISOString()
      const rows = matched.map((inv) => {
        inv.status = 'requested'
        inv.requested_by = activeUserId
        inv.requester_name = db.users[activeUserId]?.full_name ?? email
        inv.requested_at = now
        const bus = db.buses.find((b) => b.id === inv.bus_id)
        return {
          invite_id: inv.id,
          bus_id: inv.bus_id,
          registration_number: bus?.registration_number ?? '',
          bus_name: bus?.name ?? null,
          role: inv.role,
        }
      })
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) })
      return
    }

    if (rpcName === 'review_bus_member_request') {
      const invId = String(body.p_invite_id)
      const approve = Boolean(body.p_approve)
      const inv = db.bus_member_invites.find((i) => i.id === invId)
      if (!inv || inv.status !== 'requested' || !inv.requested_by) {
        await route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Invite request not found' }),
        })
        return
      }
      if (approve) {
        if (inv.role === 'owner') {
          db.bus_owners.push({
            bus_id: inv.bus_id,
            owner_id: inv.requested_by,
            created_at: new Date().toISOString(),
          })
        } else {
          db.bus_managers.push({
            bus_id: inv.bus_id,
            manager_id: inv.requested_by,
            created_at: new Date().toISOString(),
          })
        }
        inv.status = 'approved'
      } else {
        inv.status = 'rejected'
      }
      inv.reviewed_at = new Date().toISOString()
      await route.fulfill({ status: 200, contentType: 'application/json', body: 'null' })
      return
    }

    if (rpcName === 'cancel_bus_member_invite') {
      const invId = String(body.p_invite_id)
      db.bus_member_invites = db.bus_member_invites.filter((i) => i.id !== invId)
      await route.fulfill({ status: 200, contentType: 'application/json', body: 'null' })
      return
    }

    if (rpcName === 'get_bus_member_invites') {
      const busId = String(body.p_bus_id)
      const list = db.bus_member_invites
        .filter(
          (i) => i.bus_id === busId && (i.status === 'invited' || i.status === 'requested')
        )
        .map((i) => ({
          id: i.id,
          bus_id: i.bus_id,
          invited_email: i.invited_email,
          role: i.role,
          status: i.status,
          invited_by: i.invited_by,
          requested_by: i.requested_by,
          requester_name: i.requester_name,
          requested_at: i.requested_at,
          reviewed_at: i.reviewed_at,
          created_at: i.created_at,
          can_review: true,
        }))
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(list) })
      return
    }

    if (rpcName === 'get_my_bus_access_requests') {
      const list = db.bus_member_invites
        .filter(
          (i) =>
            i.requested_by === activeUserId &&
            (i.status === 'requested' || i.status === 'rejected')
        )
        .map((i) => {
          const bus = db.buses.find((b) => b.id === i.bus_id)
          return {
            id: i.id,
            bus_id: i.bus_id,
            registration_number: bus?.registration_number ?? '',
            bus_name: bus?.name ?? null,
            role: i.role,
            status: i.status,
            requested_at: i.requested_at,
            reviewed_at: i.reviewed_at,
          }
        })
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(list) })
      return
    }

    if (rpcName === 'get_pending_owner_access_request_counts') {
      const ownedBusIds = new Set(
        db.bus_owners.filter((o) => o.owner_id === activeUserId).map((o) => o.bus_id)
      )
      const counts = new Map<string, number>()
      for (const inv of db.bus_member_invites) {
        if (inv.status === 'requested' && ownedBusIds.has(inv.bus_id)) {
          counts.set(inv.bus_id, (counts.get(inv.bus_id) ?? 0) + 1)
        }
      }
      const rows = Array.from(counts.entries()).map(([bus_id, pending_count]) => ({
        bus_id,
        pending_count,
      }))
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) })
      return
    }

    if (rpcName === 'get_app_usage_stats') {
      const isAdmin = db.app_admins.some((a) => a.user_id === activeUserId)
      if (!isAdmin) {
        await route.fulfill({
          status: 403,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'not authorized' }),
        })
        return
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            total_users: Object.keys(db.users).length,
            total_owners: new Set(db.bus_owners.map((o) => o.owner_id)).size,
            total_managers: new Set(db.bus_managers.map((m) => m.manager_id)).size,
            total_buses: db.buses.length,
            sheets_last_7_days: db.daily_sheets.length,
            sheets_last_30_days: db.daily_sheets.length,
            active_users_last_30_days: 2,
          },
        ]),
      })
      return
    }

    await route.fulfill({ status: 404, body: '{}' })
  })

  await page.route('**/rest/v1/*', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const table = url.pathname.split('/rest/v1/')[1]
    const method = req.method()
    const accept = req.headers()['accept'] ?? ''
    const isSingle = accept.includes('vnd.pgrst.object+json')

    const ownedIds = new Set(
      db.bus_owners.filter((o) => o.owner_id === activeUserId).map((o) => o.bus_id)
    )
    const managedIds = new Set(
      db.bus_managers.filter((m) => m.manager_id === activeUserId).map((m) => m.bus_id)
    )
    const currMonth = getTodayIST().slice(0, 7)

    const computeSheetRow = (s: Record<string, unknown>) => {
      const batha =
        Number(s.driver_wage ?? 0) +
        Number(s.conductor_wage ?? 0) +
        Number(s.cleaner_wage ?? 0)
      const customTotal = db.daily_sheet_custom_fields
        .filter((cf) => cf.sheet_id === s.id)
        .reduce((sum, cf) => sum + Number(cf.amount), 0)
      const expense =
        batha +
        Number(s.diesel ?? 0) +
        Number(s.oil_grease ?? 0) +
        Number(s.tyre ?? 0) +
        Number(s.spare_parts ?? 0) +
        Number(s.workshop ?? 0) +
        Number(s.stand_fee ?? 55) +
        Number(s.washing ?? 0) +
        Number(s.others_amount ?? 0) +
        customTotal
      const balance = Number(s.collection ?? 0) - expense
      return { ...s, batha, expense, balance }
    }

    if (method === 'GET') {
      let source: Array<Record<string, unknown>> = []
      if (table === 'buses') {
        source = db.buses.filter((b) => ownedIds.has(b.id) || managedIds.has(b.id))
      } else if (table === 'bus_owners') {
        source = db.bus_owners.filter((o) => o.owner_id === activeUserId || ownedIds.has(o.bus_id))
      } else if (table === 'bus_managers') {
        source = db.bus_managers.filter(
          (m) => m.manager_id === activeUserId || ownedIds.has(m.bus_id)
        )
      } else if (table === 'app_admins') {
        source = db.app_admins.filter((a) => a.user_id === activeUserId)
      } else if (table === 'daily_sheets' || table === 'daily_sheets_computed') {
        source = db.daily_sheets
          .filter((s) => {
            const bid = String(s.bus_id)
            if (ownedIds.has(bid)) return true
            if (managedIds.has(bid)) return String(s.sheet_date).slice(0, 7) === currMonth
            return false
          })
          .map((s) => (table === 'daily_sheets_computed' ? computeSheetRow(s) : s))
      } else if (table === 'daily_sheet_custom_fields') {
        source = db.daily_sheet_custom_fields
      } else if (table === 'bus_tax_records') {
        source = db.bus_tax_records.filter((r) => ownedIds.has(r.bus_id))
      } else if (table === 'bus_insurance') {
        source = db.bus_insurance.filter((r) => ownedIds.has(r.bus_id))
      } else if (table === 'bus_tyres') {
        source = db.bus_tyres.filter((r) => ownedIds.has(r.bus_id))
      } else if (table === 'bus_tyre_cases') {
        source = db.bus_tyre_cases.filter((r) => ownedIds.has(r.bus_id))
      } else if (table === 'bus_tyre_positions') {
        source = db.bus_tyre_positions.filter((r) => ownedIds.has(r.bus_id))
      } else if (table === 'mechanical_works') {
        source = db.mechanical_works.filter((r) => ownedIds.has(String(r.bus_id)))
      } else if (table === 'non_mechanical_labor') {
        source = db.non_mechanical_labor.filter((r) => ownedIds.has(String(r.bus_id)))
      } else if (table === 'bus_break_expenses') {
        source = db.bus_break_expenses.filter((r) => ownedIds.has(String(r.bus_id)))
      }

      const filtered = applyPostgrestFilters(source, url.searchParams)
      if (isSingle) {
        if (filtered.length === 0) {
          await route.fulfill({
            status: 406,
            contentType: 'application/json',
            body: JSON.stringify({ message: '0 rows' }),
          })
          return
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(filtered[0]),
        })
        return
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(filtered),
      })
      return
    }

    if (method === 'POST') {
      const payload = req.postDataJSON()
      const items = (Array.isArray(payload) ? payload : [payload]) as Array<
        Record<string, unknown>
      >
      const created: Array<Record<string, unknown>> = []
      const arr = db[table as keyof MockDb] as Array<Record<string, unknown>> | undefined
      if (arr) {
        for (const item of items) {
          const rec = {
            id: `${table}-${arr.length + 1}`,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            ...item,
          }
          arr.push(rec)
          created.push(rec)
        }
      }
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify(isSingle ? created[0] : created),
      })
      return
    }

    if (method === 'PATCH') {
      const patch = req.postDataJSON() as Record<string, unknown>
      const arr = db[table as keyof MockDb] as Array<Record<string, unknown>> | undefined
      if (arr) {
        const targets = applyPostgrestFilters(arr, url.searchParams)
        for (const t of targets) Object.assign(t, patch)
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
      return
    }

    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  })
}

async function signInAs(page: Page, db: MockDb, userId: string) {
  await attachMockSupabase(page, db, userId)
  await page.goto('/login')
  await page.getByLabel(/email address/i).fill(db.users[userId].email)
  await page.getByLabel(/password/i).fill('password123')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL((url) => url.pathname !== '/login', { waitUntil: 'commit' })
}

test.describe('PRD Acceptance Tests (AT-1 to AT-11)', () => {
  test('AT-1, AT-4, AT-5, AT-6, AT-7, AT-8, AT-9: full owner multi-bus & modules workflow', async ({
    page,
  }) => {
    const db = createInitialDb()
    await signInAs(page, db, 'owner-1')
    // AT-1: Owner with 3 buses sees all 3 in Bus Grid and All Bus Reports link at fleet level
    await expect(page.getByRole('link', { name: /^KL07AB1234/ })).toBeVisible()
    await expect(page.getByRole('link', { name: /^KL08CD5678/ })).toBeVisible()
    await expect(page.getByRole('link', { name: /^KL09EF9012/ })).toBeVisible()
    await expect(page.getByRole('link', { name: 'All Bus Reports', exact: true })).toBeVisible()

    // AT-7: Insurance expiring within 30 days surfaces warning badge on bus card & dashboard
    await expect(page.getByText(/Insurance expires in 12d/i).first()).toBeVisible()

    // Open Bus 1 workspace: Insurance warning shows on dashboard, Tax due notification shows on Tax nav/page instead;
    // All Bus Reports is hidden once a specific bus is selected, dashboard hides Collection/Expense totals and renders Calendar
    await page.getByRole('link', { name: /^KL07AB1234/ }).click()
    await expect(page.getByRole('link', { name: 'All Bus Reports', exact: true })).toHaveCount(0)
    await expect(page.getByText(/Insurance expires in 12 days/i).first()).toBeVisible()
    await expect(page.getByText(/Quarterly Tax due/i)).toHaveCount(0)
    await expect(page.getByText(/This Month Collection/i)).toHaveCount(0)
    await expect(page.getByText(/This Month Expense/i)).toHaveCount(0)
    await expect(page.getByText(/Total Balance/i)).toBeVisible()
    await expect(page.getByText(/Other Expenses Deducted/i)).toBeVisible()
    await expect(page.getByText(/Net Balance \(Profit\)/i)).toBeVisible()
    await expect(page.getByText(/Daily Collection Calendar/i)).toBeVisible()
    await expect(page.getByTestId('tax-due-dot')).toBeVisible()

    // Stepping to previous ended month shows unmarked days as Bus Did Not Run
    await page.getByRole('button', { name: /previous month/i }).click()
    await expect(page.getByText(/Bus Did Not Run/i).first()).toBeVisible()
    await page.getByRole('button', { name: /next month/i }).click()

    // AT-4: Daily sheet with custom field updates Expense & Balance
    await page.getByRole('link', { name: /enter today's sheet/i }).click()
    await expect(page.getByLabel(/^driver$/i)).toHaveValue('Suresh')
    await page.getByLabel(/driver wage/i).fill('1000')
    await page.getByLabel(/collection/i).fill('5000')
    await page.getByRole('button', { name: /add item/i }).click()
    await page.getByLabel(/extra item 1 label/i).fill('Toll')
    await page.getByLabel(/extra item 1 amount/i).fill('250')
    // Batha 1000 + Stand Fee 55 + Toll 250 = 1305 expense; Balance = 3695
    await expect(page.getByText('₹1,305').first()).toBeVisible()
    await expect(page.getByText('₹3,695').first()).toBeVisible()
    await page.getByRole('button', { name: /save sheet/i }).click()
    await expect(page.getByText(/Saved sheet/i)).toBeVisible()

    // Sheets page shows Highest Collection & Highest Balance with full data and no calendar
    await page.getByRole('link', { name: 'Sheets', exact: true }).click()
    await expect(page.getByText(/Highest Collection in Month/i)).toBeVisible()
    await expect(page.getByText(/Highest Balance in Month/i)).toBeVisible()
    await expect(page.getByText(/Daily Collection Calendar/i)).toHaveCount(0)

    // AT-6: Marking tax Paid requires paid_date and updates status
    await page.getByRole('link', { name: 'Tax', exact: true }).click()
    await expect(page.getByText(/Quarterly Tax due/i).first()).toBeVisible()
    await page.getByRole('button', { name: /mark paid/i }).click()
    await page.getByLabel(/amount/i).fill('15000')
    await page.getByLabel(/paid date/i).fill('2026-05-12')
    await page.getByRole('button', { name: /save tax record/i }).click()
    await expect(page.getByText('₹15,000').first()).toBeVisible()

    // AT-8: Tyre resole & position change preserve prior life history and time run by position
    await page.getByRole('link', { name: 'Tyres', exact: true }).click()
    await page.getByRole('button', { name: /add resole/i }).click()
    await page.getByLabel(/resole amount/i).fill('2500')
    await page.getByLabel(/^notes/i).fill('Hot retread Kochi')
    await page.getByRole('button', { name: /save resole \(case 2\)/i }).click()
    await expect(page.getByText('Case 2', { exact: true }).first()).toBeVisible()
    await expect(page.getByText('Original fitment', { exact: true })).toBeVisible()
    await expect(page.getByText(/Whole Life Summary:/i)).toBeVisible()

    // Rotate tyre to Rear Left Inner and verify Time Run by Position
    await page.getByRole('button', { name: /change position/i }).click()
    await page.getByLabel(/new position/i).fill('Rear Left Inner')
    await page.getByLabel(/position change date/i).fill('2026-06-15')
    await page.getByRole('button', { name: /save position change/i }).click()
    await expect(page.getByText('Rear Left Inner', { exact: true }).first()).toBeVisible()
    await expect(page.getByText(/Time Run by Position \(2 positions\)/i)).toBeVisible()

    // AT-9: Mechanical work computes part_cost + labor_cost
    await page.getByRole('link', { name: 'Mechanical', exact: true }).click()
    await page.getByRole('button', { name: /add mechanical work/i }).first().click()
    await page.getByLabel(/part name/i).fill('Brake shoe')
    await page.getByLabel(/part cost/i).fill('3200')
    await page.getByLabel(/labor cost/i).fill('800')
    await page.getByRole('button', { name: /save mechanical record/i }).click()
    await expect(page.getByText('Brake shoe')).toBeVisible()
    await expect(page.getByText('₹4,000').first()).toBeVisible()

    // Confirm Bus Dashboard reflects Total Balance minus Mechanical + Tyre Resole (₹4,000 + ₹2,500 = ₹6,500)
    await page.getByRole('link', { name: 'Dashboard', exact: true }).click()
    await expect(page.getByText('-₹6,500')).toBeVisible()

    // Export monthly Excel from Bus & Team (verifies .xlsx download + deduction summary)
    await page.getByRole('navigation').getByRole('link', { name: 'Bus & Team', exact: true }).click()
    await expect(page.getByText(/Export Monthly Excel/i)).toBeVisible()
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /export excel/i }).click(),
    ])
    expect(download.suggestedFilename()).toMatch(/^Bus_KL07AB1234_\d{4}-\d{2}\.xlsx$/)
    await expect(page.getByText(/Downloaded Excel for/i)).toBeVisible()

    // Break options & expense entry (positioned right above Bus & Team in sidebar)
    const navTexts = await page.getByRole('navigation').locator('a').allInnerTexts()
    const mechIdx = navTexts.findIndex((t) => t.trim() === 'Mechanical')
    const nonMechIdx = navTexts.findIndex((t) => t.trim() === 'Non-Mechanical')
    expect(mechIdx).toBeGreaterThan(-1)
    expect(nonMechIdx).toBe(mechIdx + 1)

    const breakIdx = navTexts.findIndex((t) => t.trim() === 'Break')
    const settingsIdx = navTexts.findIndex((t) => t.trim() === 'Bus & Team')
    expect(breakIdx).toBeGreaterThan(-1)
    expect(settingsIdx).toBe(breakIdx + 1)

    await page.getByRole('link', { name: 'Non-Mechanical', exact: true }).click()
    await expect(page.getByText(/Non-Mechanical Expenses/i)).toBeVisible()
    await page.getByRole('button', { name: /add non-mechanical expense/i }).first().click()
    await page.getByLabel(/expense item \/ description/i).fill('Music Set & Speakers')
    await page.getByLabel(/expense amount/i).fill('1800')
    await page.getByRole('button', { name: /save expense/i }).click()
    await expect(
      page.getByRole('cell', { name: 'Music Set & Speakers', exact: true })
    ).toBeVisible()
    await expect(page.getByText('₹1,800').first()).toBeVisible()

    await page.getByRole('link', { name: 'Break', exact: true }).click()
    await expect(page.getByText(/Break Options & Expense Entry/i)).toBeVisible()
    await page.getByRole('button', { name: /add break expense/i }).first().click()
    await page.getByLabel(/type of work done/i).fill('Brake Lining & Drum')
    await page.getByLabel(/expense \(₹\)/i).fill('3500')
    await page.getByLabel(/shop \/ workshop/i).fill('Kochi Brake House')
    await page.getByRole('button', { name: /save break expense/i }).click()
    await expect(page.getByText('Brake Lining & Drum')).toBeVisible()
    await expect(page.getByText('Kochi Brake House').first()).toBeVisible()
    await expect(page.getByText('₹3,500').first()).toBeVisible()

    // AT-5: Newly created bus saves reg year, brake date, initial insurance, and quarterly tax status
    const yr = getTodayIST().slice(0, 4)
    await page.getByRole('link', { name: /my buses/i }).click()
    await page.getByRole('button', { name: /add bus/i }).click()
    await page.getByLabel(/registration no/i).fill('KL10GH3456')
    await page.getByLabel(/^route/i).fill('Kozhikode - Thrissur')
    await page.getByLabel(/vehicle reg\. year/i).fill('2021')
    await page.getByLabel(/break date/i).fill('2027-06-15')
    await page.getByLabel(/insurance start date/i).fill(`${yr}-06-01`)
    await page.getByLabel(/insurance end date/i).fill('2027-05-31')
    await page.getByLabel(/last tax paid quarter/i).selectOption(`${yr}-05-14`)
    await page.getByRole('button', { name: /save bus/i }).click()
    await expect(page.getByRole('link', { name: /^KL10GH3456/ })).toBeVisible()
    await page.getByRole('link', { name: /^KL10GH3456/ }).click()
    await page.getByRole('link', { name: 'Tax', exact: true }).click()
    await expect(page.getByRole('cell', { name: `14 Feb ${yr}` }).first()).toBeVisible()
    await expect(page.getByRole('cell', { name: `14 May ${yr}` }).first()).toBeVisible()
    await expect(page.getByRole('cell', { name: `14 Aug ${yr}` })).toBeVisible()
    await expect(page.getByRole('cell', { name: `14 Nov ${yr}` })).toBeVisible()
    await expect(page.getByText('Marked paid during registration')).toHaveCount(2)
    await page.getByRole('link', { name: 'Insurance', exact: true }).click()
    await expect(page.getByText('Initial Policy')).toBeVisible()
    await expect(page.getByText('31 May 2027').first()).toBeVisible()
  })

  test('AT-2 & AT-3: co-owner sees identical full data; manager restricted to current-month sheets only', async ({
    browser,
  }) => {
    const db = createInitialDb()

    // Co-owner context sees identical bus-1 data
    const coOwnerCtx = await browser.newContext()
    const coOwnerPage = await coOwnerCtx.newPage()
    await signInAs(coOwnerPage, db, 'owner-2')
    await coOwnerPage.goto('/buses/bus-1/tyres')
    await expect(coOwnerPage.getByText('Front Left')).toBeVisible()
    await coOwnerCtx.close()

    // Manager context cannot access tax/insurance/tyres/mechanical or prior months
    const mgrCtx = await browser.newContext()
    const mgrPage = await mgrCtx.newPage()
    await signInAs(mgrPage, db, 'mgr-1')
    await mgrPage.goto('/buses/bus-1/tax')
    await expect(mgrPage).toHaveURL(/\/buses\/bus-1\/sheets$/)
    await expect(mgrPage.getByText(/Manager access: view and enter sheets/i)).toBeVisible()
    // Prior-month sheet is hidden for manager
    await expect(mgrPage.getByText('Suresh · Manoj · Babu')).toHaveCount(0)
    await mgrCtx.close()
  })

  test('AT-10 & AT-11: admin sees aggregate stats only; phone and laptop contexts stay synced', async ({
    browser,
  }) => {
    const db = createInitialDb()

    // AT-10: client app has no admin dashboard route; even admin users are redirected home
    const nonAdminCtx = await browser.newContext()
    const nonAdminPage = await nonAdminCtx.newPage()
    await signInAs(nonAdminPage, db, 'owner-1')
    await nonAdminPage.goto('/admin')
    await expect(nonAdminPage).toHaveURL(/\/$/)
    await nonAdminCtx.close()

    const adminCtx = await browser.newContext()
    const adminPage = await adminCtx.newPage()
    await signInAs(adminPage, db, 'admin-1')
    await adminPage.goto('/admin')
    await expect(adminPage).toHaveURL(/\/$/)
    await adminPage.getByRole('link', { name: 'My Buses' }).waitFor()
    await expect(adminPage.getByRole('link', { name: /admin analytics/i })).toHaveCount(0)
    await adminCtx.close()

    // AT-11: Phone viewport (390x844) + Laptop viewport (1280x800) share live state
    const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const laptopCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const phonePage = await phoneCtx.newPage()
    const laptopPage = await laptopCtx.newPage()
    await signInAs(phonePage, db, 'owner-1')
    await signInAs(laptopPage, db, 'owner-1')

    await phonePage.goto('/buses/bus-1/sheets/new')
    await phonePage.getByLabel(/collection/i).fill('9500')
    await phonePage.getByRole('button', { name: /save sheet/i }).click()
    await expect(phonePage.getByText(/Saved sheet/i)).toBeVisible()

    await laptopPage.goto('/buses/bus-1/sheets')
    await expect(laptopPage.getByText('₹9,500').first()).toBeVisible()

    await phoneCtx.close()
    await laptopCtx.close()
  })

  test('AT-12: main owner invites member with password/code, invitee requests with same details, owner accepts', async ({
    browser,
  }) => {
    const db = createInitialDb()

    const ownerCtx = await browser.newContext()
    const ownerPage = await ownerCtx.newPage()
    await signInAs(ownerPage, db, 'owner-1')
    await ownerPage.goto('/buses/bus-1/settings')

    await ownerPage.getByLabel('Member email').fill('newmgr@example.com')
    await ownerPage.getByLabel('Invite password or code').fill('buspass99')
    await ownerPage.getByLabel('Member role').selectOption('manager')
    await ownerPage.getByRole('button', { name: /add member/i }).click()
    await expect(ownerPage.getByText(/Invite created for newmgr@example.com/i)).toBeVisible()

    // Invitee signs in BEFORE owner accepts -> still sees no buses
    const mgrCtx = await browser.newContext()
    const mgrPage = await mgrCtx.newPage()
    await signInAs(mgrPage, db, 'new-mgr')
    await mgrPage.goto('/')
    await expect(mgrPage.getByText('No buses linked yet')).toBeVisible()

    // Invitee enters matching email & password/code to send request
    await mgrPage.getByRole('button', { name: /join bus with code/i }).click()
    await mgrPage.getByLabel(/invited email/i).fill('newmgr@example.com')
    await mgrPage.getByLabel(/invite password \/ code/i).fill('buspass99')
    await mgrPage.getByRole('button', { name: /request access/i }).click()
    await expect(mgrPage.getByText(/Access request sent for KL07AB1234/i)).toBeVisible()
    await expect(mgrPage.getByText(/Pending approval for KL07AB1234/i)).toBeVisible()

    // Owner reloads settings, sees pending request, and clicks Accept
    await ownerPage.reload()
    await expect(ownerPage.getByText(/Access Requests Waiting for Acceptance/i)).toBeVisible()
    await ownerPage.getByRole('button', { name: /^accept$/i }).click()
    await expect(ownerPage.getByText(/Accepted newmgr@example.com as Manager/i)).toBeVisible()

    // Invitee now sees KL07AB1234 after reload
    await mgrPage.reload()
    await expect(mgrPage.getByRole('link', { name: /KL07AB1234/i }).first()).toBeVisible()

    await ownerCtx.close()
    await mgrCtx.close()
  })
})
