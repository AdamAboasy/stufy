import { NextResponse } from 'next/server';
import sendReminders from '../../../../api/send-reminders';
import type { ApiResponse } from '../../../../api/_lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function run(request: Request): Promise<NextResponse> {
  let status = 200;
  let body: unknown;
  const response: ApiResponse = {
    status(code) { status = code; return response; },
    json(data) { body = data; }
  };
  const header = request.headers.get('authorization');
  try {
    await sendReminders(
      { method: request.method, headers: { authorization: header?.startsWith('Bearer ') ? header : undefined } },
      response
    );
  } catch {
    status = 502;
    body = { ok: false, error: 'reminders-unavailable' };
  }
  return NextResponse.json(body ?? { ok: false, error: 'no-response' }, {
    status: body === undefined ? 502 : status,
    headers: { 'Cache-Control': 'no-store' }
  });
}

export const GET = run;
export const POST = run;
