import { createServerClient } from '@supabase/ssr';
import { NextResponse } from 'next/server';
import { oldProjectRedirectTarget } from '@/lib/pm/oldProjectLink';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { systemStopBlock } from '@/lib/systemStop';
import { CLOSED_MODULES, MASTER_CREATE_CLOSED, can, canUser, canDeleteRegistrationRole, canManageCommercialPresets, canManageDocumentStandards, canManageProductCategories, isReadOnlyObserver, isRdRole, masterCreateBlocker } from '@/lib/permissions';

// Next.js 16 renamed `middleware` -> `proxy`. Runs on the Node.js runtime.
// Responsibilities:
//   1. Refresh the Supabase auth session cookie on each request.
//   2. Gate access: unauthenticated users are redirected to "/" (login);
//      unauthenticated /api calls get 401.
export async function proxy(request) {
  /* 🐞 **Vercel Cron ไม่มี cookie session** — มันยืนยันตัวด้วย header
     `Authorization: Bearer $CRON_SECRET` เท่านั้น · ด่านล่าง (`!user && isApi → 401`)
     จึงตีตกทุกครั้งตั้งแต่ก่อนถึง route ⇒ ตัว `cronOk` ใน handler **ไม่เคยถูกรันเลย**

     ของจริงที่เกิด: log ของ production 2026-08-12 มี
       01:30:34Z /api/cron/daily-digest         401
       02:00:02Z /api/cron/close-resolved-issues 401
     ตรงเวลาที่ตั้งไว้เป๊ะทั้งคู่ ⇒ Vercel เรียกถูกต้องมาตลอด แอปเป็นฝ่ายปิดประตูเอง
     ทวงลีดค้าง SLA จึงไม่เคยเด้ง และการ์ดสรุปเช้าไม่เคยเข้าห้องแชทตั้งแต่ 2026-07-15

     ⚠️ **ไม่ได้เปิดช่องโหว่**: ทั้งสอง route ตรวจสิทธิ์เองครบ — ต้องมี Bearer ที่ตรงกับ
     `CRON_SECRET` หรือเป็นผู้ใช้ที่มี `master:manage` (แอดมินกดทดสอบเอง) · ที่นี่แค่
     เลิกตัดสินด้วย "มี cookie ไหม" ซึ่งเป็นคำถามที่ผิดสำหรับผู้เรียกที่เป็นเครื่อง */
  if (bypassesSessionGate(request.nextUrl.pathname)) return NextResponse.next();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // If Supabase isn't configured yet (e.g. local dev before setup), don't
  // block anything — the app keeps working without auth. In PRODUCTION this is
  // never intended: it means the deploy is missing env vars and auth is OFF for
  // the whole app, so make the misconfiguration loud in the server logs.
  if (!url || !anon) {
    if (process.env.NODE_ENV === 'production') {
      console.error(
        '[proxy] NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY missing at runtime — ' +
          'auth is DISABLED. Set them in the deployment env (and rebuild, since NEXT_PUBLIC_* ' +
          'are inlined at build time).'
      );
    }
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, anon, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      },
    },
  });

  // IMPORTANT: getUser() validates the token with Supabase and refreshes cookies.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  const isApi = path.startsWith('/api');
  const isLogin = path === '/'; // login page is public

  // getUser() may have rotated the access/refresh token and queued the new
  // cookies onto `response` (via setAll above). Any time we return a DIFFERENT
  // response (redirect / 4xx) we must copy those cookies over, or the browser
  // keeps the stale token — which, after rotation, fails the next request and
  // bounces the user back to login. (See @supabase/ssr middleware docs.)
  const withRefreshedCookies = (res) => {
    response.cookies.getAll().forEach((c) => res.cookies.set(c));
    return res;
  };

  if (!user && !isLogin) {
    if (isApi) {
      return withRefreshedCookies(NextResponse.json({ error: 'unauthorized' }, { status: 401 }));
    }
    const redirectUrl = new URL('/', request.url);
    return withRefreshedCookies(NextResponse.redirect(redirectUrl));
  }

  // Business taxonomy management belongs to the Sales head and the break-glass
  // admin account. Other signed-in users still read categories through the API
  // for forms, but a direct URL must not expose the management surface.
  if (
    user && !isApi && path.startsWith('/database/product-categories') &&
    !canManageProductCategories(user.app_metadata?.role)
  ) {
    return withRefreshedCookies(NextResponse.redirect(new URL('/database', request.url)));
  }

  // มติ 2026-07-20: secretary/marketing ได้ products:view (อ่านแคตตาล็อกอย่างเดียว)
  // แต่ไม่มี customers:view — หน้าภาพรวม /database และหน้าลูกค้าโชว์ข้อมูลลูกค้า
  // จึงต้องกันการเข้าตรงด้วย URL แล้วส่งไปหน้าสินค้าแทน
  if (
    user && !isApi &&
    (path === '/database' || path.startsWith('/database/customers')) &&
    !can(user.app_metadata?.role, 'customers:view') &&
    can(user.app_metadata?.role, 'products:view')
  ) {
    return withRefreshedCookies(NextResponse.redirect(new URL('/database/products', request.url)));
  }

  // Phase 4 versioned settings are system configuration. Keep these pages
  // aligned with their server API gates until the permission redesign in Phase 8.
  /* ⚠️ ใช้ `canUser` ไม่ใช่ `can(role, …)` — สิทธิ์รายคน (extraCaps) ต้องนับด้วย
     🐞 ของเดิมดูแค่ cap ของ **บทบาท** ⇒ คนที่ถูกให้สิทธิ์ `master:manage` รายคน
     เห็นเมนูในหน้าตั้งค่า (แถบข้างใช้ canUser) แต่กดแล้วเด้งไป /home เงียบ ๆ
     — เมนูกับด่านต้องอ่านสิทธิ์ชุดเดียวกันเสมอ */
  if (
    user && !isApi &&
    (path.startsWith('/settings/company') || path.startsWith('/settings/workflow-templates')) &&
    !canUser({ role: user.app_metadata?.role, extraCaps: user.app_metadata?.extraCaps }, 'master:manage')
  ) {
    return withRefreshedCookies(NextResponse.redirect(new URL('/home', request.url)));
  }

  if (
    user && !isApi && path.startsWith('/settings/document-standards') &&
    !canManageDocumentStandards(user.app_metadata?.role)
  ) {
    return withRefreshedCookies(NextResponse.redirect(new URL('/settings', request.url)));
  }

  if (
    user && !isApi && path.startsWith('/settings/commercial-presets') &&
    !canManageCommercialPresets(user.app_metadata?.role)
  ) {
    return withRefreshedCookies(NextResponse.redirect(new URL('/settings', request.url)));
  }

  /* ⭐ หน้าโครงการเก่า (ยุบดีล/โครงการ P2d · มติเจ้าของ 13/11/2026 ④: ซ่อนเมนู + ลิงก์เก่าพาไปหน้าลูกค้าศูนย์รวม)
     · `/sa/projects` (ทะเบียนเดิม) → รายการดีล · `/sa/projects/<id|PJ>/**` และ `/pm/projects/<…>` → `/go/project/<…>`
       (หน้า server ที่อ่านลูกค้าของโครงการแล้วพาไปหน้าลูกค้า) · ข้อมูลโครงการอยู่ในฐานต่อ — ลบตารางในงวด P3
     ⚠️ เฉพาะหน้า ไม่ใช่ API (`/api/pm/projects` ถอดแล้วในงวด P3b-2 ยุบโครงการ) · ตรรกะอยู่ lib/pm/oldProjectLink (มีเทสต์) */
  const oldProjectTarget = isApi ? null : oldProjectRedirectTarget(path);
  if (user && oldProjectTarget) {
    return withRefreshedCookies(NextResponse.redirect(new URL(oldProjectTarget, request.url)));
  }

  /* ⛔ หยุดรับข้อมูลใหม่ทั้งระบบ เหลือเฉพาะงานสรรพสามิต (มติเจ้าของ 25/12/2026 · lib/systemStop.js)
     ⚠️ ต้องอยู่ **ก่อน** ด่าน lockdown ซึ่งปล่อย admin ผ่านทุกเส้น — มติปิดทุกคนรวม admin
     ⚠️ `request.clone()` — อ่าน body ของสำเนา ตัวจริงต้องเหลือให้ handler อ่าน */
  if (user && isApi) {
    const stop = await systemStopBlock({
      method: request.method, path, supabase: getSupabaseAdmin,
      readBody: async () => (await request.clone().json().catch(() => null)) || {},
    });
    if (stop) return withRefreshedCookies(NextResponse.json({ error: stop.error }, { status: stop.status }));
  }

  /* ⛔ ปิดการเพิ่มลูกค้า/สินค้าใหม่ (มติเจ้าของ 01/12/2026) — อยู่ก่อนด่าน lockdown เหมือนด่านโมดูลที่ปิดด้านล่าง (ปิดรวม admin)
     ⚠️ แยกตามเมธอดได้ — POST ที่ตัวรายการคือทางเพิ่มแถวเดียว · อ่าน/แก้/ลบของเดิมต้องเดินต่อ (ต่างจากโมดูลที่ปิดทั้งก้อน) */
  const closedCreate = user && isApi ? closedMasterCreate(request.method, path) : null;
  if (closedCreate) {
    return withRefreshedCookies(NextResponse.json({ error: masterCreateBlocker(closedCreate) }, { status: 403 }));
  }

  /* ⛔ โมดูลที่ปิดแล้ว (มติผู้ใช้ 2026-11-13 · `CLOSED_MODULES` ใน lib/permissions.js)
     ⚠️ ต้องอยู่ **ก่อน** ด่าน lockdown — ด่านนั้นปล่อย admin ผ่านทุกเส้น แต่มติปิดทุกคน
     ⚠️ API ตอบ 404 **ทุกเมธอดรวม GET** — `apiWriteAllowed` ปล่อย GET ผ่านเสมอ และ
        `GET /api/production/jobs?autoDraft=1` เขียนงานร่างลงฐานจริง */
  if (user && closedModulePath(path)) {
    if (isApi) return withRefreshedCookies(NextResponse.json({ error: 'ระบบนี้ปิดแล้ว' }, { status: 404 }));
    return withRefreshedCookies(NextResponse.redirect(new URL('/home', request.url)));
  }

  // ── Phased rollout lockdown ───────────────────────────────────────────
  // All three systems — Project Management (/pm), database (/database) and the
  // excise tax system (/tax) — are now open to their normal roles. Admins
  // (users:manage) reach everything. Non-admins also get the hub (/home), their
  // own-account API, and the master/holiday data the PM forms depend on. The
  // per-role capability gate (apiWriteAllowed) + row-level scope still apply.
  if (user && !isLogin && lockedOut({ role: user.app_metadata?.role, extraCaps: user.app_metadata?.extraCaps }, path, request.method, isApi)) {
    if (isApi) return withRefreshedCookies(NextResponse.json({ error: 'forbidden' }, { status: 403 }));
    return withRefreshedCookies(NextResponse.redirect(new URL(lockedOutRedirectPath(path), request.url)));
  }

  // Role-based write protection for API routes (defense-in-depth; the UI also
  // hides actions). GET is always allowed for any signed-in user.
  if (user && isApi && !apiWriteAllowed(request.method, path, user.app_metadata?.role, user.app_metadata?.extraCaps)) {
    return withRefreshedCookies(NextResponse.json({ error: 'forbidden' }, { status: 403 }));
  }

  return response;
}

