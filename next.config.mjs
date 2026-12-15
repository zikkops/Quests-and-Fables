/**
 * Plain JavaScript on purpose. Do not rename this back to next.config.ts.
 *
 * A TypeScript config cannot be loaded directly: Next has to compile it first,
 * and older versions did that by writing a temporary `<hash>.next.config.js`
 * into the project directory, importing it, then deleting it. On Hostinger that
 * write-then-import round trip is what failed, twice, with
 *
 *     Cannot find module '/home/.../repository/6aa03eca16f4a.next.config'
 *
 * which is the build looking for a scratch file that never survived long enough
 * to be read. Nothing in this file is worth a compile step, let alone one that
 * depends on the host letting us drop a file next to the source and pick it up
 * again, so there is no compile step any more. Next imports `.mjs` as it
 * stands.
 *
 * @type {import("next").NextConfig}
 */

/**
 * Emulator mode builds into its own directory.
 *
 * Next refuses to run a second dev server for the same project directory, and
 * the lock it checks lives under the build directory. Without this,
 * `npm run dev:emulator` cannot start while an ordinary `npm run dev` is up,
 * whatever port it is given, and the two modes are exactly the pair you want
 * side by side: one on the real database, one on throwaway emulators.
 *
 * It also keeps the two sets of compiled output apart, so switching between
 * them is not a rebuild every time.
 */
/*
  ⚠️ Development only, and the second half of that condition matters.

  `distDir` decides where the build output goes, so a config whose output
  location depends on an environment variable is a build that can be looked for
  in the wrong place. A deploy that happened to carry
  NEXT_PUBLIC_FIREBASE_EMULATOR, from a copied env file or a dashboard entry,
  would build into `.next-emulator` while the platform looked in `.next`.

  A production build always writes to `.next`, whatever the environment says.
  There is no reason for a deploy to want the emulator's directory, and every
  reason for the answer not to depend on a stray variable.
*/
const onEmulator =
  process.env.NEXT_PUBLIC_FIREBASE_EMULATOR === "1"
  && process.env.NODE_ENV !== "production";

/*
  Headers every page carries. Deliberately short of a full Content Security
  Policy: Firebase, the fonts and GSAP would each need allowing by hand, and a
  wrong CSP is a blank site. These are the ones that cost nothing and break
  nothing.

  - HSTS: browsers stop trying plain http for a year. No includeSubDomains, so
    a mail or panel subdomain that is http only is not locked out.
  - nosniff: a file is what its type says it is.
  - frame-ancestors / X-Frame-Options: nobody can put the sign-in form inside
    their own page and trick clicks out of it. Nothing here is meant to be
    embedded.
  - Permissions-Policy: the site never uses the camera, microphone, location or
    payments, so it says so, and an injected script cannot ask either.

  Cache-Control is not set here on purpose: Next overwrites it for pages in
  production, so it would only look like it did something.
*/
const SECURITY_HEADERS = [
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

/** @type {import("next").NextConfig} */
const nextConfig = {
  ...(onEmulator ? { distDir: ".next-emulator" } : {}),

  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },

  /*
    One address, not two. www served a full copy of the site, which search
    engines read as duplicate content and which splits sign-ins: Firebase keeps
    a session per origin, so somebody signed in on one is signed out on the
    other.
  */
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "www.questsandfables.com" }],
        destination: "https://questsandfables.com/:path*",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
