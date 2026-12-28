import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/server/auth/better-auth";

// Sign-in runs in server actions. From outside, only the link of the recovery email comes here:
// it checks the token and goes to the screen that sets the password.
const handler = toNextJsHandler(auth);

export async function GET(request: Request) {
  if (!/^\/api\/auth\/reset-password\/[^/]+$/.test(new URL(request.url).pathname)) {
    return new Response(null, { status: 404 });
  }
  return handler.GET(request);
}