/**
 * เส้นที่ผู้เรียกเป็น **เครื่อง ไม่ใช่คน** จึงไม่มีทางมี cookie session
 *
 * แยกเป็นฟังก์ชันเพื่อให้เทสต์จับได้ว่าเปิดกว้างแค่ไหน — ด่านนี้ตัดสินก่อนทุกอย่าง
 * เขียนพลาดหนึ่งตัวอักษรแล้วเปิดทั้ง API โดยไม่มีอะไรฟ้อง
 *
 * ⚠️ เพิ่มเส้นใหม่ที่นี่ได้เฉพาะเมื่อ **route นั้นตรวจสิทธิ์ของตัวเองครบแล้ว**
 * (วันนี้: cron ทั้งสองตัวเช็ค `Bearer $CRON_SECRET` หรือ cap `master:manage` ·
 *  `/api/ext/v1/**` ตรวจคีย์ `ssk_…` ใน `extApiGet` ทุกคำขอ)
 */
export function bypassesSessionGate(path) {
  // ต้องมี `/` ปิดท้าย — `/api/cron` เปล่า ๆ หรือ `/api/crontab` ต้องไม่ผ่าน
  if (path.startsWith('/api/cron/')) return true;
  /* API อ่าน SO ให้ระบบอื่นของบริษัท (docs/so-external-api-plan.md) — ผู้เรียกคือเซิร์ฟเวอร์ของระบบปลายทาง ไม่มี cookie
     ⚠️ route ตรวจคีย์เองทุกครั้ง (`extApiGet` · lib/extApi/handler.js) · มี `/` ปิดท้ายและผูกเวอร์ชัน `v1/` —
     `/api/ext` · `/api/extx/…` · `/api/ext/v2/…` · `/api/ext/v10/…` ต้องไม่ผ่าน (proxy.test.mjs) */
  if (path.startsWith('/api/ext/v1/')) return true;
  // เลขคอมมิตที่ production รันอยู่ — ผู้เรียกคือ deploy workflow ของ GitHub
  // ⚠️ **เทียบเต็มเส้น ไม่ใช่ startsWith** — เส้นนี้ไม่มีลูก และ prefix จะพา
  // `/api/version-history` หรือชื่อคล้ายกันในอนาคตหลุดด่านตามไปด้วย
  // route คืนเฉพาะเลขคอมมิตของรีโปสาธารณะ ไม่แตะฐานข้อมูล (ดู api/version/route.js)
  return path === '/api/version';
}

// Master switch for the phased lockdown. Set to false to re-open all three
// systems to their normal roles (the per-route capability gate below still
// applies).
const ADMIN_LOCKDOWN = true;

const startsWithAny = (path, prefixes) => prefixes.some((p) => path === p || path.startsWith(p + '/'));

