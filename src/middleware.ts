import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PROTECTED_PREFIXES = [
  "/superadmin",
  "/doctor",
  "/cashier",
  "/pharmacist",
  "/labtech",
  "/hr",
  "/nurse",
  "/receptionist",
  "/frontdesk",
  "/fund-office",
  "/extra-services",
  "/billing",
  "/outsource-lab",
  "/settings",
];

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get("mediflow_token")?.value || request.cookies.get("amaz_token")?.value;
  const roleCookie = request.cookies.get("mediflow_role")?.value || request.cookies.get("amaz_role")?.value;

  const isProtectedRoute = PROTECTED_PREFIXES.some(prefix => pathname.startsWith(prefix));
  const isAuthRoute = pathname === "/login" || pathname === "/register";

  // 1. Unauthenticated access to protected routes -> Redirect to /login
  if (isProtectedRoute && !token) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("from", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // 2. Authenticated access to login/register -> Redirect to role dashboard
  if (isAuthRoute && token && roleCookie) {
    const role = decodeURIComponent(roleCookie).toLowerCase();
    if (role === "admin" || role === "superadmin") {
      return NextResponse.redirect(new URL("/superadmin", request.url));
    }
    if (role === "doctor") {
      return NextResponse.redirect(new URL("/doctor", request.url));
    }
    if (role === "labtech") {
      return NextResponse.redirect(new URL("/labtech", request.url));
    }
    return NextResponse.redirect(new URL("/frontdesk", request.url));
  }

  // 3. Superadmin RBAC role protection
  if (pathname.startsWith("/superadmin") && roleCookie) {
    const decodedRole = decodeURIComponent(roleCookie).toLowerCase();
    const isAdmin = decodedRole === "admin" || decodedRole === "superadmin";

    if (!isAdmin) {
      if (["doctor", "labtech"].includes(decodedRole)) {
        return NextResponse.redirect(new URL(`/${decodedRole}`, request.url));
      }
      if (["extra services", "extra_services", "extraservices"].includes(decodedRole)) {
        if (!pathname.startsWith("/superadmin/extra-services")) {
          return NextResponse.redirect(new URL("/extra-services", request.url));
        }
      }
      return NextResponse.redirect(new URL("/frontdesk", request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/superadmin/:path*",
    "/doctor/:path*",
    "/cashier/:path*",
    "/pharmacist/:path*",
    "/labtech/:path*",
    "/hr/:path*",
    "/nurse/:path*",
    "/receptionist/:path*",
    "/frontdesk/:path*",
    "/fund-office/:path*",
    "/extra-services/:path*",
    "/billing/:path*",
    "/outsource-lab/:path*",
    "/settings/:path*",
    "/login",
    "/register",
  ],
};
