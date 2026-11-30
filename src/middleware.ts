import { NextRequest, NextResponse } from 'next/server';

const RETREAT_PATH = '/pilgrimages/nepal';
const FUNCTIONAL_PATHS = ['/api', '/admin', '/my-booking', '/agreement-preview'];

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Keep the Nepal retreat and its supporting booking/admin flows reachable.
  if (
    pathname === RETREAT_PATH ||
    pathname.startsWith(`${RETREAT_PATH}/`) ||
    FUNCTIONAL_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`))
  ) {
    return NextResponse.next();
  }

  const destination = request.nextUrl.clone();
  destination.pathname = RETREAT_PATH;
  return NextResponse.redirect(destination, 308);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?)$).*)'],
};