// The master-data registries are reachable under both the legacy /api/X paths
// (kept for cross-domain callers) and the cohesive /api/master/X namespace.
// Collapse the latter onto the former so a single set of gating rules covers
// both. e.g. /api/master/customers/123 -> /api/customers/123.
const normalizeMaster = (path) => path.replace(/^\/api\/master\//, '/api/');

// โมดูลภาษีเรียกใช้ได้ทั้งชื่อเดิม (/api/excise-registrations, /api/orders) และชื่อใน
// namespace /api/tax/* ซึ่งเป็น alias ที่ re-export handler ตัวเดียวกัน (ดู
// app/api/tax/*/route.js) — ยุบชื่อ alias ลงบนชื่อเดิมเหมือนที่ normalizeMaster ทำกับ
// /api/master/* เพื่อให้กฎ **ชุดเดียวกัน** คุมทั้งสองชื่อ
//
// 🐞 บั๊กจริง: ไม่มีบรรทัดนี้ = `/api/tax/*` ไม่ตรงกับ OPEN_WRITE_APIS สักตัว (มีแต่
// `/api/orders`, `/api/excise-registrations`) → **ทุก role ที่ไม่ใช่แอดมินโดน 403** เมื่อ
// POST /api/tax/orders/from-sales-order ซึ่งเป็นทางเดียวที่ปุ่ม "สร้างใบยื่นจาก Sale
// Order" ใช้ · GET ผ่านได้เพราะ OPEN_READ_APIS มี `/api/tax` จึงเห็นรายการ SO ครบ
// แต่กดสร้างแล้วเด้ง — ดูเหมือนระบบพังทั้งที่ handler ถูกทุกบรรทัด
//
// ⚠️ /api/tax/reports ไม่ต้องยุบ (อ่านอย่างเดียว + `/api/tax` อยู่ใน OPEN_READ_APIS แล้ว)
const normalizeTax = (path) => path
  .replace(/^\/api\/tax\/registrations/, '/api/excise-registrations')
  .replace(/^\/api\/tax\/orders/, '/api/orders');

// ชื่อ path ที่ใช้ตัดสินสิทธิ์ — ทุกด่านต้องเรียกตัวนี้ ไม่ใช่ path ดิบ
const normalizePath = (path) => normalizeTax(normalizeMaster(path));

// Pages a non-admin may open: own account + hub + PM + database + excise tax + Sales Planning + SAHAMIT.
// NOTE: the proxy is coarse (role-only). /sahamit is opened here for any sales
// role, but the page guard + API handlers narrow it to team===KA + customer
// AR-109 (the proxy can't see team/customer). See canAccessSahamit().
// ⚠️ /production = ระบบวางแผนผลิต (แยกจาก /pm ตามมติ 2026-07-30) — ไม่ลงทะเบียน
// ที่นี่ = ฝ่ายผลิต/จัดซื้อเปิดหน้าไม่ได้เลย ทั้งที่เป็นเจ้าของโมดูล
// ⚠️ /go = เส้นทางกลาง "รหัสเอกสาร → หน้าจริง" ที่ลิงก์ในเธรดชี้มา — ไม่ลงทะเบียน
// ที่นี่ = ทุกลิงก์รหัสเอกสารในข้อความพาไปหน้า 403 (บทเรียนจาก /api/company-profile)
// ตัวมันเองไม่เปิดข้อมูลอะไรเพิ่ม: แปลงรหัสเป็น id แล้วส่งต่อ ด่านจริงอยู่หน้าปลายทาง
// ⚠️ default-deny: หน้าที่ไม่อยู่ในลิสต์นี้ = non-admin เจอ 403 เงียบ ๆ · prefix ใหม่
// ต้องลงที่นี่พร้อมกับที่สร้าง route ไม่งั้นเทสต์ผ่าน build ผ่าน แต่ผู้ใช้จริงเข้าไม่ได้
// (ทดสอบด้วย admin จะไม่เห็นบั๊กเลย — ต้อง smoke test ด้วยบัญชีของฝ่าย)
// `/requests` = คำร้องข้ามฝ่าย ย้ายออกจาก /sa เมื่อ P0b (ทะเบียนกลางของทุกฝ่าย)
// `/support` = แจ้งปัญหาระบบ (mig 0223) — **ทุกคนที่ล็อกอินต้องเปิดได้ รวม viewer**
// คนที่เจอบั๊กบ่อยที่สุดคือคนที่สิทธิ์น้อยที่สุด · ด่านจริงคือ canReadIssueRow
// (เห็นเฉพาะเรื่องของตัวเอง ยกเว้น admin) ซึ่ง proxy มองไม่เห็น
// 🐞 `/rd` (โมดูลวิจัยและพัฒนา · ม-29) ตกลิสต์นี้ตอน merge ⇒ **ฝ่าย RD เห็นการ์ด
// และเมนู "วิจัยและพัฒนา" แต่กดแล้วถูกเด้งกลับ /home** เข้าไม่ได้เลยสักคน · admin
// ไม่เจอบั๊กเพราะผ่านตั้งแต่บรรทัดแรกของ lockedOut · ผู้ใช้แจ้งเข้ามาเองผ่านระบบ
// แจ้งปัญหา ("เข้าหน้าวิจัยและพัฒนาไม่ได้") — เทสต์ข้อ "ทุก landing ต้องอยู่ใน
// OPEN_PAGES" ใน proxy.test.mjs กันไม่ให้โมดูลตัวถัดไปซ้ำรอย
// 🐞 `/notifications` (กล่องแจ้งเตือนของตัวเอง) ตกลิสต์นี้ตอนส่ง #1193 ⇒ **ทุก role ที่
// ไม่ใช่ admin กด "ดูทั้งหมด" ในกระดิ่งแล้วถูกเด้งกลับ /home เงียบ ๆ** · ผู้ใช้แจ้งเข้ามาเอง
// ทดสอบตอนทำด้วยบัญชี admin จึงไม่เห็น (admin ผ่านตั้งแต่บรรทัดแรกของ lockedOut) —
// อาการเดียวกับที่ `/rd` เคยเจอ ซึ่งคอมเมนต์ข้างบนเตือนไว้แล้วว่าต้อง smoke test ด้วย
// บัญชีของฝ่าย · หน้านี้ไม่มีอะไรให้กั้นอยู่แล้ว: API อ่าน userId จาก session เท่านั้น
const OPEN_PAGES = ['/account', '/home', '/notifications', '/sa', '/pm', '/rd', '/finance', '/production', '/service', '/database', '/tax', '/sales-planning', '/sahamit', '/mgmt', '/go', '/requests', '/support'];
// APIs a non-admin may WRITE to: own account + PM + master-data registries +
// the excise tax tracks (registrations + orders). Row-level scope + the per-role
// capability gate (apiWriteAllowed) still apply: AE/AC need customers:edit/
// products:edit to create (lands as 'pending'), AE Supervisor to approve; excise
// registrations are SA-submit / RA-approve, filings are sales:act / ra:approve.
// Holiday/product-type writes stay supervisor-only.
// ⚠️ /api/scents + /api/formulas = ทะเบียนกลิ่น/สูตร (mig 0171) เข้าถึงจริงผ่าน
// /api/master/* ซึ่ง normalizeMaster ตัดเป็นชื่อนี้ — ไม่ลงทะเบียนที่นี่ = non-admin
// โดน 403 เงียบ ๆ ทั้งอ่านและเขียน (บทเรียนจาก /api/company-profile)
const OPEN_WRITE_APIS = ['/api/account', '/api/pm', '/api/production', '/api/service', '/api/sa', '/api/customers', '/api/products', '/api/product-types', '/api/scents', '/api/formulas', '/api/attachments', '/api/updates', '/api/notifications', '/api/upload', '/api/excise-registrations', '/api/orders', '/api/sales-planning', '/api/sahamit', '/api/mgmt', '/api/document-standards', '/api/commercial-presets',
  // แจ้งปัญหาระบบ (mig 0223) — ทุก role เขียนได้: เปิดเรื่องของตัวเอง และกดยืนยัน/
  // ยังไม่หายบนเรื่องของตัวเอง · ด่านจริงคือตาราง ACTIONS ใน lib/issues/model.js
  // ซึ่งรู้ว่าใครทำอะไรได้ตอนไหน (proxy เห็นแค่ method+path)
  '/api/issues'];
// APIs a non-admin may READ (GET) — PM forms/timeline need this master data;
// managing the registries now lives in the (open) database system above; the tax
// tracks + reports power the (open) excise system.
// /api/company-profile = บล็อกบริษัทที่เผยแพร่ ซึ่งพิมพ์อยู่บนเอกสารถึงลูกค้าอยู่แล้ว
// ทุกคนที่ล็อกอินจึงอ่านได้ (ไม่งั้นใบที่ AE พิมพ์จะตกไปใช้ constant สำรองเงียบ ๆ) —
// ทางเขียนยังอยู่ที่ /api/organization-settings ซึ่ง gate ด้วย master:manage ตามเดิม
// /api/thai-address = ทะเบียนจังหวัด/อำเภอ/ตำบล ของกรมการปกครอง — ข้อมูลสาธารณะ
// ไม่มีของใครอยู่ในนั้น และทุกคนที่กรอกที่อยู่ลูกค้า/ไซต์บริการต้องใช้ ⇒ อ่านได้หมด
// /api/finance = ทะเบียนการชำระรวมทุกใบ (โมดูลบัญชี) — **อ่านอย่างเดียว** ทางเขียน
// ยังอยู่ที่ /api/sales-planning/.../installments ที่เดิม · ด่านจริงคือ `canAccessFinance`
// ในตัว route เอง ซึ่งแคบกว่าที่นี่ (proxy เห็นแค่ method+path)
/* 🐞 **บั๊กจริง (พบตอนรื้อระบบสรรพสามิต 2026-08-28):** `/api/nav/counts` ไม่เคยอยู่ใน
   ลิสต์ไหนเลย ⇒ default-deny ตอบ 403 ให้ **ทุก role ที่ไม่ใช่แอดมิน ทั้งเว็บ**
   ⇒ ป้ายตัวเลขบนเมนูหลัก (คำร้อง · ใบเสนอราคา · ทะเบียนภาษี · งาน …) ว่างเปล่า
   สำหรับทุกคนที่ไม่ใช่แอดมิน โดยไม่มีอะไรฟ้อง — `useNavCounts` กลืน error เงียบ ๆ
   ตามกติกา "ตัวนับพังต้องไม่ทำให้เมนูทั้งแถบพัง" และแอดมินไม่มีทางเจอเพราะผ่าน
   ตั้งแต่บรรทัดแรกของ `lockedOut`
   ⚠️ อ่านอย่างเดียวจริง ๆ — route มีแต่ `export const GET` และตัวเลขทุกตัวถูกตัด
   ขอบเขตด้วย `user.id` ในตัว handler อยู่แล้ว */
/* 🐞 **บั๊กจริง (พบ 2026-09-08 ตอนทำตารางงานผู้ปรุงกลิ่น):** `/api/rd` ไม่เคยอยู่ใน
   ลิสต์ไหนเลย ทั้งที่โมดูล RD มี endpoint ของตัวเองมาตั้งแต่ 2026-08-29
   ⇒ default-deny ตอบ 403 ให้ **ทุก role ที่ไม่ใช่แอดมิน** รวมคนของฝ่ายเอง
   ⇒ แท็บ "ใบสั่งขายที่เกี่ยวข้อง" (`/rd/sales-orders` → `/api/rd/sales-orders`)
   ใช้ไม่ได้เลยสำหรับ rd · rd_perfumer · rd_chemist · rd_coordinator · rd_supervisor
   ตั้งแต่วันแรก — เห็นแต่ toast คำว่า `forbidden` เปล่า ๆ (ข้อความอังกฤษจาก proxy
   ไม่ใช่ข้อความไทยของ handler = ลายนิ้วมือว่าโดนตัดที่นี่)
   ⚠️ แอดมินไม่มีทางเจอ เพราะผ่านตั้งแต่บรรทัดแรกของ `lockedOut` (users:manage) ·
   เทสต์เดิมตรวจแค่ **หน้า** `/rd` กับ `/rd/requests` ไม่เคยตรวจ `/api/rd/*`
   ⚠️ **อ่านอย่างเดียวจริง ๆ** — ทุก route ใต้ `/api/rd` มีแต่ `export const GET`
   และมีด่าน `canAccessRd` ในตัว handler เองซึ่งแคบกว่าที่นี่ (proxy เห็นแค่
   method + path) · ทางเขียนของฝ่ายยังเดินผ่าน `/api/sa/requests/...` ตามเดิม */
const OPEN_READ_APIS = ['/api/customers', '/api/products', '/api/product-types', '/api/holidays', '/api/users', '/api/excise-registrations', '/api/orders', '/api/tax', '/api/sales-planning', '/api/sahamit', '/api/company-profile', '/api/thai-address', '/api/finance', '/api/nav', '/api/teams', '/api/rd'];

/* เส้นของ "จัดทีม" ที่คนถือ `team:manage` เขียนได้ — ทะเบียนทีมทั้งชุด + ย้ายทีมรายคน
   (`/api/teams`, `/api/teams/<code>`, `/api/teams/<code>/members`, `/api/users/<id>/team`)
   ⚠️ `/api/users/<id>/team` ต้องลงท้ายเป๊ะ — ห้ามให้ `/api/users/<id>` หรือเส้นอื่นใต้
   บัญชีผู้ใช้หลุดตามไปด้วย (เส้นเหล่านั้นเป็นงานของ `users:manage`)
   ⚠️ คู่กับกฎใน `apiWriteAllowed` (:332/:335) — สองที่นี้ต้องขยับพร้อมกันเสมอ เขียนที่เดียว
   แล้วอีกที่กลายเป็นโค้ดตายทันที (ดูเหตุผลยาว ๆ ที่ `lockedOut`) */
const TEAM_MANAGE_APIS = /^\/api\/(teams(\/|$)|users\/[^/]+\/team$)/;

// During the phased lockdown, admins (users:manage) get everything; normal
// roles get the hub + PM system (+ read-only master data it depends on).
// `/` (login) is handled by the caller and never reaches here.
/* ⭐ หน้าที่โดนกัน → ไปไหน (มติ 03/11): ลิงก์เดิมของทะเบียน/ใบยื่น (`/tax/registrations/<id>` · `/tax/filings/<id>`) ค้างอยู่ใน
   แจ้งเตือนเก่า 106 แถว (ยังไม่อ่าน 69 · 03/11) ตั้งแต่ก่อนปิด /tax จากฝ่ายขาย (V13) — ฝ่ายขายกดแล้วเคยเด้ง /home เงียบ ๆ
   ⇒ พาไปทางกลาง `/go/...` ซึ่งเลือกหน้าตามสิทธิ์ (ฝ่ายขาย = หน้าสินค้า FG + แผงทะเบียน) · หน้าอื่นที่โดนกัน = /home เหมือนเดิม */
/* เส้นของโมดูลที่ปิดแล้ว — หน้าและ API ของโมดูลเดียวกันปิดพร้อมกันเสมอ
   (ปิดแค่หน้า = API ยังตอบ/เขียนได้ · ปิดแค่ API = หน้าเปิดมาเจอ error ทั้งจอ) */
const CLOSED_MODULE_PREFIXES = {
  production: ['/production', '/api/production'],
  mgmt: ['/mgmt', '/api/mgmt'],
};

export function closedModulePath(path) {
  return CLOSED_MODULES.some((key) => startsWithAny(String(path || ''), CLOSED_MODULE_PREFIXES[key] || []));
}

/* ⛔ ปิดการเพิ่มลูกค้า/สินค้าใหม่ (มติเจ้าของ 01/12/2026 · `MASTER_CREATE_CLOSED` ใน lib/permissions.js)
   คืน entity ที่โดนปิด (`customers` | `products`) หรือ null
   ⚠️ เฉพาะ **POST ที่ตัวรายการ** (`/api/customers` · `/api/products` + ชื่อ alias `/api/master/*`) — ทางเพิ่มแถวเดียวของสองตารางนี้
      PATCH/DELETE ที่ `/api/X/<id>` · GET ทุกเส้น · POST เส้นลูก (เช่น `/api/products/<id>/spec`) ไม่โดน */
const MASTER_CREATE_PATHS = { customers: '/api/customers', products: '/api/products' };

/** entity ที่เส้นนี้ "เพิ่มแถวใหม่" (ไม่สนว่าสวิตช์ปิดอยู่ไหม) — แยกไว้ให้เทสต์ล็อกการจับเส้นได้ตอนสวิตช์เปิด */
export function masterCreateEntity(method, path) {
  if (String(method || '').toUpperCase() !== 'POST') return null;
  const normalized = normalizePath(String(path || '')).replace(/\/+$/, '');
  for (const [entity, listPath] of Object.entries(MASTER_CREATE_PATHS)) {
    if (normalized === listPath) return entity;
  }
  return null;
}

export function closedMasterCreate(method, path, closed = MASTER_CREATE_CLOSED) {
  const entity = masterCreateEntity(method, path);
  return entity && closed.includes(entity) ? entity : null;
}

export function lockedOutRedirectPath(path) {
  const match = String(path || '').match(/^\/tax\/(registrations|filings)\/([^/?#]+)\/?$/);
  if (!match) return '/home';
  return `/go/${match[1] === 'registrations' ? 'registration' : 'filing'}/${match[2]}`;
}

export function lockedOut(user, path, method, isApi) {
  if (!ADMIN_LOCKDOWN) return false;
  const role = user?.role;
  if (can(role, 'users:manage')) return false; // admin — full access to all systems
  path = normalizePath(path); // /api/master/X + /api/tax/X gated identically to /api/X
  if (isApi) {
    if (startsWithAny(path, OPEN_WRITE_APIS)) return false; // PM + own account: read+write
    if (method === 'GET' && startsWithAny(path, OPEN_READ_APIS)) return false; // supporting reads
    // Read-only admin surface opened by a per-user grant: the audit log.
    if (method === 'GET' && path.startsWith('/api/audit') && canUser(user, 'audit:view')) return false;
    // เช่นเดียวกัน: รายงานความพร้อมลายเซ็น (Phase 5B) อ่านอย่างเดียว ใช้ cap เดิม users:view
    if (method === 'GET' && path.startsWith('/api/admin/signature-coverage') && canUser(user, 'users:view')) return false;
    /* 🐞 **จัดทีม (mig 0310) โดนด่านนี้กลืนมาตั้งแต่วันแรก** (ผู้ใช้แจ้ง 2026-09-04:
       "ธุรกิจบริการ จัดทีมไม่ได้" — กด "สร้างทีม" ที่ /service/teams แล้วขึ้น toast
       คำว่า `forbidden` เปล่า ๆ)

       `/api/teams` อยู่ใน OPEN_READ_APIS จึง **อ่านได้** (หน้าเรนเดอร์ครบ ปุ่มขึ้นตาม
       `canManage` ที่ API ตอบมาว่า true) แต่ไม่เคยอยู่ใน OPEN_WRITE_APIS ⇒ POST/PATCH/
       DELETE ตกลงมาที่ `return true` ข้างล่างสำหรับ **ทุกคนที่ไม่ใช่แอดมิน** — รวมคนที่
       ฟีเจอร์นี้สร้างมาให้ (ts_manager/ts_audit/ts_senior · ae_supervisor)

       ⇒ กฎที่ตั้งใจไว้ใน `apiWriteAllowed` (:332 ย้ายคน · :335 ทะเบียนทีม) **เป็นโค้ดตาย**
       เพราะด่านนี้ตัดสินก่อนเสมอ (เรียกที่ :144 ก่อน :151) · มติ 2026-08-28 "จัดทีมเองได้
       ไม่ต้องรอแอดมิน" จึงใช้ไม่ได้จริงเลยสักคน · ข้อความที่ผู้ใช้เห็นเป็นภาษาอังกฤษเปล่า ๆ
       เพราะมาจาก :145 ไม่ใช่ข้อความไทยของ handler — **นั่นคือลายนิ้วมือว่าโดนตัดที่ proxy**

       ⚠️ ที่นี่เปิดแค่ "ผ่านด่าน lockdown" ไม่ได้ให้สิทธิ์อะไร — ตัวตัดสินจริงยังเป็น
       `apiWriteAllowed` (ถือ `team:manage` ไหม) แล้วจึงถึง handler (`canManageTeams`
       = ฝ่ายเดียวกับทีมที่จะจัดไหม) ซึ่ง proxy มองไม่เห็น
       ⚠️ ผูกกับ cap ไม่ใช่เติมลง OPEN_WRITE_APIS — ลิสต์นั้นเปิดทั้ง prefix ให้ทุก role
       ที่ล็อกอิน ส่วนเส้นย้ายคนอยู่ใต้ `/api/users` ซึ่งเปิดทั้ง prefix ไม่ได้เด็ดขาด
       (สร้าง/ลบบัญชี รีเซ็ตรหัส เปลี่ยน role อยู่ใต้ prefix เดียวกัน) */
    if (TEAM_MANAGE_APIS.test(path) && canUser(user, 'team:manage')) return false;
    return true;
  }
  if (path === '/settings') return false;
  if (path.startsWith('/settings/document-standards') && canManageDocumentStandards(role)) return false;
  if (path.startsWith('/settings/commercial-presets') && canManageCommercialPresets(role)) return false;
  // ย้ายมาจาก /database/* (เดิมเปิดผ่าน OPEN_PAGES): ปฏิทินวันหยุดทุก role ต้องดูได้
  // (ไทม์ไลน์โครงการอ้างอิง) · `/settings/chat-webhooks` ถูกถอดออกพร้อมท่อ Google Chat
  // (2026-08-12) จึงไม่ต้องเปิดทางให้อีก
  if (startsWithAny(path, ['/settings/holidays'])) return false;
  /* 🐞 ต้นแบบดีไซน์ระบบถูกลิงก์ให้ **ทุกคน** จากหน้าตั้งค่ามาตลอด (`visible: () => true`
     ที่ config/settingsNav.js) แต่ proxy เป็น allowlist ⇒ คนที่ไม่ใช่แอดมินกดแล้ว
     **เด้งไป /home** เงียบ ๆ (ผู้ใช้รายงาน 2026-08-21)
     ⚠️ หน้านี้ไม่ยิง API และไม่มีข้อมูลจริงสักตัว — มีแต่ primitive กลางกับข้อมูลสาธิต
     ที่พิมพ์ไว้ในไฟล์ ⇒ เปิดให้ทุก role ที่ล็อกอินได้ ไม่ต้องมี cap
     ⚠️ เปิดเฉพาะ path นี้ ไม่ใช่ /settings/* ทั้งชุด (หน้าอื่นเป็นค่าตั้งของระบบจริง) */
  if (startsWithAny(path, ['/settings/design-preview'])) return false;
  /* หน้าตั้งค่าที่เปิดด้วย cap — ต้องตรงกับ `visible` ของ config/settingsNav.js เป๊ะ
     (เทสต์ settingsNavAccess.test.mjs ไล่ทุกรายการให้แล้ว) · ทั้งคู่ใช้ `canUser`
     ⇒ สิทธิ์รายคนเปิดเมนูได้เท่าไร ก็ต้องเปิดหน้าได้เท่านั้น */
  if (startsWithAny(path, ['/settings/cost-templates']) && canUser(user, 'master:manage')) return false;
  if (startsWithAny(path, ['/settings/storage']) && canUser(user, 'users:manage')) return false;
  /* ⭐ ระบบภาษีสรรพสามิต (/tax) = RA + แอดมิน + ผู้ดู เท่านั้น (มติเจ้าของ 02/11 V13 · cap `tax:module`)
     — ฝ่ายขายทำงานทะเบียนจากแผงบนหน้าสินค้า/หน้า SO · เดิม /tax อยู่ใน OPEN_PAGES ⇒ ใครพิมพ์ URL ก็เปิดได้ (เมนูซ่อนอย่างเดียว)
     ⚠️ ต้องมาก่อน OPEN_PAGES (ลิสต์นั้นยังมี /tax ให้คนที่ถือ cap) · API อ่านของ /tax ยังเปิด — หน้าฝ่ายขายใช้
        (`/api/tax/orders/from-sales-order` บนหน้า SO · `/api/excise-registrations` ของแผงทะเบียน) */
  if (path === '/tax' || path.startsWith('/tax/')) return !canUser(user, 'tax:module');
  // Pages: the hub + open systems, plus the two admin READ surfaces when granted
  // per-user (audit log / user list). Grants are read-only; the write APIs stay
  // gated on the role caps (users:manage) in apiWriteAllowed.
  if (startsWithAny(path, OPEN_PAGES)) return false;
  if (path === '/audit' && canUser(user, 'audit:view')) return false;
  if (path === '/users' && canUser(user, 'users:view')) return false;
  if (path === '/settings/signature-coverage' && canUser(user, 'users:view')) return false;
  return true;
}

// Coarse capability gate: does this role do this KIND of write at all?
// Row-level scope (own team / own record) is enforced inside the route
// handlers, which can see the target record's team + ownerId — the proxy
// only sees method + path.
export function apiWriteAllowed(method, path, role, extraCaps) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return true; // reads ok
  path = normalizePath(path); // /api/master/X + /api/tax/X gated identically to /api/X
  // mgmt access may be a per-user grant (app_metadata.extraCaps), not just the
  // role — so mgmt checks go through canUser, not can(role, …).
  const mgmtUser = { role, extraCaps };
  /* ⭐ ย้ายทีมของคนหนึ่งคน (mig 0310 · docs/team-management-plan.md) — เส้นแคบที่
     คนถือ `team:manage` เขียนได้ **ต้องอยู่ก่อนด่าน users:manage ข้างล่าง**
     ไม่งั้น proxy ตัดทิ้งตั้งแต่ยังไม่ถึง handler
     ⚠️ proxy เห็นแค่ method+path — ตัวตัดสินว่า "คนนี้อยู่ฝ่ายเดียวกับเป้าหมายไหม"
     อยู่ใน handler (canManageTeams กับฝ่ายของ **คนที่จะถูกย้าย**) */
  if (/^\/api\/users\/[^/]+\/team$/.test(path)) return canUser(mgmtUser, 'team:manage');
  if (path.startsWith('/api/users')) return can(role, 'users:manage');
  // ทะเบียนทีม — ด่านจริง (ฝ่ายไหน) อยู่ใน handler เหมือนกัน
  if (path.startsWith('/api/teams')) return canUser(mgmtUser, 'team:manage');
  /* ⭐ **รอบวางบิลของลูกค้า** (mig 0389 · มติเจ้าของ 25/09 ข้อ 4: ฝ่ายขายทีมที่ดูแล + ฝ่ายบัญชีแก้ได้)
     ฝ่ายบัญชีถือแค่ `customers:view` ⇒ กฎรวม `/api/customers` ข้างล่างตัด PATCH ของเขาทิ้งก่อนถึง handler
     ⇒ ต้องมีช่องของตัวเอง **ก่อน** กฎนั้น (รูปเดียวกับเส้นย้ายทีม `/api/users/<id>/team` ข้างบน)
     ⚠️ แคบเป๊ะ: PATCH + ลงท้าย `/billing-rule` เท่านั้น — เส้นอื่นใต้ลูกค้ายังต้อง customers:edit
     ⚠️ ด่านนี้หยาบ (เห็นแค่ role/cap) · ตัวตัดสินจริงคือ `canEditCustomerBillingRule` ใน handler
        (ฝ่าย FN ผ่าน canConfirmPayment · ฝ่ายขายต้องอยู่ทีมที่ดูแลลูกค้า) ซึ่ง proxy มองไม่เห็น
     ⚠️ ชั้น `lockedOut` ผ่านอยู่แล้ว (`/api/customers` อยู่ใน OPEN_WRITE_APIS) และตัดสินก่อนเสมอ */
  if (method === 'PATCH' && /^\/api\/customers\/[^/]+\/billing-rule$/.test(path)) {
    return can(role, 'customers:edit') || canUser(mgmtUser, 'payments:confirm');
  }
  /* ⭐ **จัดวันงวดตามกำหนดวางบิลใหม่** (รุ่นสี่ · system-design §7.2) — จอ "งวดที่วันจะเปลี่ยน" หลังบันทึกกติกา
     ช่องแคบเดียวกับข้างบน (FN แก้กติกาได้ ⇒ ต้องกดยืนยันวันใหม่ได้ด้วย ไม่งั้นบันทึกกติกาแล้วติดทางตัน)
     ⚠️ แคบเป๊ะ: POST + `/billing-rule/redate` เท่านั้น · ด่านจริงใน handler = canEditCustomerBillingRule + ด่าน schedule ทีละงวด */
  if (method === 'POST' && /^\/api\/customers\/[^/]+\/billing-rule\/redate$/.test(path)) {
    return can(role, 'customers:edit') || canUser(mgmtUser, 'payments:confirm');
  }
  if (path.startsWith('/api/customers')) {
    if (method === 'DELETE') return can(role, 'customers:delete');
    return can(role, 'customers:edit');
  }
  if (path.startsWith('/api/orders')) {
    /* ⭐ แผนรื้อสรรพสามิต PR5: ใบยื่นกรมเป็นงานของฝ่าย RA ทั้งเส้น (สร้างจากคิว · เริ่มยื่น · ใบเสร็จ · ลบร่าง)
       ฝ่ายขายเก็บค่าภาษีด้วยใบเสนอราคา/SO ค่าสรรพสามิต — ไม่เขียนตารางนี้อีก (อ่านได้ตามเดิมผ่าน OPEN_READ_APIS)
       ⚠️ alias /api/tax/orders/* ถูกยุบมาที่นี่ (normalizePath) — รวม POST /api/tax/orders/from-sales-order */
    return can(role, 'ra:approve');
  }
  // Project management (SALES only). Row-level team scope enforced in handlers.
  // วางแผนผลิต — ระบบแยกจาก PM ของฝ่ายขาย (มติ 2026-07-30). คนวางคิวคือฝ่าย PC/PD
  // ซึ่ง **ไม่มี pm:edit** จึงต้องมีกฎของตัวเอง
  // ⚠️ ด่านนี้หยาบ (เห็นแค่ role ไม่เห็น department) — ตั้งแต่แยก role รายฝ่าย
  //    (2026-08-28) มีแค่ `pc`/`pd` ที่ถือ production:edit จึงแคบพอสมควรแล้ว
  //    แต่ **ตัวกั้นจริงยังเป็น canEditProduction() ใน handler** ที่เห็น department
  //    (รูปเดียวกับ /api/sahamit ที่ proxy มองไม่เห็น team) ห้ามลืมด่านนั้น
  if (path.startsWith('/api/production')) {
    return canUser({ role, extraCaps }, 'production:edit');
  }
  /* ธุรกิจบริการ (ฝ่าย TS) — รูปเดียวกัน: ด่านหยาบที่นี่ ตัวกั้นจริงคือ canEditService()
     ใน handler ซึ่งเห็นทั้ง department (TS) และ team (SV)
     ⚠️ **ต้องปล่อย `service:work` ผ่านด้วย** (มติ 2026-08-30) — เจ้าหน้าที่หน้างานไม่ถือ
        `service:edit` แต่ต้องกดเริ่ม/ปิดงานของตัวเองได้ · ถ้าด่านนี้ตัดเขาทิ้ง handler
        จะไม่มีโอกาสได้ตัดสินเลย แล้วปุ่มปิดงานจะตายทั้งใบโดยขึ้นแค่ 403 เปล่า ๆ
        ตัวกั้นจริงของเส้นนั้นคือ `canWorkOwnVisit` ที่เทียบ assigneeId รายใบใน handler */
  if (path.startsWith('/api/service')) {
    const me = { role, extraCaps };
    return canUser(me, 'service:edit') || canUser(me, 'service:work');
  }
  if (path.startsWith('/api/pm')) {
    if (can(role, 'pm:edit')) return true;
    // ฝ่ายที่ไม่ใช่ sales (PC/PD/WH/QC/TS/RD) ต้องใช้ "งานของฉัน" ได้จริง — เปิดเฉพาะสอง
    // เส้นที่ handler บังคับสิทธิ์รายแถวเองครบ: งานส่วนตัว (canAssignTask — มอบได้
    // เฉพาะตัวเอง) + อัปเดตขั้นตอนรายตัว (pmTaskEditTier 'workflow' — เฉพาะงานที่
    // มอบให้เขา/ฝ่ายเขา แก้ได้แค่สถานะ/โน้ต). viewer คงอ่านอย่างเดียวทุกเส้น.
    if (can(role, 'pm:view') && !isReadOnlyObserver(role)) {
      if (path.startsWith('/api/pm/personal-tasks')) return true;
      if (method === 'PATCH' && /^\/api\/pm\/project-tasks\/[^/]+$/.test(path)) return true;
    }
    return false;
  }
  // ลีด (เฟส C): role marketing มีแค่ salesplan:lead (ไม่มี salesplan:edit) —
  // เปิดเขียนเฉพาะเส้นลีด; เส้น sales-planning อื่นยังต้อง salesplan:edit ตามเดิม.
  if (path.startsWith('/api/sales-planning/leads')) return can(role, 'salesplan:lead');
  // (ระบบสอบถาม /api/sales-planning/inquiries ถูกปลดระวางใน mig 0174 —
  //  งานย้ายไปคำร้องข้ามฝ่าย /api/sa/requests ซึ่งมีกฎของตัวเองด้านล่าง)
  /* ⭐ เอกสาร FM-SA-04 (mig 0370) — ออกจากบรรทัด SO (`sales-orders/<id>/spec-documents`) และ
     ยื่น/อนุมัติ/แก้ไข/ยกเลิก (`spec-documents/<id>`) · คนกดทุกขั้นเป็นฝ่ายขาย (AC · AE เจ้าของดีล ·
     AE Supervisor · admin) ⇒ `salesplan:edit`
     ⚠️ **ต้องมาก่อนช่องของฝ่ายบัญชีข้างล่าง** — วันไหนช่องนั้นถูกขยาย (เช่นเปิดทุกเส้นลูกของใบ)
        ฝ่ายบัญชีจะกดอนุมัติใบสเปคได้ทั้งที่ไม่ใช่ลายเซ็นของฝ่ายนั้น · กฎเฉพาะมาก่อนกฎกว้างเสมอ
     ⚠️ ด่านรายขั้น (AC / เจ้าของดีล / AE Sup) อยู่ใน handler (`documentActions`) ซึ่ง proxy มองไม่เห็น
     ⭐ หน้า "ออกเอกสาร" (มติเจ้าของ 23/09/2569 · `/sales-planning/spec-documents/new`) มีเส้นอ่านสองเส้น
        `sales-orders/<id>/spec-documents/new` (ข้อมูล + ด่าน) และ `.../preview` (กระดาษร่าง HTML) — **GET ล้วน**
        ⇒ ผ่านที่ `OPEN_READ_APIS` ('/api/sales-planning') + บรรทัดแรกของฟังก์ชันนี้ (reads ok) เหมือน GET ของการ์ด ·
        หน้าอยู่ใต้ '/sales-planning' ของ `OPEN_PAGES` · ด่านจริงอยู่ใน handler: `loadScoped` โหมด view +
        `documentCreateGate` (เส้นข้อมูล) และ `canIssueProductSpecDocument` (กระดาษร่าง — แคบเท่าปุ่มที่พามา)
        · การออกเลขยังเป็น POST ตัวเดิมที่กฎนี้คุม (proxy.test.mjs ล็อกทั้งสามทางไว้) */
  if (/^\/api\/sales-planning\/spec-documents(\/|$)/.test(path)
    || /^\/api\/sales-planning\/sales-orders\/[^/]+\/spec-documents(\/|$)/.test(path)) {
    return can(role, 'salesplan:edit');
  }
  /* ⭐ **ขั้นของฝ่ายบัญชีบนใบสั่งขาย** (mig 0245 งวดชำระ · mig 0250 บัญชีตรวจใบ) —
     ต้องมาก่อนกฎ `/api/sales-planning` ด้านล่าง ด้วยเหตุผลเดียวกับที่ `/api/sa/costing`
     และ `/api/sa/requests` ต้องมีกฎของตัวเอง: **ฝ่ายบัญชีไม่มี `salesplan:edit`
     โดยเจตนา** เขาไม่ใช่คนแก้งานขาย แต่เป็นคนรับรองเงินและตรวจใบ

     🐞 ไม่มีบรรทัดนี้ = ปุ่ม "บัญชีคอนเฟิร์ม" กับ "บัญชีอนุมัติใบนี้" **ขึ้นบนจอปกติ**
     (ด่านฝั่งเว็บผ่านหมด) แต่กดแล้วโดน 403 ที่ proxy ก่อนถึง handler ด้วยซ้ำ ⇒ บนจอ
     เห็นแค่ "ดำเนินการไม่สำเร็จ" โดยไม่มีอะไรบอกว่าถูกตัดที่ชั้นไหน · ผู้ใช้แจ้งเข้ามาเอง
     หลังสร้างบัญชีฝ่าย FN คนแรก — เทสต์เดิมจับไม่ได้เพราะทดสอบด้วย admin ซึ่งผ่าน
     `lockedOut` ตั้งแต่บรรทัดแรก (อาการซ้ำรอย `/api/tax/*` และ `/notifications`)

     ⚠️ **ด่านนี้หยาบ** — เปิด PATCH ทั้งเส้นใบสั่งขายให้คนที่ถือ `payments:confirm`
     ตัวกั้นจริงคือ `financeActionError` / `installmentActionError` ใน handler ซึ่ง
     ปฏิเสธทุก action ที่ไม่ใช่ของบัญชี (อนุมัติเอกสาร ยกเลิก ออก Rev. ฯลฯ) และแคบ
     ด้วย **ฝ่าย** อีกชั้นผ่าน `canConfirmPayment` ซึ่ง proxy มองไม่เห็น
     ⚠️ ครอบเฉพาะ **PATCH ของใบเดียว** ไม่ใช่ทั้ง namespace — POST/DELETE และเส้นอื่น
     (ดีล ใบเสนอราคา โครงการ) ยังต้อง `salesplan:edit` ตามเดิม */
  if (method === 'PATCH'
    && /^\/api\/sales-planning\/sales-orders\/[^/]+(\/installments)?$/.test(path)
    && canUser({ role, extraCaps }, 'payments:confirm')) return true;
  if (path.startsWith('/api/sales-planning')) return can(role, 'salesplan:edit');
  // ระบบขอราคาผลิต (/api/sa/costing) — ต้องมาก่อนกฎ /api/sa ด้านล่าง เพราะ
  // สามเส้นนี้ถือคนละ cap: ผู้บริหารอนุมัติได้ทั้งที่ไม่มี salesplan:edit, และ
  // RD/PC ตอบราคาได้ทั้งที่ไม่มีสิทธิ์แก้งานขายเลย. สิทธิ์รายแถว (บรรทัดของฝ่ายตน
  // ผ่าน sourceDept, สถานะใบ) บังคับใน handler ซึ่ง proxy มองไม่เห็น.
  if (path.startsWith('/api/sa/costing')) {
    if (/\/approve$/.test(path)) return can(role, 'costing:approve');
    // ราคาวัสดุตอบที่ "คำร้อง" (/api/sa/requests) แล้ว ไม่มีเส้นให้ RD/PC
    // แตะใบขอราคาผลิตโดยตรงอีก — ที่เหลือเป็นงานของฝ่ายขายเจ้าของใบล้วน ๆ
    return can(role, 'costing:edit');
  }
  // ทะเบียนวัสดุ + คำขอราคาวัสดุ (mig 0143 + 0157) — สองฝ่ายใช้เส้นเดียวกันคนละ
  // จุดประสงค์: เซลเปิดคำขอ/เสนอวัสดุร่าง (costing:edit) · RD/PC รับวัสดุและใส่ราคา
  // (costing:quote) → ต้องปล่อยผ่าน **ทั้งสอง cap** ไม่งั้น RD/PC ที่ไม่มี costing:edit
  // จะโดน 403 ทุกครั้งที่กดแก้ราคา (บั๊กเดิม) ส่วน handler เป็นด่านจริง: มันรู้ว่า
  // วัสดุตัวนั้นเป็นของฝ่ายไหน (sourceDept) ซึ่ง proxy มองไม่เห็น
  // ⚠️ /api/sa/requests (mig 0173, เดิม /api/sa/materials/asks) ต้องมาก่อนกฎ
  // /api/sa ด้านล่างด้วยเหตุผลเดียวกับทะเบียนวัสดุ — RD/PC รับเรื่อง/ตอบได้ทั้งที่
  // ไม่มี costing:edit และไม่มีสิทธิ์แก้งานขายเลย
  // ⭐ **แยกสองเส้นออกจากกันแล้ว** (2026-08-29) — เดิมใช้บรรทัดเดียวกันโดยอ้างว่า
  // "role ที่ถือ requests:answer ถือ costing:quote อยู่แล้วทั้งคู่ ⇒ ไม่มีใครได้สิทธิ์เพิ่ม"
  // 🔴 ข้อสมมตินั้นตายทันทีที่ฝ่าย TS ได้ `requests:answer` เพื่อรับคำร้องประเมินพื้นที่
  // (mig 0314) โดยไม่มี costing:* เลย ⇒ ถ้ายังรวมเส้นกันอยู่ **ทะเบียนวัสดุจะเปิดให้
  // ฝ่ายบริการเขียนได้ทั้งทะเบียน** ซึ่งเป็นกับดักเดียวกับที่คอมเมนต์ของ
  // REQUEST_ANSWER_DEPARTMENTS เตือนไว้เอง ("ปลดด่านคือปิดที่เนื้อ ไม่ใช่เปิดที่เมนู")
  // ⚠️ ชั้นนี้หยาบระดับ role · ฝ่ายจริงถูกแคบที่ handler ด้วย canAnswerRequestsFor
  if (path.startsWith('/api/sa/requests')) {
    return can(role, 'costing:edit') || can(role, 'costing:quote') || can(role, 'requests:answer');
  }
  // ทะเบียนวัสดุ — **เจ้าของราคาเท่านั้น** ไม่รับ requests:answer
  if (path.startsWith('/api/sa/materials')) {
    return can(role, 'costing:edit') || can(role, 'costing:quote');
  }
  // ทะเบียนกลิ่น + ทะเบียนสูตร (mig 0171) — ข้อมูลหลักที่ **สองฝ่ายใช้เส้นเดียวกัน
  // คนละจุดประสงค์**: ฝ่ายขายเสนอเป็นร่าง (products:edit) · RD รับเข้าทะเบียน/ใส่รหัส/
  // ส่ง Rev (ไม่มี products:edit แต่ต้องผ่าน) → ต้องปล่อยทั้งสองทาง เหมือนที่ทะเบียน
  // วัสดุเคยพลาดแล้วทำให้ RD/PC โดน 403 ทุกครั้งที่กดแก้ราคา
  // ด่านจริงอยู่ใน handler ซึ่งรู้ว่าแถวนั้นเป็นร่างของใครและใครเป็นเจ้าของทะเบียน
  if (path.startsWith('/api/scents') || path.startsWith('/api/formulas')) {
    return can(role, 'products:edit') || isRdRole(role);
  }
  // แม่แบบต้นทุนต่อประเภทสินค้า — ข้อมูลหลักของระบบ ผู้ดูแลระบบเท่านั้น
  // (มติ 2026-07-22: ผู้บริหารมีหน้าที่อนุมัติ ไม่ได้ดูแล master data)
  if (path.startsWith('/api/cost-templates')) return can(role, 'master:manage');
  // Native /sa APIs are part of Sales Planning (for example, creating a
  // project container before deals are linked). Keep the same write gate.
  if (path.startsWith('/api/sa')) return can(role, 'salesplan:edit');
  // SAHAMIT module. Coarse cap gate here; team===KA + customer AR-109 scope is
  // enforced inside the handlers (canAccessSahamit), which the proxy can't see.
  if (path.startsWith('/api/sahamit')) return can(role, 'sahamit:edit');
  // งานบริหาร (mgmt) — admin + secretary, หรือผู้ใช้ที่ได้รับสิทธิ์เสริม mgmt:edit.
  if (path.startsWith('/api/mgmt')) return canUser(mgmtUser, 'mgmt:edit');
  // Master taxonomy (product categories) — supervisor-only writes.
  if (path.startsWith('/api/product-types')) return canManageProductCategories(role);
  if (path.startsWith('/api/document-standards')) return canManageDocumentStandards(role);
  if (path.startsWith('/api/commercial-presets')) return canManageCommercialPresets(role);
  // Holiday calendar (working-day source for PM timeline) — supervisor-only writes.
  if (path.startsWith('/api/holidays')) return can(role, 'master:manage');
  // Excise registrations: SA submits/edits the link, RA approves (PATCH).
  if (path.startsWith('/api/excise-registrations')) {
    // ลบทะเบียน = อำนาจของโมดูลภาษี (superuser / senior_ae ในทีม / ae ของตัวเอง)
    // ไม่ใช่ products:delete ของแคตตาล็อกสินค้า — ด่านจริงราย record อยู่ที่ handler
    if (method === 'DELETE') return canDeleteRegistrationRole(role);
    if (method === 'PATCH') return can(role, 'products:edit') || can(role, 'ra:approve');
    /* สร้าง: SA (products:edit) จากแผงทะเบียนฝั่งขาย · ⭐ RA สร้างเองใน /tax ได้ (มติ 02/11 V15 — ใบเข้าคิว RA ทันที · ตัดสินที่ route)
       ⚠️ `from-project` ตรวจ products:edit ซ้ำในตัว route — RA ผ่านด่านนี้แต่ไปไม่ถึงทางนั้น */
    return can(role, 'products:edit') || can(role, 'ra:approve'); // create
  }
  /* สเปคสินค้า FM-SA-04 (mig 0364 → 0370) — **ข้อมูลของฝ่ายขาย ไม่ใช่การแก้ทะเบียนสินค้า**
     ⇒ ด่านคือ `salesplan:edit` ไม่ใช่ `products:edit` (กฎ module-ownership)
     ⚠️ **ต้องมาก่อนกฎ `/api/products` ตัวรวมข้างล่าง** — กฎนั้นปล่อย PATCH ให้คนที่ถือ
        `ra:approve` ด้วย ซึ่งจะทำให้ RA แก้/ลบสเปคได้ทั้งที่ไม่ใช่งานของฝ่ายนั้น
     (0370: สเปคไม่มีด่านอนุมัติแล้ว — ใครแก้ได้ตัดสินที่ `canEditProductSpec` ใน handler ·
      ด่านอนุมัติย้ายไปอยู่ที่เอกสาร `/api/sales-planning/spec-documents/<id>`) */
  if (/^\/api\/products\/[^/]+\/spec(\/|$)/.test(path)) return can(role, 'salesplan:edit');
  /* ขั้นลง BOM ของ FG (mig 0419 · มติเจ้าของ 03/11/2026) — **สองฝ่ายใช้เส้นเดียวกันคนละปุ่ม**: ฝั่งขายส่ง/ดึงกลับ
     (products:edit) · RD รับเรื่อง/ตีกลับ/ลงเสร็จ (ไม่มี products:edit แต่ต้องผ่าน — กับดักเดียวกับทะเบียนกลิ่น/สูตรข้างบน)
     ⚠️ **ต้องมาก่อนกฎ `/api/products` ตัวรวม** — กฎนั้นเป็น POST = create ⇒ RD โดน 403 ที่นี่ทุกปุ่ม
     · ด่านรายปุ่ม (ทีมที่ดูแลลูกค้า · คนของโมดูล RD) อยู่ใน handler (`lib/master/productBomRoute.js`) */
  if (/^\/api\/products\/[^/]+\/bom(\/|$)/.test(path)) return can(role, 'products:edit') || isRdRole(role);
  if (path.startsWith('/api/products')) {
    if (method === 'DELETE') return can(role, 'products:delete');
    // PATCH covers both edit (sa) and approve (RA)
    if (method === 'PATCH') return can(role, 'products:edit') || can(role, 'ra:approve');
    return can(role, 'products:edit'); // create
  }
  // Attachments (polymorphic, migration 0028). Coarse gate: anyone who may edit
  // ANY supported parent entity passes here (customer/product = master editors;
  // order receipts = sales filing / RA tax approval). The route handler then
  // enforces the precise per-entity row scope (canEditRecord on the parent).
  //
  // 🐞 ลิสต์นี้เคยมีแต่ cap ของ "ฝ่ายขาย + master data + mgmt" ⇒ **RD และฝ่ายโรงงาน
  // (PC/PD/WH/QC/TS) แนบไฟล์ไม่ได้เลยทั้งระบบ** ทั้งที่ทะเบียนไฟล์แนบเปิดทางให้
  // ครบทุกจุดแล้ว: /api/upload ผ่าน (ตกท้ายไฟล์นี้ = ทุกคนที่ล็อกอิน) ไฟล์ขึ้น Drive
  // จริง แล้วมาตายตอนบันทึกแถวที่ด่านนี้ ⇒ ระบบลบไฟล์ทิ้ง แล้วเด้งคำว่า "forbidden"
  // ดิบ ๆ · กระทบทุกที่ที่ฝ่ายเหล่านี้ต้องแนบ: รูป/สเปกในคำร้องข้ามฝ่าย (ซึ่งเป็น
  // เหตุผลที่สร้างที่แนบไฟล์ตรงนั้นตั้งแต่แรก), ใบขอราคาผลิต, ไฟล์แนบงานของตัวเอง
  //
  // ⚠️ ด่านนี้หยาบระดับ role โดยเจตนา — proxy เห็นแค่ method+path ไม่รู้ว่าไฟล์จะไป
  // เกาะ entity ไหน · **ตัวกั้นจริงคือ handler**: canAttachToCosting (ฝ่ายเจ้าของ
  // คำร้อง + เคสต้องยังเปิดอยู่) · canAttachToPersonalTask · canAttachToDeal ·
  // canEditRecord — ที่นี่จึงต้อง "กว้างพอให้ผ่าน" ไม่ใช่ "แคบจนตัดคนที่มีสิทธิ์จริง"
  if (path.startsWith('/api/attachments')) {
    return (
      can(role, 'customers:edit') ||
      can(role, 'products:edit') ||
      can(role, 'sales:act') ||
      can(role, 'ra:approve') ||
      can(role, 'pm:edit') ||
      canUser(mgmtUser, 'mgmt:edit') ||
      // ระบบขอราคา + คำร้องข้ามฝ่าย — ชุด cap เดียวกับด่าน /api/sa/requests ข้างบน
      // (RD/PC รับเรื่องและตอบได้ทั้งที่ไม่มีสิทธิ์แก้งานขายเลย) · ใช้ costing:edit/
      // quote ไม่ใช่ costing:view เพราะ view เป็นของผู้สังเกตการณ์ (executive) ด้วย
      can(role, 'costing:edit') ||
      can(role, 'costing:quote') ||
      can(role, 'requests:answer') ||
      // ไฟล์แนบ "งานของฉัน" (personal_task) — ฝ่ายที่ไม่ใช่ sales ถือแค่ pm:view
      // แพตเทิร์นเดียวกับด่าน /api/pm ข้างบน: ผู้สังเกตการณ์อ่านอย่างเดียวไม่นับ
      // (วันนี้ยังไม่เปิดให้ใครเพิ่มจากบรรทัดบน — มีไว้ไม่ให้สิทธิ์ของงานส่วนบุคคล
      //  ไปผูกกับ cap ของระบบขอราคาโดยบังเอิญ)
      (can(role, 'pm:view') && !isReadOnlyObserver(role))
    );
  }
  // เธรดอัปเดตของกลาง (mig 0163) — ปล่อยผ่านทุก role ที่ล็อกอินโดยตั้งใจ:
  // ด่านจริงคือทะเบียน lib/master/updateAccess.js ซึ่งรู้ว่า entity นั้นใครอ่าน/โพสต์ได้
  // (proxy เห็นแค่ role ไม่รู้จัก entity — เดาแทนไม่ได้). แพตเทิร์นเดียวกับ /api/upload
  if (path.startsWith('/api/updates')) return true;
  // กล่องแจ้งเตือน (mig 0185) — เป็นของ "ตัวเอง" ล้วน: route อ่าน userId จาก session
  // ไม่รับพารามิเตอร์ผู้ใช้เลย จึงไม่มีอะไรให้ proxy กั้นเพิ่ม · ทุก role ที่ล็อกอิน
  // ต้องมีกล่องของตัวเอง (รวม viewer/marketing) ไม่งั้นกระดิ่งขึ้น 403 เงียบทั้งระบบ
  if (path.startsWith('/api/notifications')) return true;
  return true; // e.g. /api/upload — any signed-in user
}

export const config = {
  // Run on everything except Next internals and static image assets.
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
