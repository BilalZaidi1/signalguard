import { createServerClient, type CookieOptions } from "@supabase/ssr";

type CookieToSet = { name: string; value: string; options: CookieOptions };
import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/next-path";

const ADD_DOMAIN_COOKIE = "sg_add_domain";

export async function middleware(request: NextRequest) {
  // Supabase falls back to the Site URL root when a redirect isn't allow-listed:
  // forward a stray ?code= sign-in link to the real callback handler.
  if (request.nextUrl.pathname === "/" && request.nextUrl.searchParams.has("code")) {
    const cb = request.nextUrl.clone();
    cb.pathname = "/auth/callback";
    return NextResponse.redirect(cb);
  }

  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return response;

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet: CookieToSet[]) => {
        toSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname, search } = request.nextUrl;
  // "Monitor this domain" from a report: remember the domain through sign-in and onboarding.
  const addHost = pathname === "/dashboard" ? request.nextUrl.searchParams.get("add") : null;
  if (user && addHost && /^[a-z0-9.-]{4,253}$/i.test(addHost)) {
    response.cookies.set(ADD_DOMAIN_COOKIE, addHost.toLowerCase(), { httpOnly: true, sameSite: "lax", path: "/", maxAge: 3600 });
  }
  if (!user && (pathname.startsWith("/dashboard") || pathname === "/onboarding")) {
    const login = request.nextUrl.clone();
    login.pathname = "/login";
    login.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(login);
  }
  if (user && pathname === "/login") {
    return NextResponse.redirect(new URL(safeNextPath(request.nextUrl.searchParams.get("next")), request.url));
  }
  return response;
}

export const config = {
  matcher: ["/", "/dashboard/:path*", "/onboarding", "/login", "/invite/:path*"],
};
