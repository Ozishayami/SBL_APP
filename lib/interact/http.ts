import "server-only";
import { NextResponse } from "next/server";

/** Wrap a route handler: storage failures become a clean 503 instead of a crash. */
export function safe<A extends unknown[]>(handler: (...args: A) => Promise<Response>) {
  return async (...args: A) => {
    try { return await handler(...args); }
    catch (e) {
      console.error(e);
      return NextResponse.json({ error: "The service is busy. Try again in a moment." }, { status: 503 });
    }
  };
}
